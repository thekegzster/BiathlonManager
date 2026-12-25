# Running career races: who can start, the startlist, and storing the result.
# These functions take the career state and return a new one.

# Who the player can pick for a race: list(pools, seed), with one pool per gender:
# list(athletes, cap, default). NULL if a pursuit's sprint hasn't been run.
# `open`: treat a mass start as if everyone could enter it.
career_race_pools <- function(st, info, open = FALSE) {
  nation <- norm_code(st$roster$nation)
  seed   <- NULL
  if (info$race_type == "PU") {
    sprint <- st$history$results[[race_key(info, "SP")]]
    if (is.null(sprint)) return(NULL)
    seed <- sprint_top60(sprint)
  }

  legs    <- if (is_team_race(info$race_type)) relay_legs(info$race_type, info$gender)
  genders <- if (info$gender == "X") names(legs) else info$gender
  resting <- squad_of(st, "practice")
  away    <- away_now(st)
  is_wc   <- info$series == "World Cup"
  champs  <- info$series == CHAMPS
  squad_key <- squad_for(info$series)

  own     <- current_athletes(own_athletes(st), st)
  own     <- own[order(-own$overall_rating, own$fullName), ]

  qualified <- if (is_mass_start(info$race_type) && !open) mass_start_qualifiers(st, info)$fullName

  pools <- lapply(setNames(genders, genders), function(g) {
    athletes <- own[own$gender == g & !own$out & !own$fullName %in% away, ]
    if (info$series == JUNIOR) athletes <- athletes[is_junior(athletes$age), ]

    if (!is.null(seed)) {
      athletes <- athletes[athletes$fullName %in% seed$fullName, ]
      return(list(athletes = athletes, cap = nrow(athletes), default = setdiff(athletes$fullName, resting)))
    }

    spots <- switch(squad_key %||% "champs", champs = champs_spots(nation, g, nation_pool(st)), wc = nation_spots(nation, g, nation_pool(st)),
                    junior = JUNIOR_SPOTS, IBU_SPOTS)
    # Everyone who isn't in the practice squad can be picked for the championships, best first
    squad <- if (champs) setdiff(athletes$fullName, resting) else st$roster$assignments[[g]][[squad_key]]
    # Places in a mass start belong to athletes, not nations
    if (!is.null(qualified)) {
      athletes <- athletes[athletes$fullName %in% qualified, ]
      return(list(athletes = athletes, cap = nrow(athletes), default = intersect(athletes$fullName, squad)))
    }
    # A single World Cup place is for one athlete, not a relay team
    if (is_wc && !is.null(legs) && spots == 1) spots <- 0L
    cap   <- if (spots == 0) 0L else if (!is.null(legs)) legs[[g]] else spots
    # A relay needs a full team; otherwise enter as many as are available
    if (!is.null(legs) && nrow(athletes) < cap) cap <- 0L
    default <- if (info$gender == "X") character() else head(intersect(squad, athletes$fullName), cap)
    list(athletes = athletes, cap = as.integer(min(cap, nrow(athletes))), default = default)
  })

  # A relay team is all or nothing
  if (!is.null(legs) && any(map_int(pools, "cap") == 0)) pools <- lapply(pools, \(p) modifyList(p, list(cap = 0L)))
  list(pools = pools, seed = seed)
}

# Everyone who already raced in the other series this week.
busy_athletes <- function(st, info) {
  races <- st$history$races
  if (nrow(races) == 0) return(character())
  other <- races$key[races$week == st$time$week & races$series != info$series & races$gender == info$gender]
  as.character(unlist(map(st$history$results[other], "fullName"), use.names = FALSE))
}

