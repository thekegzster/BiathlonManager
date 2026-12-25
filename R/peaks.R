# When teams are at their best. Every team builds up for the championships and for one other
# venue: the player picks theirs in the preseason, other countries like to pick a race at
# home. It moves form up around those weeks and down in the others, and evens out over a
# season. state$peaks holds the round of that venue by nation.

PEAK_HEIGHT <- c(champs = 5, venue = 4)      # rating points
PEAK_WIDTH  <- c(champs = 1.6, venue = 1.1)  # weeks
PEAK_HOME   <- 0.6                           # how often another country picks a home race

# Form points in every week of the season; `round`: of the other venue, or NULL
peak_curve <- function(state, round = NULL) {
  weeks  <- seq_len(season_weeks(state))
  champs <- if (is.null(state$calendar$championships)) max(weeks) - 2 else champs_after(state$calendar) + 1.5
  bump   <- \(kind, week) PEAK_HEIGHT[[kind]] * exp(-((weeks - week) / PEAK_WIDTH[[kind]])^2)
  curve  <- bump("champs", champs)
  cal    <- state$calendar$race_calendar
  if (!is.null(round)) curve <- pmax(curve, bump("venue", cal$week[cal$series == "World Cup" & cal$round == round][1]))
  curve - mean(curve)
}

# Form points of these athletes this week
peak_form <- function(state, names) {
  week <- state$time$week %||% 0L
  if (is.null(state$peaks) || !is.null(state$offseason) || week < 1) return(rep(0, length(names)))
  week  <- min(week, season_weeks(state))
  pool  <- athlete_pool(state)
  round <- as.numeric(state$peaks[pool$nation[match(names, pool$fullName)]] |> map_dbl(\(r) r %||% NA_real_))
  now   <- map_dbl(set_names(unique(round)), \(r) peak_curve(state, if (!is.na(r)) r)[week])
  unname(now[match(round, unique(round))])
}

# A new season: other countries choose, the player hasn't yet
new_peaks <- function(state) {
  cal     <- state$calendar$race_calendar
  rounds  <- distinct(cal[cal$series == "World Cup", ], round, country)
  nations <- setdiff(unique(athlete_pool(state)$nation), norm_code(state$roster$nation))
  state$peaks <- map(set_names(nations), function(n) {
    home <- rounds$round[rounds$country == n]
    if (length(home) > 0 && runif(1) < PEAK_HOME) pick_one(home) else pick_one(rounds$round)
  })
  state
}

# Seasons that began when single athletes had plans
ensure_peaks <- function(state) if (any(map_lgl(state$peaks, is.character))) new_peaks(state) else state

own_peak <- function(state) state$peaks[[norm_code(state$roster$nation)]]

# Choosing the same again takes it back
choose_peak <- function(state, round) {
  state$peaks[[norm_code(state$roster$nation)]] <- if (!identical(own_peak(state), round)) round
  state
}
