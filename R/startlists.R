# Startlists: who races, and in which order.

IBU_SPOTS <- 5L

# World Cup start places a nation has earned; 0 means it only races the IBU Cup.
nation_spots <- function(nation, g, nations = nation_scores) {
  s <- nations$wc_spots[nations$nat == nation & nations$gender == g]
  if (length(s) == 1 && !is.na(s)) as.integer(s) else 0L
}

# Athletes whose nation races the World Cup.
world_cup_athletes <- function(df, nations = nation_scores) {
  semi_join(df, filter(nations, wc_spots > 0), by = c(nation = "nat", gender = "gender"))
}

EMPTY_STARTLIST <- tibble(fullName = character(), nation = character(),
                          gender = character(), order = integer())

# Overall rating scaled to 0-1; unrated athletes count as 60.
rating_score <- function(overall_rating) {
  r <- suppressWarnings(as.numeric(overall_rating))
  r[is.na(r)] <- 60
  (r - 50) / 50
}

# Best rank across World Cup and IBU Cup standings, scaled to 0-1. Everyone is
# neutral (0.5) before the first race; unranked athletes get 0.25 after that.
standings_score <- function(athlete_names, standings, g) {
  key <- if (g == "M") "m" else "w"
  ranked <- bind_rows(standings[[paste0("world_cup_", key)]],
                      standings[[paste0("ibu_cup_", key)]])
  if (nrow(ranked) == 0) return(rep(0.5, length(athlete_names)))

  best  <- tapply(ranked$rank, ranked$fullName, min)
  max_r <- max(best)
  if (max_r <= 1) return(rep(0.5, length(athlete_names)))
  coalesce(as.numeric(1 - (best[athlete_names] - 1) / (max_r - 1)), 0.25)
}

# Average finish percentile over each athlete's last three races (0.5 = no data).
recent_form_score <- function(athlete_names, history) {
  races <- history$races
  if (!is.data.frame(races) || nrow(races) == 0) return(rep(0.5, length(athlete_names)))

  total  <- numeric(length(athlete_names))
  n_seen <- integer(length(athlete_names))
  for (key in rev(arrange(races, week, round)$key)) {
    res <- history$results[[key]]
    if (!is.data.frame(res) || !"fullName" %in% names(res)) next
    pct <- 1 - (res$rank[match(athlete_names, res$fullName)] - 1) / max(nrow(res) - 1, 1)
    use <- !is.na(pct) & n_seen < 3L
    total[use]  <- total[use] + pct[use]
    n_seen[use] <- n_seen[use] + 1L
    if (all(n_seen >= 3L)) break
  }
  ifelse(n_seen > 0L, total / n_seen, 0.5)
}

# How strong a claim athletes have to a place: 50% rating, 30% standings, 20% recent form.
# For the IBU Cup the rating counts for 80%, so that good newcomers get their chance.
selection_score <- function(athletes, g, standings, history, is_ibu = FALSE) {
  weights <- if (is_ibu) c(0.8, 0.12, 0.08) else c(0.5, 0.3, 0.2)
  weights[1] * rating_score(athletes$overall_rating) +
    weights[2] * standings_score(athletes$fullName, standings, g) +
    weights[3] * recent_form_score(athletes$fullName, history)
}

# Pick each nation's athletes for an individual race, by selection_score() and a little noise.
# IBU Cup fields leave out each nation's World Cup athletes. `busy`: athletes who
# already raced in the other series this week.
build_base_startlist <- function(athletes_df, nation_spots_df, g,
                                 standings = NULL, race_history = NULL,
                                 max_spots_cap = Inf, is_ibu = FALSE,
                                 player_nation = "", player_wc_excl = character(), busy = character()) {
  athletes_df <- athletes_df |> filter(gender == g, !fullName %in% busy)
  spots <- nation_spots_df |>
    filter(gender == g) |>
    mutate(entries = if (is_ibu) spots else wc_spots) |>
    filter(entries > 0) |>
    distinct(nat, entries, wc_spots)

  athletes_df$.score <- selection_score(athletes_df, g, standings, race_history, is_ibu)

  picked <- pmap(spots, function(nat, entries, wc_spots) {
    pool <- athletes_df[athletes_df$nation == nat, ]
    pool <- pool[order(-(pool$.score + rnorm(nrow(pool), 0, 0.04))), ]

    if (is_ibu) {
      pool <- if (nat == player_nation) {
        pool[!pool$fullName %in% player_wc_excl, ]
      } else if (length(busy) > 0) {
        pool
      } else {
        pool[seq_len(nrow(pool)) > wc_spots, ]
      }
    }
    head(pool[c("fullName", "nation", "gender")], min(entries, max_spots_cap))
  })

  bind_rows(EMPTY_STARTLIST[c("fullName", "nation", "gender")], picked)
}

