# ==============================================================================
# Startlists
# ==============================================================================

EMPTY_STARTLIST <- tibble(fullName = character(), nation = character(),
                          gender = character(), order = integer())

# Overall rating scaled to 0-1; unrated athletes count as 60.
rating_score <- function(overall_rating) {
  r <- suppressWarnings(as.numeric(overall_rating))
  r[is.na(r)] <- 60
  pmin(99, pmax(1, r)) / 99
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

# Pick each nation's athletes for an individual race.
# Selection = 50% rating, 30% standings, 20% recent form, plus a little noise.
build_base_startlist <- function(athletes_df, nation_spots_df, g,
                                 standings = NULL, race_history = NULL,
                                 max_spots_cap = Inf, is_ibu = FALSE,
                                 player_nation = "", player_wc_excl = character()) {
  athletes_df <- athletes_df |> filter(gender == g)
  spots <- nation_spots_df |>
    filter(gender == g, spots > 0) |>
    distinct(nat, spots)

  athletes_df$.score <-
    0.50 * rating_score(athletes_df$overall_rating) +
    0.30 * standings_score(athletes_df$fullName, standings, g) +
    0.20 * recent_form_score(athletes_df$fullName, race_history)

  picked <- map2(spots$nat, spots$spots, function(nat, wc_spots) {
    pool <- athletes_df[athletes_df$nation == nat, ]
    pool <- pool[order(-(pool$.score + rnorm(nrow(pool), 0, 0.04))), ]

    # IBU Cup fields exclude whoever is racing the World Cup that week
    if (is_ibu) {
      pool <- if (nat == player_nation) {
        pool[!pool$fullName %in% player_wc_excl, ]
      } else {
        tail(pool, -wc_spots)
      }
    }
    head(pool[c("fullName", "nation", "gender")], min(wc_spots, max_spots_cap))
  })

  bind_rows(EMPTY_STARTLIST[c("fullName", "nation", "gender")], picked)
}

# Shuffle, trim to the race's field limit (never dropping `locked` athletes) and
# number the bibs.
finalise_startlist <- function(roster, race_type, locked = character()) {
  roster    <- roster[sample.int(nrow(roster)), ]
  is_locked <- roster$fullName %in% locked
  keep      <- is_locked | cumsum(!is_locked) <= field_cap_for(race_type) - sum(is_locked)
  roster[keep, ] |>
    mutate(order = row_number()) |>
    select(fullName, nation, gender, order)
}

# Legs per gender for each relay format, in running order.
relay_legs <- function(race_type, g = "M") {
  switch(race_type, MX = c(W = 2L, M = 2L), SMX = c(W = 1L, M = 1L), setNames(4L, g))
}

# One team per nation that can fill every leg, picked by rating plus a little noise.
build_relay_startlist <- function(athletes_df, race_type, g = "M") {
  legs <- relay_legs(race_type, g)

  pool <- athletes_df |>
    filter(!is.na(nation), nation != "", gender %in% names(legs))
  pool$.score <- rating_score(pool$overall_rating) + rnorm(nrow(pool), 0, 0.05)

  pool |>
    arrange(nation, match(gender, names(legs)), desc(.score)) |>
    group_by(nation, gender) |>
    filter(row_number() <= legs[gender]) |>
    group_by(nation) |>
    filter(n() == sum(legs)) |>
    mutate(leg = row_number(), team_order = cur_group_id()) |>
    ungroup() |>
    mutate(order = row_number()) |>
    select(fullName, nation, gender, team_order, leg, order)
}

# Replace one nation's relay team with the player's picks (women first in mixed
# relays, otherwise in the order they were picked).
set_relay_team <- function(roster, nation_code, picks) {
  picks <- if (n_distinct(picks$gender) > 1) arrange(picks, desc(gender)) else picks
  team  <- picks |>
    transmute(fullName, nation = nation_code, gender, team_order = 0L, leg = row_number())

  bind_rows(filter(roster, nation != nation_code), team) |>
    arrange(nation, leg) |>
    mutate(team_order = dense_rank(nation), order = row_number())
}

# ==============================================================================
# Race simulation
# ==============================================================================

RANGE_EXIT_SEC  <- 5   # time to leave the range after the last shot
RELOAD_SEC      <- 6   # extra time per hand-loaded relay spare
FALLBACK_SHOT_S <- 2.5 # shot time when an athlete has no shooting data

# Simulate every athlete in `names` over one race and return one row per
# athlete per checkpoint. `start_offsets_sec` lines up with `names`.
simulateFieldEvents <- function(df, race_type, names, start_offsets_sec) {
  rows    <- match(names, df$fullName)
  offsets <- as.numeric(start_offsets_sec)[!is.na(rows)]
  field   <- df[rows[!is.na(rows)], ]
  n       <- nrow(field)
  if (n == 0) return(tibble())

  fmt     <- getRaceDetails(race_type)
  n_laps  <- fmt$ski_laps
  n_shoot <- length(fmt$shoots)

  # ---- Skiing: one race-day speed per athlete, then lap-to-lap variation ----
  race_speed <- pmax(0.1, rnorm(n, field$skiSpeedKPH, field$sdSkiSpeedKPH))
  lap_speed  <- matrix(pmax(0.1, rnorm(n * n_laps, race_speed, 0.5)), nrow = n)
  lap_sec    <- unname(fmt$ski_km[field$gender]) / lap_speed * 3600

  # ---- Shooting: a [athlete x shot] matrix per stage; unused spares are NA ----
  shot_time <- function(mean, sd) {
    ok  <- !is.na(mean) & !is.na(sd) & sd > 0
    out <- rep(FALLBACK_SHOT_S, n)
    out[ok] <- pmax(0.3, rnorm(sum(ok), mean[ok], sd[ok]))
    out
  }

  stages <- lapply(fmt$shoots, function(stance) {
    avg   <- function(k) field[[paste0(stance, "_shot", k, "_avgSpeed")]]
    sdev  <- function(k) field[[paste0(stance, "_shot", k, "_sdSpeed")]]
    p_hit <- pmin(0.99, field[[stance]])
    shoot <- function() coalesce(runif(n) < p_hit, FALSE)

    times <- vapply(1:5, function(k) shot_time(avg(k), sdev(k)), numeric(n))
    hits  <- vapply(1:5, function(k) shoot(), logical(n))
    dim(times) <- dim(hits) <- c(n, 5L)
    missed <- 5L - as.integer(rowSums(hits))

    # Relay spares are only used while targets are still standing
    for (s in seq_len(fmt$relay_spares)) {
      needs  <- missed > 0L
      hit    <- shoot()
      times  <- cbind(times, ifelse(needs, shot_time(avg(5) + RELOAD_SEC, sdev(5)), NA))
      hits   <- cbind(hits,  ifelse(needs, hit, NA))
      missed <- missed - (needs & hit)
    }

    list(
      misses = missed,
      sec    = rowSums(times, na.rm = TRUE) + RANGE_EXIT_SEC + fmt$penalty * missed,
      times  = apply(times, 1, function(x) x[!is.na(x)], simplify = FALSE),
      hits   = apply(hits,  1, function(x) x[!is.na(x)], simplify = FALSE)
    )
  })

  # ---- Checkpoints: midpoint, lap and (while stages remain) shooting per lap ----
  no_shots <- vector("list", n)
  checkpoint <- function(type, label, sec, misses = NA_integer_, times = no_shots, hits = no_shots) {
    tibble(athlete = seq_len(n), checkpoint_type = type, checkpoint_label = label,
           segment_seconds = sec, misses = misses, shot_times = times, shot_hits = hits)
  }

  checkpoints <- list()
  for (lap in seq_len(n_laps)) {
    half <- lap_sec[, lap] / 2
    checkpoints <- c(checkpoints, list(
      checkpoint("SPLIT", paste0("Lap ", lap, " \u2014 Midpoint"), half),
      checkpoint("LAP",   paste0("Lap ", lap), half)
    ))
    if (lap <= n_shoot) {
      st <- stages[[lap]]
      checkpoints <- c(checkpoints, list(
        checkpoint("SHOOT", paste0("Shoot ", lap, " (", fmt$shoots[lap], ")"),
                   st$sec, st$misses, st$times, st$hits)
      ))
    }
  }

  bind_rows(checkpoints, .id = "checkpoint_index") |>
    mutate(checkpoint_index = as.integer(checkpoint_index)) |>
    arrange(athlete, checkpoint_index) |>
    mutate(
      fullName     = field$fullName[athlete],
      nation       = field$nation[athlete],
      gender       = field$gender[athlete],
      start_offset = offsets[athlete],
      t_end        = start_offset + ave(segment_seconds, athlete, FUN = cumsum),
      t_start      = t_end - segment_seconds,
      is_finish    = checkpoint_index == max(checkpoint_index)
    ) |>
    select(-athlete)
}

# Simulate a relay leg by leg; each leg starts when the nation's previous one ends.
simulateRelayFieldEvents <- function(df, roster, race_type) {
  n_legs <- sum(relay_legs(race_type))
  roster <- roster |>
    arrange(team_order, leg) |>
    group_by(nation) |>
    filter(n() == n_legs) |>
    ungroup()
  if (nrow(roster) == 0) return(tibble())

  handover <- setNames(rep(0, n_distinct(roster$nation)), unique(roster$nation))
  legs     <- vector("list", n_legs)

  for (lg in seq_len(n_legs)) {
    team <- roster[roster$leg == lg, ]
    ev   <- simulateFieldEvents(df, race_type, team$fullName, handover[team$nation])

    finish <- ev[ev$is_finish, ]
    handover[finish$nation] <- finish$t_end

    # Checkpoint numbers run on across the whole relay
    legs[[lg]] <- ev |>
      mutate(
        leg              = lg,
        checkpoint_index = (lg - 1L) * max(checkpoint_index) + checkpoint_index,
        checkpoint_label = paste0("L", lg, " ", checkpoint_label)
      )
  }
  bind_rows(legs)
}

# Run any race. `sprint_seed` (fullName, race_seconds) gives a pursuit its
# staggered start; without it a pursuit is run as an interval start.
run_race <- function(df, race_type, roster, sprint_seed = NULL) {
  if (is_team_race(race_type)) return(simulateRelayFieldEvents(df, roster, race_type))

  roster  <- arrange(roster, order)
  offsets <- if (race_type == "PU" && !is.null(sprint_seed)) {
    secs <- sprint_seed$race_seconds[match(roster$fullName, sprint_seed$fullName)]
    secs - min(sprint_seed$race_seconds)
  } else if (race_type %in% c("MS", "M6")) {
    rep(0, nrow(roster))
  } else {
    (seq_len(nrow(roster)) - 1) * 30
  }
  simulateFieldEvents(df, race_type, roster$fullName, offsets)
}
