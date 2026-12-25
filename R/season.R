# Results of the player's athletes, crystal globes and the season summary.

# Finishes by the player's athletes in individual races of one series.
own_finishes <- function(state, series) {
  nation  <- norm_code(state$roster$nation)
  results <- state$history$results
  results <- results[startsWith(names(results) %||% character(), paste0(series, "|"))]
  results <- keep(results, \(r) "fullName" %in% names(r))  # relays are scored by nation
  own     <- map(results, \(r) which(r$nation == nation))
  tibble(
    fullName = as.character(unlist(map2(results, own, \(r, i) r$fullName[i]), use.names = FALSE)),
    rank     = as.numeric(unlist(map2(results, own, \(r, i) r$rank[i]), use.names = FALSE)),
    key      = rep(names(results) %||% character(), lengths(own))
  )
}

# ---- Preseason ---------------------------------------------------------------

# The preseason is week 0: the budget, the coaches and the team's peaks are settled at HQ,
# next to training, squads and scouting. state$offseason holds the news of the summer
# until the season starts.
in_preseason <- function(st) !is.null(st$offseason) && is.null(st$offseason$team) && is.null(st$job$talks)

start_season <- function(st) {
  st$offseason <- NULL
  if (!is.null(st$money)) st$money$saved <- budget_left(st)
  st <- ensure_scouting(run_coaches(settle_squads(st)))
  if (runs_job(st, "scouting")) scout_week(st) else st
}

# Saves that waited in week 0 after their decisions
reopen_preseason <- function(st) {
  waits <- is.null(st$offseason) && is.null(st$job$talks) && (st$time$week %||% 0L) == 0 && NROW(st$history$races) == 0
  if (waits) st$offseason <- list(first = TRUE)
  st
}

# ---- Globes ------------------------------------------------------------------

GLOBE_TYPES <- list(Sprint = "SP", Pursuit = "PU", Individual = c("IN", "SI"), `Mass Start` = "MS")

# The leaders' bibs in a race: list(yellow = overall leader, red = leader of the
# discipline), NA as long as there is none. Before the first race the yellow one is for
# last season's winner. World Championships and Olympics follow the World Cup.
leader_bibs <- function(state, info) {
  first <- function(s) if (NROW(s) > 0 && s$points[1] > 0) s$fullName[1] else NA_character_
  if (info$series == JUNIOR) return(list(yellow = first(junior_standings(state, info$gender)), red = NA_character_))
  if (info$series == CHAMPS) info$series <- "World Cup"
  yellow <- first(state$standings[[standings_key(info)]])
  if (is.na(yellow)) yellow <- first(state$previous_standings[[standings_key(info)]])

  types <- c(detect(GLOBE_TYPES, \(x) info$race_type %in% x), if (is_mass_start(info$race_type)) c("MS", "M6"))
  part  <- strsplit(as.character(names(state$history$results)), "|", fixed = TRUE)
  same  <- map_lgl(part, \(p) p[1] == info$series && p[3] %in% types && p[4] == info$gender)
  races <- bind_rows(state$history$results[same])
  red   <- if (nrow(races) > 0) {
    races |>
      summarise(points = sum(points_for_place(rank)), wins = sum(rank == 1), .by = fullName) |>
      arrange(desc(points), desc(wins), fullName) |> first()
  } else NA_character_
  list(yellow = yellow, red = red)
}
bib_class <- function(name, bibs) {
  yellow <- name %in% bibs$yellow
  red    <- name %in% bibs$red
  case_when(yellow & red ~ "bib-both", yellow ~ "bib-yellow", red ~ "bib-red", TRUE ~ "")
}

# Winners of every World Cup globe this season: name, gender, fullName, nation, points
season_globes <- function(state) {
  overall <- map(c("M", "W"), function(g) {
    s <- state$standings[[paste0("world_cup_", tolower(g))]]
    if (NROW(s) > 0) transmute(s[1, ], globe = "Overall", gender = g, fullName, nation, points)
  })
  races <- imap(state$history$results, function(r, key) {
    part <- strsplit(key, "|", fixed = TRUE)[[1]]
    if (part[1] != "World Cup" || !"fullName" %in% names(r)) return(NULL)
    transmute(r, type = part[3], gender = part[4], fullName, nation, points = points_for_place(rank))
  }) |> bind_rows()

  discipline <- if (nrow(races) > 0) {
    lookup <- unlist(imap(GLOBE_TYPES, \(types, name) setNames(rep(name, length(types)), types)) |> unname())
    races |>
      mutate(globe = lookup[type]) |>
      filter(!is.na(globe)) |>
      summarise(points = sum(points), .by = c(globe, gender, fullName, nation)) |>
      slice_max(points, n = 1, by = c(globe, gender), with_ties = FALSE) |>
      arrange(match(globe, names(GLOBE_TYPES)), gender)
  }
  relay <- state$standings$world_cup_relay
  relay <- if (NROW(relay) > 0) transmute(relay[1, ], globe = "Relay", gender = "X", fullName = NA_character_, nation, points)
  none <- tibble(globe = character(), gender = character(), fullName = character(), nation = character(), points = numeric())
  bind_rows(none, overall, discipline, relay)
}

# Close the season: keep its globes and goals. Then the off-season follows, unless the
# player's job has to be talked about first (R/job.R).
finish_season <- function(state) {
  state  <- ensure_job(state)
  season <- as.character(state$progress$season %||% SEASON_YEAR)
  state  <- settle_objectives(state, final = TRUE)
  goals  <- goals_status(state)
  state$past_seasons[[season]] <- list(globes = season_globes(state), goals = goals, history = state$history)
  state$careers <- bind_rows(state$careers, played_season(state))
  state$last_topics <- unlist(map(state$goals, "topic"))
  state$record <- c(state$record, list(season_record(state)))
  state <- open_talks(state)
  state$job$goal_pay      <- sum(map_dbl(goals, \(g) if (g$done) g$pay else 0))
  state$job$challenge_pay <- challenge_pay(state)
  if (is.null(state$job$talks)) next_season(state) else state
}
next_season <- function(state) {
  pay <- state$job$goal_pay
  more <- state$job$challenge_pay %||% 0
  state$job$goal_pay <- state$job$challenge_pay <- state$job$hoped <- NULL
  start_new_season(state, goal_pay = pay, challenge_pay = more)
}

# Globes an athlete won in earlier seasons, e.g. "2026 Overall"
past_globes <- function(state, name) {
  imap(state$past_seasons, function(s, season) {
    won <- filter(s$globes, fullName == name)
    if (nrow(won)) paste(season, won$globe)
  }) |> unlist(use.names = FALSE)
}
