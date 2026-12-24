# Season goals. Different people want something from the player: the federation, the fans
# at a home race, coaches, a rival nation, and one athlete with an ambition of their own.
# Every goal is picked at a level the team would reach in about a quarter of all seasons
# without any help, going by season_outlook(). So it takes a good season to get them all.
#
# A goal is a list with
#   kind     "finishes": at least `target` finishes that fit series, round, race_type,
#                        gender, names, finish (this place or better), clean (no miss);
#                        `athletes`: count athletes instead. relay: "only" or "too"
#            "overall":  the best (or `nth` best) place in the overall of a series
#            "rival":    more World Cup points than nation `rival`
#   label, from (who wants it), flag or face (their picture), pay, topic

GOAL_AIM   <- 0.27          # chance to reach a goal without any help
GOAL_RANGE <- c(0.15, 0.42)
YOUNG_AGE  <- 22
AMBITIONS  <- tibble(aim = c(0.45, 0.27, 0.12), pay = 1:3)

# ---- Measuring ---------------------------------------------------------------

# The season so far in the shape of season_outlook(), as a single run
season_so_far <- function(state) {
  nation  <- norm_code(state$roster$nation)
  results <- state$history$results
  results  <- results[!startsWith(names(results) %||% character(), JUNIOR)]  # no goals there
  finishes <- imap(results, function(r, key) {
    part <- strsplit(key, "|", fixed = TRUE)[[1]]
    own  <- which(r$nation == nation)
    solo <- "fullName" %in% names(r)
    tibble(run = 1L, series = part[1], round = as.integer(part[2]), race_type = part[3], gender = part[4],
           fullName = if (solo) r$fullName[own] else rep(NA_character_, length(own)), rank = r$rank[own],
           misses = if (solo) as.numeric(r$total_misses[own]) else rep(NA_real_, length(own)))
  }) |> bind_rows()
  tables  <- expand_grid(series = c("World Cup", "IBU Cup"), gender = c("M", "W")) |>
    mutate(key = paste0(if_else(series == "World Cup", "world_cup_", "ibu_cup_"), tolower(gender)))
  overall <- pmap(tables, function(series, gender, key) {
    s <- state$standings[[key]]
    if (NROW(s) == 0) return(NULL)
    transmute(s[s$nation == nation & s$points > 0, ], run = 1L, series = !!series, gender = !!gender, fullName, rank)
  }) |> bind_rows()
  points <- bind_rows(state$standings[c("world_cup_m", "world_cup_w")])
  points <- if (nrow(points)) tapply(points$points, points$nation, sum) else numeric()
  list(finishes = finishes, overall = overall, nations = matrix(points, 1, dimnames = list(NULL, names(points))))
}

# How far a goal is in every run: a number of finishes, a place or a lead in points
goal_values <- function(goal, season, runs = 1, nation) {
  fits <- function(df, columns) {
    keep <- rep(TRUE, NROW(df))
    for (column in columns) {
      wanted <- goal[[if (column == "fullName") "names" else column]]
      if (!is.null(wanted)) keep <- keep & df[[column]] %in% wanted
    }
    keep
  }
  if (goal$kind == "rival") {
    points <- function(n) if (n %in% colnames(season$nations)) season$nations[, n] else rep(0, runs)
    return(unname(points(nation) - points(goal$rival)))
  }
  if (goal$kind == "overall") {
    df <- season$overall
    if (NROW(df) == 0) return(rep(Inf, runs))
    df <- df[fits(df, c("series", "gender", "fullName")), ]
    places <- split(df$rank, factor(df$run, seq_len(runs)))
    return(unname(map_dbl(places, \(p) coalesce(as.numeric(sort(p)[goal$nth %||% 1]), Inf))))
  }
  df <- season$finishes
  if (NROW(df) == 0) return(rep(0, runs))
  relay <- is.na(df$fullName)
  keep  <- fits(df, c("series", "round", "race_type", "gender", "fullName")) & df$rank <= goal$finish &
    switch(goal$relay %||% "no", only = relay, too = TRUE, !relay)
  if (isTRUE(goal$clean)) keep <- keep & df$misses %in% 0
  df <- df[keep, ]
  if (isTRUE(goal$athletes)) df <- distinct(df, run, fullName)
  tabulate(df$run, runs)
}

goal_reached <- function(goal, values) {
  switch(goal$kind, rival = values > 0, overall = values <= goal$target, values >= goal$target)
}

# ---- Choosing ----------------------------------------------------------------