# The team when the player lets the week run by itself: the best of the squad for
# this series, topped up with others if a relay needs them. Tired and ill athletes
# count for less and the practice squad never races. Form is left out on purpose: the
# choice can then be predicted, which is what makes projected_energy() right.
auto_picks <- function(st, info, pools) {
  busy   <- busy_athletes(st, info)
  relay  <- is_team_race(info$race_type)
  spared <- if (relay) relay_promise(st, info, "no_relay")
  anchor <- if (relay) relay_promise(st, info, "anchor")
  bind_rows(imap(pools, function(pool, g) {
    squads <- st$roster$assignments[[g]]
    squad  <- if (info$series == CHAMPS) pool$athletes$fullName else squads[[squad_for(info$series)]]
    # Plain indexing: this runs dozens of times for a projection
    a     <- pool$athletes
    entry <- !a$fullName %in% squads$practice
    if (info$race_type != "PU") {
      entry <- entry & !a$fullName %in% busy & (is_team_race(info$race_type) | a$fullName %in% squad)
    }
    a     <- a[entry, ]
    shape <- round(a$overall_rating) - 8 * map_dbl(a$energy, tiredness) - 1.5 * map_dbl(a$setback, \(s) s$cost %||% 0)
    team  <- a[head(order(a$fullName %in% spared, !a$fullName %in% anchor, !a$fullName %in% squad, -shape, a$fullName), pool$cap), c("fullName", "nation", "gender")]
    team[order(team$fullName %in% anchor), ]
  }))
}

# Energy of the player's athletes after the races left this week, this week's
# training and all of next week's races, as a named vector. It plays the weeks
# through on a copy of the save, without running any race.
projected_energy <- function(st) {
  mine <- squad_names(st)
  st$world <- list(athletes = own_athletes(st), nations = nation_pool(st))  # nobody else is needed
  st$athlete_development <- setNames(lapply(mine, get_dev, state = st), mine)
  if (NROW(st$history$races) == 0) {
    st$history$races <- data.frame(week = integer(), series = character(), gender = character(), key = character())
  }
  st   <- race_through(st)
  if (st$time$week < season_weeks(st)) {
    for (name in mine) {
      dev <- st$athlete_development[[name]]
      dev$energy <- clamp(dev$energy + TRAINING_PLANS[[get_plan(st, name)]]$energy, 0, 100)
      if (!is.null(dev$setback)) {
        dev$setback$weeks <- dev$setback$weeks - 1
        if (dev$setback$weeks <= 0) dev["setback"] <- list(NULL)
      }
      st$athlete_development[[name]] <- dev
    }
    st$time$week <- st$time$week + 1L
    st <- race_through(st)
  }
  map_dbl(st$athlete_development[mine], "energy")
}

# Take the energy of every race left this week from the athletes expected to start.
race_through <- function(st) {
  for (series in SERIES) {
    races <- pending_races(st, series, st$time$week)
    for (i in seq_len(nrow(races))) {
      info <- race_info(races[i, ])
      race <- career_race_pools(st, info, open = TRUE)
      if (is.null(race)) next
      picks <- auto_picks(st, info, race$pools)
      legs  <- if (is_team_race(info$race_type)) sum(relay_legs(info$race_type, info$gender))
      if (!is.null(legs) && nrow(picks) < legs) next
      for (name in c(picks$fullName, if (info$race_type == "PU") missed_pursuit(st, info))) {
        st$athlete_development[[name]]$energy <- clamp(st$athlete_development[[name]]$energy + RACE_ENERGY, 0, 100)
      }
      if (!is.null(legs)) next

      # Later races look at who started. That everyone makes the pursuit and the
      # mass start is fine here: missing them costs the same energy.
      key <- race_key(info)
      st$history$results[[key]] <- cbind(picks, rank = seq_len(nrow(picks)), race_seconds = rep(0, nrow(picks)))
      this <- data.frame(week = st$time$week, series = series, gender = info$gender, key = key)
      st$history$races <- rbind(st$history$races[names(this)], this)
    }
  }
  st
}