# Order a field by ranking, best first: athletes with points in `standings`, then
# everyone else by overall rating. The noise stands in for a season's results, so
# the ranking is believable but different every time.
rank_field <- function(roster, standings = NULL, athletes = combined_df) {
  overall <- athletes$overall_rating[match(roster$fullName, athletes$fullName)]
  form    <- coalesce(overall, 60) + rnorm(nrow(roster), 0, 4)
  place   <- rep(NA_real_, nrow(roster))
  if (NROW(standings) > 0) {
    scored <- standings[standings$points > 0, ]
    place  <- as.numeric(scored$rank[match(roster$fullName, scored$fullName)])
  }
  roster[order(coalesce(place, Inf), -form), ]
}

# Interleave two groups so they start alternately (a first); leftovers follow on.
alternate <- function(a, b) {
  c(a, b)[order(c(seq_along(a) * 2 - 1, seq_along(b) * 2))]
}

# Start order for sprints and individuals, following the IBU's start groups
# (2024/25 rules). `ranked` is the field, best first; every group is drawn:
#   bibs  1-15  unseeded athletes, one per nation where possible
#   bibs 16-45  blue group (ranked 16-30) alternating with unseeded athletes
#   bibs 46-75  red group (ranked 1-15) alternating with unseeded athletes
#   bibs 76+    green group: the lowest-ranked athletes
draw_start_groups <- function(ranked) {
  n     <- nrow(ranked)
  draw  <- function(rows) rows[sample.int(length(rows))]
  rows  <- function(from, to) if (from > n) integer() else from:min(to, n)
  red   <- draw(rows(1, 15))
  blue  <- draw(rows(16, 30))
  green <- draw(rows(76, n))

  # Unseeded: different nations first, the rest split evenly over the other two
  unseeded <- draw(rows(31, 75))
  unseeded <- unseeded[order(duplicated(ranked$nation[unseeded]))]
  n_first  <- ceiling(length(unseeded) / 3)
  rest     <- tail(unseeded, -n_first)
  rest     <- rest[order(ranked$nation[rest])]
  odd      <- seq_along(rest) %% 2 == 1

  ranked[c(
    draw(head(unseeded, n_first)),
    alternate(blue, draw(rest[odd])),
    alternate(red, draw(rest[!odd])),
    green
  ), ]
}

# Mass start field: two thirds of the places (20 of 30) go to the top of the ranking,
# the rest to whoever outside it has the most `points` from this event. Bibs follow
# that order. `ranked`: best first; `points`: one number per row of it.
mass_start_field <- function(ranked, cap, points, nation_cap = Inf) {
  field <- integer()
  fill  <- function(rows, size) {
    for (i in rows) {
      if (length(field) >= size) break
      if (sum(ranked$nation[field] == ranked$nation[i]) < nation_cap) field <<- c(field, i)
    }
  }
  fill(seq_len(nrow(ranked)), round(cap * 20 / 30))
  rest <- setdiff(seq_len(nrow(ranked)), field)
  fill(rest[order(-points[rest])], cap)
  ranked[field, ]
}