counted <- function(n, one, many = paste0(one, "s")) if (n == 1) one else paste(n, many)
finish_word <- function(finish) if (finish == 1) "win" else if (finish == 3) "podium" else paste("top", finish)

# Give an idea for a goal the target that is reached about as often as `aim`. NULL if
# none comes close. `label`: function of the target.
fit_goal <- function(idea, targets, label, outlook, nation, aim = GOAL_AIM, range = GOAL_RANGE) {
  values  <- goal_values(idea, outlook, OUTLOOK_RUNS, nation)
  chances <- map_dbl(targets, \(t) mean(goal_reached(c(idea, target = t), values)))
  best    <- which.min(abs(chances - aim))
  if (chances[best] < range[1] || chances[best] > range[2]) return(NULL)
  c(idea, list(target = targets[best], label = label(targets[best]), chance = chances[best]))
}

PLACE_LADDER <- c(1, 2, 3, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100)
COUNT_LADDER <- c(1:12, 14, 16, 18, 20, 25, 30, 35, 40, 50, 60)

# A few goals of each part of the season, all of about the same difficulty
goal_ideas <- function(state, outlook, range = GOAL_RANGE) {
  nation   <- norm_code(state$roster$nation)
  calendar <- state$calendar$race_calendar
  athletes <- own_athletes(state)
  in_wc    <- "World Cup" %in% outlook$overall$series
  main     <- if (in_wc) "World Cup" else "IBU Cup"
  champs   <- champs_name(current_season(state))
  venue    <- function(id) sub("\u2013.*", "", venue_info(id)$name)
  genders  <- unique(outlook$finishes$gender[outlook$finishes$series == main & !is.na(outlook$finishes$fullName)])
  sex      <- c(M = "men's", W = "women's")
  goal     <- function(topic, from, idea, targets, label, ...) {
    g <- fit_goal(c(list(topic = topic, from = from, pay = GOAL_PAY), list(...), idea), targets, label, outlook, nation, range = range)
    if (is.null(g)) list() else list(g)
  }
  finishes <- function(finish, ...) list(kind = "finishes", finish = finish, ...)
  # "a win", "3 podiums", "2 top 10s"
  results  <- function(finish) \(n) counted(n, if (finish == 1) "A win" else if (finish == 3) "A podium" else paste("A top", finish),
                                            paste0(finish_word(finish), "s"))
  add <- function(f, after) \(n) paste(f(n), after)

  team <- c(
    goal("overall", "Federation", list(kind = "overall", series = main), PLACE_LADDER,
         \(n) if (n == 1) paste("Win the", main, "overall") else paste0("Top ", n, " in the ", main, " overall"), flag = nation),
    unlist(map(genders, \(g) goal(paste0("overall_", g), "Federation", list(kind = "overall", series = main, gender = g), PLACE_LADDER,
         \(n) if (n == 1) paste("Win the", sex[[g]], main, "overall") else paste0("Top ", n, " in the ", sex[[g]], " ", main, " overall"), flag = nation)), FALSE),
    goal("overall_two", "Federation", list(kind = "overall", series = main, nth = 2), PLACE_LADDER[-1],
         \(n) paste("Two athletes in the top", n, "of the", main, "overall"), flag = nation),
    unlist(map(c(1, 3, 10, 20), \(f) goal(paste0("total_", f), "Federation", finishes(f, series = main), COUNT_LADDER[-1],
         add(results(f), paste("in the", main)), flag = nation)), FALSE),
    if (!in_wc) unlist(map(c(30, 40, 50, 60, 70, 80), \(f) goal("best", "Federation", finishes(f, series = main), 1:5,
         add(results(f), paste("in the", main)), flag = nation)), FALSE)
  )

  home_champs <- identical(state$calendar$championships$country, nation)
  wants_champs <- if (home_champs) "Home fans" else "Federation"
  big <- if (!is.null(state$calendar$championships)) c(
    goal("medals", wants_champs, finishes(3, series = CHAMPS, relay = "too"), 1:15, \(n) paste(counted(n, "A medal", "medals"), "at the", champs), flag = nation),
    goal("gold", wants_champs, finishes(1, series = CHAMPS, relay = "too"), 1:6, \(n) paste(counted(n, "Gold", "gold medals"), "at the", champs), flag = nation),
    goal("relay_medal", "Relay team", finishes(3, series = CHAMPS, relay = "only"), 1:3, \(n) paste(counted(n, "A relay medal", "relay medals"), "at the", champs), flag = nation),
    unlist(map(c(5, 10, 15, 20, 30, 40, 50, 60, 70), \(f) goal("champs_place", wants_champs, finishes(f, series = CHAMPS), 1:3,
         add(results(f), paste("at the", champs)), flag = nation)), FALSE),
    unlist(map(c(3, 10, 20), \(f) goal("champs_athletes", wants_champs, finishes(f, series = CHAMPS, athletes = TRUE), 2:5,
         \(n) paste(n, "different athletes", if (f == 3) "on the podium" else paste("in the top", f), "at the", champs), flag = nation)), FALSE)
  )

  # Races at home, or else at one of the great venues of the sport
  events <- distinct(calendar[calendar$series != CHAMPS, c("series", "round", "venue_id", "country")])
  events <- semi_join(events, distinct(outlook$finishes, series, round), by = c("series", "round"))
  at     <- function(event, topic, from, flag) {
    place <- list(series = event$series, round = event$round)
    where <- paste("in", venue(event$venue_id))
    c(
      unlist(map(c(1, 3, 5, 10, 15, 20, 30), \(f) goal(topic, from, c(finishes(f), place), 1:3, add(results(f), where), flag = flag)), FALSE),
      unlist(map(c(1, 3, 5), \(f) goal(topic, from, c(finishes(f, relay = "only"), place), 1,
           \(n) paste(if (f == 5) "A top 5" else if (f == 3) "A podium" else "A win", "in a relay", where), flag = flag)), FALSE)
    )
  }
  rows    <- function(df) map(seq_len(nrow(df)), \(i) df[i, ])
  home    <- filter(events, country == nation)
  if (any(home$series == main)) home <- filter(home, series == main)
  at_home <- unlist(map(rows(home), \(e) at(e, "home", "Home fans", nation)), FALSE)
  classic <- filter(events, venue_id %in% c("OSL", "ANT", "RUH", "OBE", "HOC"), series == main, country != nation)
  classic <- unlist(map(rows(classic), \(e) at(e, "classic", paste(venue(e$venue_id), "classic"), e$country)), FALSE)

  young   <- athletes$fullName[coalesce(athletes$age, 99) <= YOUNG_AGE]
  rivals  <- if (in_wc) setdiff(colnames(outlook$nations), nation)
  types   <- c(SP = "sprints", PU = "pursuits", IN = "individuals", MS = "mass starts", M6 = "mass starts")
  special <- c(
    unlist(map(c(10, 20, 40), \(f) goal("clean", "Shooting coach", finishes(f, series = main, clean = TRUE), COUNT_LADDER,
         \(n) paste(counted(n, "A top", "top"), if (n == 1) f else paste0(f, "s"), "without a miss"), flag = nation)), FALSE),
    unlist(map(names(types), \(t) unlist(map(c(3, 10), \(f) goal("discipline", "Ski coach", finishes(f, series = main, race_type = t), 1:10,
         add(results(f), paste("in", main, types[[t]])), flag = nation)), FALSE)), FALSE),
    unlist(map(c(1, 3, 5), \(f) goal("relays", "Relay team", finishes(f, series = main, relay = "only"), 1:8,
         add(results(f), paste("in", main, "relays")), flag = nation)), FALSE),
    unlist(map(c(3, 10, 20), \(f) goal("many", "Federation", finishes(f, series = main, athletes = TRUE), 2:10,
         \(n) paste(n, "different athletes", if (f == 3) "on a" else "in a", main, if (f == 3) "podium" else paste("top", f)), flag = nation)), FALSE),
    if (length(young)) unlist(map(c(3, 10, 20, 30, 40), \(f) goal("young", "Junior coach", finishes(f, names = young), 1:6,
         add(results(f), paste("by an athlete under", YOUNG_AGE + 1)), flag = nation)), FALSE),
    unlist(map(rivals, \(r) goal("rival", "Rivalry", list(kind = "rival", rival = r), 0,
         \(n) paste("More World Cup points than", r), flag = r)), FALSE),
    if (in_wc) unlist(map(c(1, 3), \(f) goal("ibu", "IBU Cup team", finishes(f, series = "IBU Cup"), 2:15,
         add(results(f), "in the IBU Cup"), flag = nation)), FALSE)
  )
  list(team = team, champs = big, home = at_home, other = c(classic, special))
}

