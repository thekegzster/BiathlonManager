# Running career races: who can start, the startlist, and storing the result.
# These functions take the career state and return a new one.

# Who the player can pick for a race: list(pools, seed), with one pool per gender:
# list(athletes, cap, default). NULL if a pursuit's sprint hasn't been run.
career_race_pools <- function(st, info) {
  nation <- norm_code(st$roster$nation)
  seed   <- NULL
  if (info$race_type == "PU") {
    sprint <- st$history$results[[race_key(info, "SP")]]
    if (is.null(sprint)) return(NULL)
    seed <- sprint_top60(sprint)
  }

  legs    <- if (is_team_race(info$race_type)) relay_legs(info$race_type, info$gender)
  genders <- if (info$gender == "X") names(legs) else info$gender
  is_wc   <- info$series == "World Cup"

  pools <- lapply(setNames(genders, genders), function(g) {
    athletes <- own_athletes(st) |>
      filter(gender == g) |>
      current_athletes(st) |>
      filter(!out) |>
      arrange(desc(overall_rating), fullName)

    if (!is.null(seed)) {
      athletes <- filter(athletes, fullName %in% seed$fullName)
      return(list(athletes = athletes, cap = nrow(athletes), default = athletes$fullName))
    }

    spots <- nation_spots(nation, g, nation_pool(st))
    squad <- st$roster$assignments[[g]][[if (is_wc) "wc" else "ibu"]]
    cap   <- if (is_wc && spots == 0) 0L else if (!is.null(legs)) legs[[g]] else if (is_wc) spots else IBU_SPOTS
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

# A sensible team when the player lets the week run by itself: the fittest of the
# squad for this series, topped up with others if a relay needs them.
auto_picks <- function(st, info, pools) {
  busy <- busy_athletes(st, info)
  bind_rows(imap(pools, function(pool, g) {
    squad <- st$roster$assignments[[g]][[if (info$series == "World Cup") "wc" else "ibu"]]
    pool$athletes |>
      mutate(shape = overall_rating + form - 8 * map_dbl(energy, tiredness) - 1.5 * map_dbl(setback, \(s) s$cost %||% 0)) |>
      filter(info$race_type == "PU" | !fullName %in% busy) |>
      filter(is_team_race(info$race_type) | info$race_type == "PU" | fullName %in% squad) |>
      arrange(!fullName %in% squad, desc(shape)) |>
      head(pool$cap) |>
      select(fullName, nation, gender)
  }))
}

# Startlist for a career race: the player's picks plus the other nations' teams.
career_startlist <- function(st, info, picks, seed = NULL) {
  nation   <- norm_code(st$roster$nation)
  g        <- info$gender
  nations  <- nation_pool(st)
  athletes <- available_athletes(st)
  # In round 1 last season's standings still count
  all_standings <- if (info$round > 1) st$standings else st$previous_standings
  standings     <- all_standings[[standings_key(info)]]

  if (is_team_race(info$race_type)) {
    if (info$series == "World Cup") athletes <- world_cup_athletes(athletes, nations)
    roster <- build_relay_startlist(athletes, info$race_type, g, standings)
    if (nrow(picks) == sum(relay_legs(info$race_type))) return(set_relay_team(roster, nation, picks))
    return(filter(roster, nation != !!nation))
  }

  if (info$race_type == "PU") {
    return(pursuit_roster(seed, athlete_pool(st)) |>
      filter(fullName %in% athletes$fullName, nation != !!nation | fullName %in% picks$fullName))
  }

  is_ibu  <- info$series == "IBU Cup"
  entries <- build_base_startlist(
    athletes, nations, g,
    standings      = all_standings,
    race_history   = st$history,
    max_spots_cap  = if (is_ibu) IBU_SPOTS else Inf,
    is_ibu         = is_ibu,
    player_nation  = nation,
    player_wc_excl = st$roster$assignments[[g]]$wc,
    busy           = busy_athletes(st, info)
  ) |>
    filter(nation != !!nation) |>
    bind_rows(picks)

  if (!info$race_type %in% c("MS", "M6")) {
    return(seed_startlist(entries, info$race_type, standings, athletes = athlete_pool(st)))
  }
  seed_startlist(entries, info$race_type, standings, athletes = athlete_pool(st),
                 event_points = event_points(st, info), locked = picks$fullName)
}

# Simulate a race in one go: list(results, events)
simulate_career_race <- function(st, info, picks, seed = NULL) {
  events <- athlete_pool(st) |>
    apply_training_to_field(st) |>
    apply_venue_to_field(info$venue_id) |>
    run_race(info$race_type, career_startlist(st, info, picks, seed), seed)
  list(results = compute_results(events, info$race_type, is_pursuit = !is.null(seed)), events = events)
}

# Store a finished race: standings, calendar progress, history, and its effect on
# the athletes who started.
record_race <- function(st, results, info, starters) {
  st  <- apply_race_effects(st, results, starters)
  key <- standings_key(info)
  ids <- if (is_team_race(info$race_type)) "nation" else c("fullName", "nation")
  st$standings[[key]] <- add_to_standings(st$standings[[key]], results, ids)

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
  st
}

# Run every race left this week with automatic teams.
simulate_week <- function(st, progress = function(share, info) NULL) {
  total <- sum(map_int(c("World Cup", "IBU Cup"), \(s) nrow(pending_races(st, s, st$time$week))))
  done  <- 0
  while (!is.null(info <- find_next_pending_race(st))) {
    progress(done / total, info)
    race <- career_race_pools(st, info)
    sim  <- simulate_career_race(st, info, auto_picks(st, info, race$pools), race$seed)
    st   <- record_race(st, sim$results, info, unique(sim$events$fullName))
    done <- done + 1
  }
  st
}
