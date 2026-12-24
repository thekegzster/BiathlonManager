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

# ---- Globes ------------------------------------------------------------------

GLOBE_TYPES <- list(Sprint = "SP", Pursuit = "PU", Individual = c("IN", "SI"), `Mass Start` = "MS")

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

# Close the season: keep its globes and goals, then move to the off-season.
finish_season <- function(state) {
  season <- as.character(state$progress$season %||% SEASON_YEAR)
  goals  <- map(state$goals, goal_status, state = state)
  state$past_seasons[[season]] <- list(globes = season_globes(state), goals = goals, history = state$history)
  state$last_topics <- unlist(map(state$goals, "topic"))
  start_new_season(state, goal_pay = sum(map_dbl(goals, \(g) if (g$done) g$pay else 0)))
}

# Globes an athlete won in earlier seasons, e.g. "2026 Overall"
past_globes <- function(state, name) {
  imap(state$past_seasons, function(s, season) {
    won <- filter(s$globes, fullName == name)
    if (nrow(won)) paste(season, won$globe)
  }) |> unlist(use.names = FALSE)
}