# Whatever good finish is within reach of the very smallest teams, by kind of race.
# Real fields are smaller than in the outlook at that end, hence the 0.8.
best_places <- function(state, outlook) {
  words <- c(SP = "sprint", PU = "pursuit", IN = "individual", MS = "mass start", M6 = "mass start")
  best  <- outlook$finishes |>
    filter(!is.na(fullName)) |>
    summarise(rank = min(rank), .by = c(series, race_type, run)) |>
    summarise(finish = 5 * ceiling(0.8 * quantile(rank, GOAL_AIM) / 5), .by = c(series, race_type))
  pmap(best, function(series, race_type, finish) {
    where <- if (series == CHAMPS) paste(words[[race_type]], "at the", champs_name(current_season(state))) else paste(series, words[[race_type]])
    list(topic = paste0("best_", series, race_type), from = "Federation", flag = norm_code(state$roster$nation), pay = GOAL_PAY, kind = "finishes",
         series = series, race_type = race_type, finish = finish, target = 1, label = paste("Top", finish, "in", if (grepl("^[Ii]", where)) "an" else "a", where), chance = GOAL_AIM)
  })
}

# One of these goals: first a topic, new ones before last season's, then a goal on it
pick_goal <- function(ideas, avoid = character()) {
  if (length(ideas) == 0) return(list())
  # Counting to fifty isn't much fun, so big numbers are for when there is nothing else
  small  <- map_lgl(ideas, \(g) g$kind != "finishes" || g$target <= 12)
  if (any(small)) ideas <- ideas[small]
  topics <- map_chr(ideas, "topic")
  open   <- setdiff(unique(topics), avoid)
  if (length(open) == 0) open <- unique(topics)
  pick_one(ideas[topics == pick_one(open)])
}

