# What the player's athletes want from their season. Everyone has three objectives: a
# likely one, a good one, and a challenge that would be a very special season. They come
# from season_outlook() like the team's goals, and from the athlete's own past seasons.
#   state$objectives  by athlete: three goals as in R/goals.R, plus
#                     level  "steady", "good" or "challenge";  given: reached and rewarded
# Every one reached cheers the athlete up. A challenge also earns the team money.

OBJECTIVES <- tibble(
  level = c("steady", "good", "challenge"),
  aim   = c(0.7, 0.42, 0.11), low = c(0.55, 0.28, 0.05), high = c(0.88, 0.55, 0.18),
  mood  = c(6, 12, 28),
  pay   = c(0, 0, 1)
)
SHOT_LADDER <- c(seq(60, 96, by = 2))
OBJECTIVE_RULES <- 2L  # objectives made by older rules are made anew before the first race

# The best place someone may ask for: a third of their best so far (43rd: a top 20, not a
# top 10). `what`: "best" for a race, "place" for the overall. 1 without a past to go by.
PAST_COLUMNS <- c("World Cup" = "wc", "IBU Cup" = "ibu")
within_reach <- function(past, series, what = "best") {
  column <- paste0(PAST_COLUMNS[if (series == CHAMPS) "World Cup" else series], "_", what)
  if (NROW(past) == 0 || !column %in% names(past)) return(1)
  best <- suppressWarnings(min(as.numeric(past[[column]]), na.rm = TRUE))
  if (is.finite(best)) best / 3 else 1
}

result_name <- function(f) if (f == 1) "win" else if (f == 3) "podium" else paste("top", f)
in_series   <- function(series, champs) if (series == CHAMPS) paste("at the", champs) else paste("in the", series)

# Everything that could be asked of one athlete. `mine`: their part of the outlook;
# `past`: their real and played seasons, latest first (career_history()).
objective_ideas <- function(name, mine, past, champs) {
  series <- intersect(c("World Cup", "IBU Cup", CHAMPS), unique(mine$finishes$series))
  before <- function(series, column) {
    column <- paste0(PAST_COLUMNS[[series]], "_", column)
    if (NROW(past) == 0) numeric() else as.numeric(past[[column]])
  }
  idea <- function(goal, targets, label, own = \(n) FALSE) list(goal = goal, targets = targets, label = label, own = own)
  unlist(map(series, function(s) {
    where <- in_series(s, champs)
    reach <- within_reach(past, s)
    if (s == CHAMPS) {
      return(map(keep(c(1, 3, 10, 20, 40), \(f) f >= reach), \(f) idea(list(topic = "champs", kind = "finishes", series = s, finish = f), 1:2, \(n) {
        what <- if (f == 1) "gold medal" else if (f == 3) "medal" else paste("top", f)
        paste(if (n == 1) paste("A", what) else paste0(n, " ", what, "s"), where)
      })))
    }
    counts <- map(keep(c(1, 3, 10, 20, 40, 60), \(f) f >= reach), function(f) {
      column <- c("1" = "wins", "3" = "podiums", "10" = "top10")[as.character(f)]
      ever   <- if (!is.na(column)) sum(before(s, column), na.rm = TRUE) else NA
      last   <- if (!is.na(column) && length(before(s, column))) before(s, column)[1] else NA
      idea(
        list(topic = "results", kind = "finishes", series = s, finish = f), c(1:10, 12, 15), \(n) {
          if (n == 1 && !is.na(ever) && ever == 0) return(paste("First", s, result_name(f)))
          if (!is.na(last) && last > 0 && n == last + 1) return(paste0(n, " ", s, " ", result_name(f), "s, one more than last season"))
          paste(if (n == 1) paste("A", result_name(f)) else paste0(n, " ", result_name(f), "s"), where)
        },
        \(n) !is.na(ever) && ((n == 1 && ever == 0) || (!is.na(last) && last > 0 && n == last + 1))
      )
    })
    best <- suppressWarnings(min(before(s, "place"), na.rm = TRUE))
    place <- idea(
      list(topic = "overall", kind = "overall", series = s), keep(setdiff(PLACE_LADDER, 2), \(n) n >= within_reach(past, s, "place")), \(n) {
        if (n == 1) return(paste("Win the", s, "overall"))
        paste0("Top ", n, " in the ", s, " overall", if (is.finite(best) && n < best) ", the best season yet")
      },
      \(n) is.finite(best) && n < best && n > best / 2
    )
    shots <- idea(list(topic = "shooting", kind = "shooting", series = s), SHOT_LADDER, \(n) paste0("Hit ", n, "% of the targets ", where))
    clean <- map(keep(c(10, 20, Inf), \(f) f >= reach), \(f) idea(list(topic = "shooting", kind = "finishes", series = s, finish = f, clean = TRUE), 1:5,
                                              \(n) {
      what <- if (is.finite(f)) result_name(f) else "race"
      paste(if (n == 1) paste("A", what) else paste0(n, " ", what, "s"), "without a miss", where)
    }))
    c(counts, list(place, shots), clean)
  }), FALSE)
}