# Athletes who raced the sprint but didn't make its pursuit. They train that day
# instead, which costs them as much energy as the race.
missed_pursuit <- function(st, info) {
  sprint <- st$history$results[[race_key(info, "SP")]]
  missed <- sprint$fullName[sprint$rank > 60]
  setdiff(missed, squad_of(st, "practice"))
}

# The same for a mass start: who would have started if everyone could.
missed_mass_start <- function(st, info) {
  open <- auto_picks(st, info, career_race_pools(st, info, open = TRUE)$pools)
  setdiff(open$fullName, mass_start_qualifiers(st, info)$fullName)
}

# The field of a mass start, best first: the top of the overall standings, then the
# best of this week's event. The same rules for every nation, the player's too.
# `athletes`: everyone who could start.
mass_start_qualifiers <- function(st, info, athletes = available_athletes(st)) {
  overall <- st$standings[[standings_key(info)]]
  if (NROW(overall) == 0) overall <- st$previous_standings[[standings_key(info)]]
  overall <- overall[overall$points > 0, ]
  points  <- event_points(st, info)

  athletes <- athletes[athletes$gender == info$gender & !athletes$fullName %in% busy_athletes(st, info), ]
  place    <- if (NROW(overall) > 0) overall$rank[match(athletes$fullName, overall$fullName)] else rep(NA, nrow(athletes))
  raced    <- athletes$fullName %in% names(points)
  # Without points or a race this week, only athletes from the right series can fill up the field
  nations  <- nation_pool(st)
  in_wc    <- athletes$nation %in% nations$nat[nations$gender == info$gender & nations$wc_spots > 0]
  ranked   <- order(place, !raced, -athletes$overall_rating)
  ranked   <- athletes[ranked[(!is.na(place) | raced | info$series == "IBU Cup" | in_wc)[ranked]], ]

  points <- if (is.null(points)) rep(0, nrow(ranked)) else coalesce(as.numeric(points[ranked$fullName]), 0)
  mass_start_field(ranked, field_cap_for(info$race_type), points, if (info$series == CHAMPS) CHAMPS_SPOTS else Inf)
}

# The World Cup and IBU Cup teams of a country: athletes with their gender, squad ("wc" or
# "ibu") and place in that cup. For rivals: who started there this week, then those with the
# best claim to the places left. The ill and injured who would be in it come on top.
country_teams <- function(st, nation) {
  nations   <- filter(nation_pool(st), nat == !!nation)
  team      <- current_athletes(filter(athlete_pool(st), nation == !!nation), st)
  standings <- if (NROW(st$standings$world_cup_m) + NROW(st$standings$world_cup_w) > 0) st$standings else st$previous_standings
  races     <- if (NROW(st$history$races) > 0) filter(st$history$races, week == st$time$week)
  started   <- function(series) as.character(unlist(map(st$history$results[races$key[races$series == series]], "fullName"), use.names = FALSE))

  map(c("M", "W"), function(g) {
    pool <- filter(team, gender == g)
    if (nation == norm_code(st$roster$nation)) {
      squads <- st$roster$assignments[[g]][c("wc", "ibu")]
    } else {
      # Best claims first, up to the number of places among the healthy
      choose <- function(series, n, taken) {
        a <- filter(pool, !fullName %in% taken)
        a <- a[order(!a$fullName %in% started(series), -selection_score(a, g, standings, st$history, series == "IBU Cup")), ]
        a$fullName[cumsum(!a$out) - (!a$out) < n]
      }
      own    <- filter(nations, gender == g)
      squads <- list(wc = choose("World Cup", sum(own$wc_spots), started("IBU Cup")))
      squads$ibu <- choose("IBU Cup", min(IBU_SPOTS, sum(own$spots)), c(squads$wc, started("World Cup")))
    }
    imap(squads, function(names, key) {
      table <- standings[[paste0(if (key == "wc") "world_cup_" else "ibu_cup_", tolower(g))]]
      filter(pool, fullName %in% names) |>
        mutate(squad = key, place = if (NROW(table) > 0) table$rank[match(fullName, table$fullName)] else NA_real_)
    })
  }) |> list_flatten() |> bind_rows() |> arrange(desc(known_rating(st, fullName, overall_rating)))
}