# Three athletes who each want something: one modest, one bold and one dreaming
make_ambitions <- function(state, outlook) {
  nation <- norm_code(state$roster$nation)
  champs <- champs_name(current_season(state))
  home   <- distinct(filter(state$calendar$race_calendar, country == nation, series != CHAMPS), series, round, venue)
  wishes <- function(name, aim, pay) {
    wish <- function(idea, targets, label) {
      idea <- c(list(topic = "ambition", from = name, face = name, pay = pay, names = name), idea)
      fit_goal(idea, targets, label, outlook, nation, aim, aim + c(-0.4, 0.4) * aim)
    }
    results <- function(f) if (f == 1) "Win" else if (f == 3) "Podium" else paste("Top", f)
    compact(c(
      unlist(map(c("World Cup", "IBU Cup"), \(s) c(
        map(c(1, 3, 10, 20), \(f) wish(list(kind = "finishes", finish = f, series = s), 1:6,
            \(n) if (n > 1) paste(n, paste0(finish_word(f), "s"), "in the", s) else paste(results(f), if (f > 1) "in", if (s == "IBU Cup") "an" else "a", s, "race"))),
        list(wish(list(kind = "overall", series = s), c(1, 3, 5, 10, 15, 20, 30, 40), \(n) if (n == 1) paste("Win the", s, "overall") else paste0("Top ", n, " in the ", s, " overall")))
      )), FALSE),
      list(wish(list(kind = "finishes", finish = 3, series = CHAMPS), 1:3, \(n) paste(counted(n, "Medal", "medals"), "at the", champs))),
      unlist(map(seq_len(nrow(home)), \(i) map(c(1, 3, 10), \(f) wish(list(kind = "finishes", finish = f, series = home$series[i], round = home$round[i]), 1,
          \(n) paste(results(f), "at home in", sub("\u2013.*", "", home$venue[i]))))), FALSE)
    ))
  }
  # The best of the team are asked first, but not always in the same order
  team   <- own_athletes(state) |> filter(fullName %in% outlook$finishes$fullName)
  team   <- team$fullName[order(rank(-team$overall_rating) + rnorm(nrow(team), 0, 3))]
  chosen <- list()
  for (i in seq_len(nrow(AMBITIONS))) {
    for (name in setdiff(team, map_chr(chosen, "from"))) {
      options <- wishes(name, AMBITIONS$aim[i], AMBITIONS$pay[i])
      if (length(options)) {
        chosen <- c(chosen, pick_one(options))
        break
      }
    }
  }
  chosen
}