# Mass start field for a quick race, where this event's points are made up. `locked`
# athletes always start. `wildcard_nation` gets one place if it has none.
quick_mass_start <- function(ranked, cap, locked = character(), wildcard_nation = NULL) {
  overall <- combined_df$overall_rating[match(ranked$fullName, combined_df$fullName)]
  field   <- mass_start_field(ranked, cap, coalesce(overall, 60) + rnorm(nrow(ranked), 0, 8))

  if (!is.null(wildcard_nation) && !wildcard_nation %in% field$nation) {
    locked <- head(ranked$fullName[ranked$nation == wildcard_nation], 1)
  }
  extra <- ranked[ranked$fullName %in% setdiff(locked, field$fullName), ]
  over  <- nrow(field) + nrow(extra) - cap
  if (over > 0) {
    droppable <- which(!field$fullName %in% locked)
    field     <- field[-tail(droppable, over), ]
  }
  bind_rows(field, extra)
}

# Put a field in its real start order for this race type and number the bibs.
# `...` is passed to quick_mass_start(); career mass starts have their own rules
# (mass_start_qualifiers).
seed_startlist <- function(roster, race_type, standings = NULL, athletes = combined_df, ...) {
  ranked <- rank_field(roster, standings, athletes)
  field  <- if (is_mass_start(race_type)) {
    quick_mass_start(ranked, field_cap_for(race_type), ...)
  } else {
    draw_start_groups(ranked)
  }
  field |>
    mutate(order = row_number()) |>
    select(fullName, nation, gender, order)
}

# Pursuit startlist: bibs and order are the sprint ranking.
pursuit_roster <- function(seed, athletes = combined_df) {
  seed |>
    inner_join(select(athletes, fullName, nation, gender), by = "fullName") |>
    select(fullName, nation, gender, order = rank)
}

# Startlist for a quick race: list(roster, seed). It is a World Cup race, or an IBU
# Cup race if the player's nation only races there.
# `picks`: the player's chosen athletes, who always start (NULL = choose for them,
# with one wildcard if nobody qualifies for a limited field).
# `others`: keep these opponents instead of drawing a new field.
quick_startlist <- function(race_type, g, player_nation, venue_id = "", picks = NULL, others = NULL) {
  genders <- if (g == "X") c("W", "M") else g
  field   <- filter(combined_df, gender %in% genders)
  is_ibu  <- any(map_int(genders, nation_spots, nation = player_nation) == 0)

  if (is_team_race(race_type)) {
    roster <- others %||% build_relay_startlist(if (is_ibu) field else world_cup_athletes(field), race_type, g)
    if (!is.null(picks)) {
      roster <- set_relay_team(roster, player_nation, field[match(picks, field$fullName), ])
    }
    return(list(roster = roster))
  }

  entries <- others %||% build_base_startlist(field, nation_scores, g, max_spots_cap = if (is_ibu) IBU_SPOTS else Inf,
                                              is_ibu = is_ibu, player_nation = player_nation)
  if (!is.null(picks)) {
    entries <- filter(entries, nation != player_nation) |>
      bind_rows(filter(field, fullName %in% picks)) |>
      select(fullName, nation, gender)
  }
  wildcard <- if (is.null(picks)) player_nation

  if (is_mass_start(race_type)) {
    return(list(roster = seed_startlist(entries, race_type, locked = picks, wildcard_nation = wildcard)))
  }
  if (race_type != "PU") return(list(roster = seed_startlist(entries, race_type)))

  # A pursuit needs a sprint first; its top 60 start with their real gaps
  sprint <- run_race(apply_venue_to_field(field, venue_id), "SP", seed_startlist(entries, "SP")) |>
    compute_results("SP", is_pursuit = FALSE)
  seed   <- sprint_top60(sprint)
  own    <- sprint |> filter(nation == player_nation) |> arrange(rank)
  locked <- if (!is.null(picks)) picks else if (!any(own$fullName %in% seed$fullName)) head(own$fullName, 1)
  missed <- setdiff(locked, seed$fullName)
  seed$fullName[tail(which(!seed$fullName %in% locked), length(missed))] <- missed
  list(roster = pursuit_roster(seed), seed = seed)
}

# Legs per gender for each relay format, in running order.
relay_legs <- function(race_type, g = "M") {
  switch(race_type, MX = c(W = 2L, M = 2L), SMX = c(W = 1L, M = 1L), setNames(4L, g))
}