# Three objectives for one athlete, each on another topic if possible
athlete_objectives <- function(name, outlook, past, champs, nation) {
  mine  <- list(finishes = outlook$finishes[[name]], overall = outlook$overall[[name]] %||% tibble(run = integer(), series = character(), gender = character(), fullName = character(), rank = numeric()))
  ideas <- objective_ideas(name, mine, past, champs)
  chances <- map(ideas, function(idea) {
    values <- goal_values(idea$goal, mine, OUTLOOK_RUNS, nation)
    map_dbl(idea$targets, \(t) mean(goal_reached(c(idea$goal, target = t), values)))
  })
  fits <- tibble(
    entry = rep(ideas, lengths(chances)), target = unlist(map(ideas, "targets")), chance = unlist(chances),
    topic = map_chr(entry, \(i) i$goal$topic), own = map2_lgl(entry, target, \(i, t) i$own(t))
  )
  # The hardest first, so that it gets the best choice
  chosen <- list()
  for (i in rev(seq_len(nrow(OBJECTIVES)))) {
    level <- OBJECTIVES[i, ]
    open  <- filter(fits, chance >= level$low, chance <= level$high, !topic %in% map_chr(chosen, "topic"))
    # Nothing that hard or easy: whatever comes closest
    if (nrow(open) == 0) open <- filter(fits, chance > 0.02, chance < 0.92, !topic %in% map_chr(chosen, "topic"), abs(chance - level$aim) < 0.3)
    if (nrow(open) == 0) next
    pick  <- slice_sample(open, n = 1, weight_by = exp(-6 * abs(open$chance - level$aim)) * if_else(open$own, 5, 1) *
                            if_else(level$level == "challenge" & open$topic == "shooting", 0.15, 1) / as.numeric(table(open$topic)[open$topic]))
    chosen <- c(list(new_objective(name, level$level, c(pick$entry[[1]]$goal, list(target = pick$target, label = pick$entry[[1]]$label(pick$target), chance = pick$chance)))), chosen)
  }
  chosen
}
new_objective <- function(name, level, goal) {
  c(goal, list(level = level, from = name, face = name, names = name, pay = OBJECTIVES$pay[OBJECTIVES$level == level], given = FALSE))
}

# For those who won't race the World Cup or IBU Cup if things go as planned: the juniors
# want something from their own cup, the others want to race at all
reserve_objectives <- function(state, a, past = career_history(state, a$fullName)) {
  junior <- a$fullName %in% state$roster$assignments[[a$gender]]$junior
  series <- if (junior) JUNIOR else "IBU Cup"
  place  <- expected_place(state, a, series)
  reach  <- if (junior) 1 else within_reach(past, series)
  step   <- function(share) { up <- setdiff(PLACE_LADDER, 2)[setdiff(PLACE_LADDER, 2) >= max(share * place, reach)]; if (length(up)) up[1] else 80 }
  goal   <- function(level, finish, n = 1) new_objective(a$fullName, level, list(
    topic = "results", kind = "finishes", series = series, finish = finish, target = n,
    label = if (is.infinite(finish)) paste(n, series, "races") else paste(if (n == 1) paste("A", result_name(finish)) else paste0(n, " ", result_name(finish), "s"), "in the", series)))
  list(if (junior) goal("steady", step(1.3)) else goal("steady", Inf, 3), goal("good", step(if (junior) 0.9 else 0.7)), goal("challenge", step(if (junior) 0.35 else 0.2), if (junior) 1 else 2))
}

make_objectives <- function(state, outlook) {
  nation <- norm_code(state$roster$nation)
  champs <- champs_name(current_season(state))
  split_by <- function(df) { df <- df[!is.na(df$fullName), ]; split(df, df$fullName) }
  by_name  <- list(finishes = split_by(outlook$finishes), overall = split_by(outlook$overall))
  team     <- own_athletes(state)
  state$objectives <- map(set_names(team$fullName), function(name) {
    a <- team[team$fullName == name, ]
    past <- career_history(state, name)
    if (is.null(by_name$finishes[[name]])) return(reserve_objectives(state, a, past))
    goals <- athlete_objectives(name, by_name, past, champs, nation)
    spare <- discard(reserve_objectives(state, a, past), \(g) g$level %in% map_chr(goals, "level"))
    c(goals, spare)[order(match(map_chr(c(goals, spare), "level"), OBJECTIVES$level))]
  })
  state$objective_rules <- OBJECTIVE_RULES
  state
}

# ---- Following ---------------------------------------------------------------

# An athlete's objectives with where they stand (now, done, missed)
objectives_status <- function(state, name, season = season_so_far(state, juniors = TRUE)) {
  own <- list(finishes = season$finishes[season$finishes[["fullName"]] %in% name, ], overall = season$overall[season$overall[["fullName"]] %in% name, ])
  map(state$objectives[[name]], function(goal) {
    if (isTRUE(goal$given)) return(c(goal, list(now = "", done = TRUE, missed = FALSE)))
    goal_status(goal, state, own)
  })
}

# Reward what was reached. Places and hit rates can still change, so they wait for the end.
settle_objectives <- function(state, who = names(state$objectives), final = FALSE) {
  who <- intersect(who, names(state$objectives))
  if (length(who) == 0) return(state)
  season <- season_so_far(state, juniors = TRUE)
  for (name in who) {
    status <- objectives_status(state, name, season)
    for (i in seq_along(status)) {
      goal <- state$objectives[[name]][[i]]
      if (goal$given || !status[[i]]$done || !(final || goal$kind == "finishes")) next
      state$objectives[[name]][[i]]$given <- TRUE
      state <- change_mood(state, name, OBJECTIVES$mood[OBJECTIVES$level == goal$level])
    }
  }
  state
}

given_objectives <- function(state) keep(unlist(unname(state$objectives), FALSE), \(g) isTRUE(g$given))
challenge_pay    <- function(state) sum(map_dbl(given_objectives(state), "pay"))