make_goals <- function(state) {
  outlook <- season_outlook(state)
  ideas   <- goal_ideas(state, outlook)
  # Hardly anything fits the smallest teams, so theirs may be easier or harder
  if (length(unlist(ideas, FALSE)) < 3) ideas <- goal_ideas(state, outlook, range = c(0.02, 0.95))
  last    <- state$last_topics
  goals   <- c(pick_goal(ideas$team, last), pick_goal(ideas$champs, last))
  # The home race always counts for something. Without one, somebody else has a wish
  goals   <- c(goals, pick_goal(if (length(ideas$home)) ideas$home else ideas$other, last))
  # Small teams may have too few ideas of the right difficulty in one part
  if (length(goals) < 3) ideas <- c(ideas, list(best_places(state, outlook)))
  while (length(goals) < 3) {
    rest <- discard(unlist(ideas, FALSE), \(g) g$topic %in% map_chr(goals, "topic"))
    if (length(rest) == 0) break
    goals <- c(goals, pick_goal(rest, last))
  }
  # Now and then a fourth goal comes on top
  if (length(ideas$home) && length(ideas$other)) goals <- c(goals, pick_goal(ideas$other, c(last, map_chr(goals, "topic"))))
  state$goals     <- unname(goals)
  state$ambitions <- unname(make_ambitions(state, outlook))
  state$backed    <- 1L
  if (is.null(state$offseason)) state <- back_athlete(state)
  state
}

# The chosen ambition becomes a goal once the season starts
back_athlete <- function(state) {
  if (length(state$ambitions)) {
    chosen <- state$backed %||% 1L
    state$goals <- c(state$goals, state$ambitions[chosen])
    state <- change_mood(state, map_chr(state$ambitions, "from"), -4)
    state <- change_mood(state, state$ambitions[[chosen]]$from, 14)
  }
  state$ambitions <- NULL
  state$backed    <- NULL
  state
}

ensure_goals <- function(state) {
  if (!nzchar(norm_code(state$roster$nation))) return(state)
  if (!is.null(state$offseason$team)) return(state)  # the team isn't complete yet
  # Goals from before they came from different people: new ones if nothing is raced yet
  old <- length(state$goals) > 0 && !any(map_lgl(state$goals, \(g) "from" %in% names(g)))
  if (is.null(state$goals) || (old && NROW(state$history$races) == 0)) return(make_goals(state))
  if (old) state$goals <- map(state$goals, old_goal, state = state)
  state
}

old_goal <- function(goal, state) {
  champs <- champs_name(current_season(state))
  n      <- goal$target
  common <- list(topic = goal$kind, from = "Federation", flag = norm_code(state$roster$nation), pay = GOAL_PAY)
  c(common, switch(goal$kind,
    overall  = c(goal, label = if (n == 1) paste("Win the", goal$series, "overall") else paste0("Top ", n, " in the ", goal$series, " overall")),
    finishes = c(goal, label = paste(n, goal$series, if (goal$finish == 3) "podiums" else if (goal$finish == 10) "top 10s" else "points finishes")),
    medals   = list(kind = "finishes", series = CHAMPS, finish = 3, relay = "too", target = n, label = paste(counted(n, "A medal", "medals"), "at the", champs)),
    list(kind = "finishes", series = CHAMPS, finish = n, target = 1, label = paste("A top", n, "at the", champs))
  ))
}

# ---- Following ---------------------------------------------------------------

# Has the event a goal is about been held?
goal_over <- function(goal, state) {
  round <- goal$round %||% if (identical(goal$series, CHAMPS)) CHAMPS_ROUND
  if (is.null(round)) return(FALSE)
  races <- filter(state$calendar$race_calendar, series == goal$series, round == !!round)
  nrow(races) > 0 && state$time$week >= max(races$week) && is.na(next_race_no(state, goal$series, round))
}

# The goal with where it stands: now (text), done, missed
goal_status <- function(goal, state, season = season_so_far(state)) {
  value <- goal_values(goal, season, 1, norm_code(state$roster$nation))
  done  <- goal_reached(goal, value)
  now   <- switch(goal$kind,
    rival   = if (value == 0) "\u2013" else paste0(if (value > 0) "+" else "\u2212", abs(value)),
    overall = if (is.finite(value)) ordinal(value) else "\u2013",
    if (goal$target == 1) "" else paste(min(value, goal$target), "/", goal$target)
  )
  c(goal, list(now = now, done = done, missed = !done && goal_over(goal, state)))
}

goals_status <- function(state) {
  season <- season_so_far(state)
  map(state$goals, goal_status, state = state, season = season)
}

# Goals decided at this event
event_goals <- function(state, series, round = NULL) {
  keep(goals_status(state), \(g) identical(g$series, series) && (series == CHAMPS || identical(as.integer(g$round), as.integer(round))))
}
