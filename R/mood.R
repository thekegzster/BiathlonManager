# How the player's athletes feel (0-100, 60 is content). It follows from what happens to
# them, drifts back to content, and nudges their form. Rivals have no mood.
# Everything here lives in state$team_life, emptied every summer:
#   squads    last week's squads, to notice who was moved
#   moment    this week's moment (R/moments.R), seen: kinds shown so far, asked: who came last,
#             coach_asked: questions of the coaches (R/coach_jobs.R)
#   promises  list(kind, name, series, round, until)
#   away      by athlete: the last week they are not with the team
#   later     list(week, who, text, effects): what comes of an answer weeks ago
#   farewell  athletes in their last season, staying: talked out of stopping
#   comebacks goals of this week for unhappy athletes, by name (R/comebacks.R)
#   news      list(name, text): shown and cleared when the week changes
#   cheered   goals of unhappy athletes reached in the last week, the same

MOOD_START <- 60
MOOD_FADE  <- 0.12  # share of the way back to content every week
MOOD_FORM  <- 0.35  # weekly form points of a perfect mood
DROPPED    <- 9
PROMOTED   <- 10

get_mood <- function(state, name) get_dev(state, name)$mood %||% MOOD_START

# `why`: what they would say about it if it made them unhappy. Kept in `mood_why` (points
# lost by reason) until it is forgotten.
change_mood <- function(state, name, by, why = NULL) {
  for (n in name) {
    dev <- get_dev(state, n)
    dev$mood <- clamp((dev$mood %||% MOOD_START) + by, 0, 100)
    if (by < 0 && !is.null(why)) dev$mood_why[why] <- sum(dev$mood_why[why], by, na.rm = TRUE)
    state$athlete_development[[n]] <- dev
  }
  state
}

# Weekly form points from an athlete's mood
mood_push <- function(mood) if (is.null(mood)) 0 else MOOD_FORM * clamp((mood - MOOD_START) / 40, -1, 1)

# Unhappy athletes stop earlier, happy ones stay on
mood_retirement <- function(mood) if (mood < 30) 1.7 else if (mood >= 80) 0.6 else 1

add_news <- function(state, name, text) {
  state$team_life$news <- c(state$team_life$news, list(list(name = name, text = text)))
  state
}

# Away this week, so not up for selection
away_now <- function(state) {
  away <- state$team_life$away
  # A save from before they could be away for longer
  if (is.list(away)) return(if (identical(as.integer(away$week), as.integer(state$time$week))) away$names else character())
  names(away)[away >= state$time$week]
}

# ---- After a race ------------------------------------------------------------

race_moods <- function(state, results, info, starters) {
  nation <- norm_code(state$roster$nation)
  own    <- intersect(starters, own_athletes(state)$fullName)
  if (length(own) == 0) return(state)
  for (name in own) if (get_dev(state, name)$energy < 35) state <- change_mood(state, name, -4, "You let me race on empty legs.")

  if (!"fullName" %in% names(results)) {
    rank <- results$rank[results$nation == nation]
    if (length(rank) && rank <= 3) state <- change_mood(state, own, if (rank == 1) 7 else 4)
    return(relay_promises(state, results, info, own))
  }
  pool     <- athlete_pool(state)
  overall  <- coalesce(pool$overall_rating[match(results$fullName, pool$fullName)], 60)
  expected <- rank(-overall, ties.method = "average")
  for (i in which(results$fullName %in% own)) {
    better <- clamp(12 * (expected[i] - results$rank[i]) / nrow(results), -4, 4)
    podium <- if (results$rank[i] == 1) 6 else if (results$rank[i] <= 3) 4 else 0
    state  <- change_mood(state, results$fullName[i], better + podium, "My races are going badly.")
  }
  state
}

# Promises about this relay: who runs last, and who doesn't have to
relay_promises <- function(state, results, info, own) {
  legs <- if ("legs" %in% names(results)) results$legs[[match(norm_code(state$roster$nation), results$nation)]]
  last <- if (!is.null(legs)) tail(legs$fullName, 1)
  here <- function(p) p$kind %in% c("anchor", "no_relay") && p$series == info$series && p$round == info$round && p$gender == info$gender
  for (p in keep(state$team_life$promises, here)) {
    kept <- if (p$kind == "anchor") is.null(last) || last == p$name else !p$name %in% own
    if (!kept) state <- add_news(change_mood(state, p$name, -14, "You broke your promise."), p$name, "You promised.")
  }
  state$team_life$promises <- discard(state$team_life$promises, here)
  state
}

relay_promise <- function(state, info, kind) {
  p <- detect(state$team_life$promises, \(p) p$kind == kind && p$series == info$series && p$round == info$round && p$gender == info$gender)
  p$name
}

# ---- Why they are unhappy ----------------------------------------------------