# Startlist for a career race: the player's picks plus the other nations' teams. `groups`:
# when the picks start, by name (R/weather.R).
career_startlist <- function(st, info, picks, seed = NULL, groups = settle_groups(picks$fullName)) {
  nation   <- norm_code(st$roster$nation)
  g        <- info$gender
  nations  <- nation_pool(st)
  athletes <- available_athletes(st)
  if (info$series == "World Cup" && info$race_type != "PU") athletes <- athletes[!skips_for_champs(st, athletes), ]
  # In round 1 last season's standings still count
  all_standings <- if (info$round != 1) st$standings else st$previous_standings
  standings     <- all_standings[[standings_key(info)]]

  if (is_team_race(info$race_type)) {
    if (info$series != "IBU Cup") athletes <- world_cup_athletes(athletes, filter(nations, wc_spots > 1))
    roster <- build_relay_startlist(athletes, info$race_type, g, standings)
    if (nrow(picks) == sum(relay_legs(info$race_type))) return(set_relay_team(roster, nation, picks))
    return(filter(roster, nation != !!nation))
  }

  if (info$race_type == "PU") {
    return(pursuit_roster(seed, athlete_pool(st)) |>
      filter(fullName %in% athletes$fullName, nation != !!nation | fullName %in% picks$fullName))
  }

  if (is_mass_start(info$race_type)) {
    return(athletes |>
      filter(nation != !!nation | fullName %in% picks$fullName) |>
      mass_start_qualifiers(st = st, info = info) |>
      mutate(order = row_number()) |>
      select(fullName, nation, gender, order))
  }

  if (info$series == JUNIOR) {
    team    <- setdiff(junior_teams(st, athletes, g), busy_athletes(st, info))
    entries <- bind_rows(select(filter(athletes, fullName %in% team), fullName, nation, gender), picks)
    return(seed_startlist(entries, info$race_type, athletes = athlete_pool(st)) |> use_start_groups(groups, race_weather(st, info), nation))
  }

  is_ibu  <- info$series == "IBU Cup"
  if (is_ibu && junior_week(st)) athletes <- filter(athletes, !fullName %in% junior_teams(st, athletes, g))
  entries <- build_base_startlist(
    athletes, nations, g,
    standings      = all_standings,
    race_history   = st$history,
    max_spots_cap  = switch(info$series, "World Cup" = Inf, "IBU Cup" = IBU_SPOTS, CHAMPS_SPOTS),
    is_ibu         = is_ibu,
    player_nation  = nation,
    player_wc_excl = st$roster$assignments[[g]]$wc,
    busy           = busy_athletes(st, info)
  ) |>
    filter(nation != !!nation) |>
    bind_rows(picks)

  seed_startlist(entries, info$race_type, standings, athletes = athlete_pool(st)) |> use_start_groups(groups, race_weather(st, info), nation)
}

# Simulate a race in one go: list(results, events). `...`: start groups
simulate_career_race <- function(st, info, picks, seed = NULL, ...) {
  st     <- ensure_weather(st, info)
  events <- athlete_pool(st) |>
    apply_training_to_field(st) |>
    apply_venue_to_field(info$venue_id) |>
    run_race(info$race_type, career_startlist(st, info, picks, seed, ...), seed, weather = race_weather(st, info))
  list(results = compute_results(events, info$race_type, is_pursuit = !is.null(seed)), events = events)
}

