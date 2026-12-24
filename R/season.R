# Season goals, crystal globes and the season summary.

# ---- Federation goals --------------------------------------------------------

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

# What an athlete usually achieves in a season, by their place in a list of all
# starters ordered by rating. Measured from simulated seasons of ten rounds.
SEASON_SHARE <- 0.86  # individual races in a season now, compared with then
EXPECTED <- list(
  "World Cup" = tribble(
    ~place, ~podiums, ~top10, ~top40, ~overall,
       1.5,      7.4,   15.4,   23.8,        4,
       3.5,      5.8,   13.1,   22.5,        7,
         8,      3.2,   10.3,   21.9,        9,
        13,      2.2,    7.5,   18.8,       14,
        18,      1.0,    4.3,   16.4,       25,
        25,      0.5,    2.7,   15.2,       32,
        35,      0.4,    2.2,   12.6,       41,
        45,      0.3,    1.3,   10.2,       49,
        58,      0.1,    0.9,    7.5,       65,
        73,      0.1,    0.4,    4.6,       84,
        95,        0,      0,    0.5,      141
  ),
  "IBU Cup" = tribble(
    ~place, ~podiums, ~top10, ~top40, ~overall,
       1.5,      3.4,    7.2,     13,       14,
         4,      1.9,    5.0,     13,       17,
        10,      1.4,    4.5,   12.7,       20,
        18,      0.7,    2.8,    9.5,       41,
        35,      0.3,    1.4,    7.4,       70,
        58,      0.1,    0.7,    6.7,       85,
        73,        0,    0.3,    5.4,      110,
        95,        0,      0,    1.4,      156,
       130,        0,      0,      0,      200
  )
)

# The athletes every nation would enter in a series if it went by rating alone.
series_entries <- function(athletes, nations, series) {
  athletes |>
    left_join(nations, by = c(nation = "nat", gender = "gender")) |>
    mutate(wc_spots = coalesce(wc_spots, 0),
           order    = rank(-overall_rating, ties.method = "first"), .by = c(nation, gender)) |>
    filter(if (series == "World Cup") order <= wc_spots else order > wc_spots & order <= wc_spots + IBU_SPOTS)
}

# Two goals that fit the team: a place in the overall standings and a number of
# good results. Nations without World Cup places are judged on the IBU Cup.
make_goals <- function(state) {
  nations <- nation_pool(state)
  nation  <- norm_code(state$roster$nation)
  in_wc   <- any(nations$wc_spots[nations$nat == nation] > 0)
  series  <- if (in_wc) "World Cup" else "IBU Cup"

  places <- series_entries(current_athletes(athlete_pool(state), state), nations, series) |>
    mutate(place = rank(-overall_rating, ties.method = "first"), .by = gender) |>
    filter(nation == !!nation) |>
    pull(place)
  expected <- function(what) approx(EXPECTED[[series]]$place, EXPECTED[[series]][[what]], places, rule = 2)$y

  ladder  <- c(1, 3, 5, 10, 15, 20, 30, 40, 60, 80, 100)
  overall <- min(ladder[ladder >= min(0.8 * expected("overall"), 100)])
  totals  <- c("3" = sum(expected("podiums")), "10" = sum(expected("top10")), "40" = sum(expected("top40")))
  finish  <- if (totals[["3"]] >= 6) "3" else if (totals[["10"]] >= 4) "10" else "40"
  list(
    list(kind = "overall", series = series, target = overall),
    list(kind = "finishes", series = series, finish = as.numeric(finish), target = max(2, round(0.9 * SEASON_SHARE * totals[[finish]])))
  )
}

ensure_goals <- function(state) {
  if (!nzchar(norm_code(state$roster$nation))) return(state)
  if (is.null(state$goals)) state$goals <- make_goals(state)
  # Saves from before the championships existed get their goal once they have them
  if (!is.null(state$calendar$championships) && !any(map_lgl(state$goals, \(g) g$kind %in% c("medals", "champs_finish")))) {
    state$goals <- c(state$goals, list(make_champs_goal(state)))
  }
  state
}

# list(label, now, done) for one goal
goal_status <- function(goal, state) {
  if (goal$kind %in% c("medals", "champs_finish")) return(champs_goal_status(goal, state))
  if (goal$kind == "overall") {
    key  <- if (goal$series == "World Cup") "world_cup_" else "ibu_cup_"
    mine <- map(paste0(key, c("m", "w")), \(k) {
      s <- state$standings[[k]]
      s$rank[s$nation == norm_code(state$roster$nation) & s$points > 0]
    }) |> unlist()
    best <- if (length(mine)) min(mine)
    return(list(
      label = if (goal$target == 1) paste("Win the", goal$series, "overall")
              else paste0("Top ", goal$target, " in the ", goal$series, " overall"),
      now   = if (is.null(best)) "\u2013" else ordinal(best),
      done  = !is.null(best) && best <= goal$target
    ))
  }
  finishes <- own_finishes(state, goal$series)
  count    <- sum(finishes[["rank"]] <= goal$finish)
  what     <- if (goal$finish == 3) "podiums" else if (goal$finish == 10) "top 10s" else "points finishes"
  list(label = paste(goal$target, goal$series, what), now = paste(count, "/", goal$target),
       done = count >= goal$target)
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
  start_new_season(state, goals = sum(map_lgl(goals, "done")))
}

# Globes an athlete won in earlier seasons, e.g. "2026 Overall"
past_globes <- function(state, name) {
  imap(state$past_seasons, function(s, season) {
    won <- filter(s$globes, fullName == name)
    if (nrow(won)) paste(season, won$globe)
  }) |> unlist(use.names = FALSE)
}