WHY_DROPPED  <- "I lost my place in the World Cup team."
WHY_BETTER   <- "I'm good enough for the World Cup."
WHY_PRACTICE <- "I want to race, not only practice."
UNHAPPY      <- 45  # below this mood

fade_reasons <- function(why) {
  why <- why * (1 - MOOD_FADE)
  if (any(why < -1.5)) why[why < -1.5]
}

# The main reasons an athlete of the player is unhappy, the worst first
mood_reasons <- function(state, name, n = 3) {
  dev <- get_dev(state, name)
  if (length(dev$mood_why)) return(names(head(sort(dev$mood_why), n)))
  # A save from before reasons were kept: what it looks like now
  for (g in names(state$roster$assignments)) {
    squads <- state$roster$assignments[[g]]
    if (name %in% squads$practice) return(WHY_PRACTICE)
    if (name %in% squads$ibu) {
      team <- filter(current_athletes(own_athletes(state), state), gender == g)
      wc   <- team$overall_rating[team$fullName %in% squads$wc]
      if (length(wc) && team$overall_rating[team$fullName == name] >= min(wc)) return(WHY_BETTER)
    }
  }
  if (dev$energy < TIRED_BELOW / 2) "I'm worn out." else "My season isn't going well."
}

# ---- Every week --------------------------------------------------------------

# Everyone's place in the team since last week, and moods fading back to content
weekly_moods <- function(state) {
  nation <- norm_code(state$roster$nation)
  team   <- current_athletes(own_athletes(state), state)
  before <- state$team_life$squads
  for (g in c("M", "W")) {
    now   <- state$roster$assignments[[g]]
    spots <- nation_spots(nation, g, nation_pool(state))
    best  <- filter(team, gender == g, !out) |> slice_max(overall_rating, n = spots, with_ties = FALSE) |> pull(fullName)
    for (name in intersect(unlist(now), team$fullName)) {
      dev  <- get_dev(state, name)
      was  <- if (!is.null(before)) names(keep(before[[g]], \(s) name %in% s))[1] else NA
      is   <- names(keep(now, \(s) name %in% s))[1]
      state$athlete_development[[name]]$mood_why <- fade_reasons(dev$mood_why)
      state <- change_mood(state, name, (MOOD_START - (dev$mood %||% MOOD_START)) * MOOD_FADE)
      if (is.na(was)) was <- is
      if (was == "wc" && is == "ibu") state <- change_mood(state, name, if (name %in% best) -1.5 * DROPPED else -DROPPED, WHY_DROPPED)
      if (was != "wc" && is == "wc" && was == "ibu") state <- change_mood(state, name, PROMOTED)
      if (is == "ibu" && spots > 0 && name %in% best) state <- change_mood(state, name, -2, WHY_BETTER)
      # A break is welcome when it's needed, not when they are fit and want to race. The
      # young know that practice comes first.
      if (is == "practice" && !is_junior(team$age[team$fullName == name])) state <- change_mood(state, name, if (dev$energy < TIRED_BELOW || !is.null(dev$setback)) 2 else -3, WHY_PRACTICE)
    }
  }
  state <- coach_moods(state, team$fullName)
  state$team_life$squads <- state$roster$assignments

  # A place in the World Cup team that was promised
  open <- list()
  for (p in state$team_life$promises) {
    if (p$kind != "chance") {
      if (p$until >= state$time$week) open <- c(open, list(p))
    } else if (p$name %in% unlist(map(state$roster$assignments, "wc"))) {
      state <- change_mood(state, p$name, 5)
    } else if (state$time$week > p$until) {
      state <- add_news(change_mood(state, p$name, -14, "You broke your promise."), p$name, "I'm still waiting for that chance.")
    } else {
      open <- c(open, list(p))
    }
  }
  state$team_life$promises <- open
  state
}

# ---- Display -----------------------------------------------------------------

mood_word <- function(mood) {
  if (mood >= 78) "Happy" else if (mood >= UNHAPPY) "Content" else if (mood >= 25) "Unhappy" else "Fed up"
}

mood_face <- function(mood) {
  bend <- round(3.2 * clamp((mood - 56) / 28, -1, 1), 1)
  tags$svg(
    class = paste0("mood mood--", switch(mood_word(mood), Happy = "good", Content = "fine", Unhappy = "low", "bad")),
    viewBox = "0 0 20 20", role = "img", `aria-label` = mood_word(mood),
    tags$circle(cx = 10, cy = 10, r = 8.4), tags$circle(class = "mood__eye", cx = 7.1, cy = 8, r = 1.1), tags$circle(class = "mood__eye", cx = 12.9, cy = 8, r = 1.1),
    tags$path(d = sprintf("M6.4 %.1f Q10 %.1f 13.6 %.1f", 12.8 - bend / 3, 12.8 + bend, 12.8 - bend / 3))
  )
}