# Store a finished race: standings, calendar progress, history, and its effect on
# the athletes who started.
record_race <- function(st, results, info, starters) {
  book   <- if (info$series %in% c("World Cup", CHAMPS)) record_book(st)
  missed <- if (info$race_type == "PU") missed_pursuit(st, info) else if (is_mass_start(info$race_type)) missed_mass_start(st, info)
  st     <- apply_race_effects(st, results, starters) |> race_moods(results, info, starters) |> race_comebacks(results, info, starters)
  for (name in setdiff(missed, starters)) {
    dev <- get_dev(st, name)
    dev$energy <- clamp(dev$energy + RACE_ENERGY, 0, 100)
    st$athlete_development[[name]] <- dev
  }
  if (info$series == CHAMPS) {
    st$medals <- bind_rows(all_medals(st), race_medals(st, results, info, starters))
  } else if (info$series != JUNIOR) {
    key <- standings_key(info)
    ids <- if (is_team_race(info$race_type)) "nation" else c("fullName", "nation")
    st$standings[[key]] <- add_to_standings(st$standings[[key]], results, ids)
  }

  cal  <- st$calendar$race_calendar
  nos  <- cal$race_no[cal$series == info$series & cal$round == info$round]
  this <- cal$race_no[cal$series == info$series & cal$round == info$round &
                        cal$race_type == info$race_type & cal$gender == info$gender]
  left <- nos[nos > this]
  st$calendar$progress[[info$series]][[as.character(info$round)]] <-
    if (length(left)) min(left) else NA_integer_   # NA = round complete

  id <- race_key(info)
  st$history$races <- bind_rows(
    st$history$races,
    tibble(week = as.integer(st$time$week), series = info$series, round = info$round,
           venue_id = info$venue_id, race_type = info$race_type, gender = info$gender, key = id)
  )
  st$history$results[[id]] <- select(results, -country, -any_of(c("penalty_loops", "extra_rounds")))
  if (!is.null(book)) st <- note_records(st, book)
  settle_objectives(st, starters)
}

# Does the player have anyone for this race?
can_enter <- function(st, info) {
  nation  <- norm_code(st$roster$nation)
  genders <- if (info$gender == "X") c("M", "W") else info$gender
  if (info$series == "World Cup" && all(map_int(genders, \(g) nation_spots(nation, g, nation_pool(st))) == 0)) return(FALSE)
  if (info$series %in% c("IBU Cup", JUNIOR) && !is_team_race(info$race_type) && length(st$roster$assignments[[info$gender]][[squad_for(info$series)]]) == 0) return(FALSE)
  race <- career_race_pools(st, info)
  !is.null(race) && any(map_int(race$pools, "cap") > 0)
}

# The next race this week with the player's athletes in it, or NULL. `series`: where to look.
next_own_race <- function(st, series = SERIES) {
  for (s in series) {
    races <- pending_races(st, s, st$time$week)
    for (i in seq_len(nrow(races))) {
      info <- race_info(races[i, ])
      if (can_enter(st, info)) return(info)
    }
  }
  NULL
}

# Run races left this week with automatic teams: all of them, or only those of the
# same series before race `until`.
simulate_week <- function(st, progress = function(share, info) NULL, until = NULL) {
  coming <- function() {
    if (is.null(until)) return(find_next_pending_race(st))
    left <- pending_races(st, until$series, st$time$week)
    if (nrow(left) == 0 || race_key(race_info(left[1, ])) == race_key(until)) NULL else race_info(left[1, ])
  }
  total <- sum(map_int(until$series %||% SERIES, \(s) nrow(pending_races(st, s, st$time$week))))
  done  <- 0
  while (!is.null(info <- coming())) {
    progress(done / total, info)
    race <- career_race_pools(st, info)
    picks <- auto_picks(st, info, race$pools)
    st    <- ensure_weather(st, info)
    wish  <- if (runs_job(st, "groups")) coach_groups(st, info, left_join(picks, bind_rows(map(race$pools, "athletes"))[c("fullName", "overall_rating")], by = "fullName"))
    sim   <- simulate_career_race(st, info, picks, race$seed, settle_groups(picks$fullName, wish %||% integer()))
    st   <- record_race(st, sim$results, info, unique(sim$events$fullName))
    done <- done + 1
  }
  st
}