# Where coaches put their athletes, best one first: usually the best goes last and a
# reliable one starts, but every team does it a little differently.
# Teams that could be lapped start with their best, to stay in the race for longer.
relay_order <- function(n, in_danger = FALSE) {
  if (in_danger) return(seq_len(n) + rnorm(n, 0, 0.3))
  usual <- if (n == 4) c(4, 3, 1, 2) else rev(seq_len(n))
  usual + rnorm(n, 0, 1.1)
}

# Seconds an athlete usually needs for a lap of a relay, shooting included
relay_lap_seconds <- function(athletes, race_type) {
  fmt    <- getRaceDetails(race_type)
  misses <- 5 * (2 - coalesce(athletes$prone, 0.7) - coalesce(athletes$stand, 0.7))
  unname(fmt$ski_km[athletes$gender]) / athletes$skiSpeedKPH * 3600 + (misses * (RELOAD_SEC + FALLBACK_SHOT_S)) / fmt$ski_laps
}
LAP_DANGER <- 0.83  # expected to end up this share of a lap behind the best team

# One team per nation that can fill every leg, picked by rating plus a little noise.
# Team bibs follow the relay standings, then team strength.
build_relay_startlist <- function(athletes_df, race_type, g = "M", standings = NULL) {
  legs <- relay_legs(race_type, g)
  race_laps <- if (race_type == "SMX") sum(SMX_TURNS) else sum(legs) * getRaceDetails(race_type)$ski_laps

  pool <- athletes_df |>
    filter(!is.na(nation), nation != "", gender %in% names(legs))
  pool$.score <- rating_score(pool$overall_rating) + rnorm(nrow(pool), 0, 0.05)

  teams <- pool |>
    arrange(nation, match(gender, names(legs)), desc(.score)) |>
    group_by(nation, gender) |>
    filter(row_number() <= legs[gender]) |>
    group_by(nation) |>
    filter(n() == sum(legs)) |>
    mutate(pace = mean(relay_lap_seconds(pick(everything()), race_type))) |>
    ungroup() |>
    mutate(behind = (pace / min(pace) - 1) * race_laps) |>
    group_by(nation, gender) |>
    mutate(leg_wish = relay_order(n(), behind[1] > LAP_DANGER)) |>
    group_by(nation) |>
    arrange(match(gender, names(legs)), leg_wish) |>
    mutate(leg = row_number(), strength = mean(.score)) |>
    ungroup()

  place <- rep(NA_real_, nrow(teams))
  if (NROW(standings) > 0) place <- as.numeric(standings$rank[match(teams$nation, standings$nation)])

  teams[order(coalesce(place, Inf), -teams$strength, teams$nation, teams$leg), ] |>
    mutate(team_order = match(nation, unique(nation)), order = row_number()) |>
    select(fullName, nation, gender, team_order, leg, order)
}

# Whether a nation has the athletes for a relay.
can_run_relay <- function(nation, race_type, g) {
  legs <- relay_legs(race_type, g)
  all(map_int(names(legs), \(x) sum(combined_df$gender == x & combined_df$nation == nation)) >= legs)
}

# Mixed relays are run by both genders ("X"), whichever team the player chose.
quick_gender <- function(race_type, team) if (race_type %in% c("MX", "SMX")) "X" else team$gender

# Replace one nation's relay team with the player's picks (women first in mixed
# relays, otherwise in the order they were picked). The team keeps its bib.
set_relay_team <- function(roster, nation_code, picks) {
  picks <- if (n_distinct(picks$gender) > 1) arrange(picks, desc(gender)) else picks
  bib   <- roster$team_order[match(nation_code, roster$nation)]
  if (is.na(bib)) bib <- max(roster$team_order) + 1L
  team  <- picks |>
    transmute(fullName, nation = nation_code, gender, team_order = bib, leg = row_number())

  bind_rows(filter(roster, nation != nation_code), team) |>
    arrange(team_order, leg) |>
    mutate(order = row_number())
}
