# An unhappy athlete of the player gets a small goal every week. Reaching it brings their
# good mood back, whatever it was that made them unhappy.
#   state$team_life$comebacks  by athlete: kind, label, series, target, race_type, done
# Kinds: "place" (at least this place in a race), "shots" (at most this many misses in one),
# "start" (any race) and "rest" (this much energy by the next week).

COMEBACK_MOOD <- 65  # at least this happy again
COMEBACK_GAIN <- 15

# The place an athlete can expect in a race of this series: from their rating, and from
# this season's races as soon as there are some
expected_place <- function(st, a, series) {
  field <- if (series == JUNIOR) filter(athlete_pool(st), is_junior(age), gender == a$gender) |> slice_max(overall_rating, n = 60, with_ties = FALSE)
           else filter(outlook_field(athlete_pool(st), nation_pool(st), series), gender == a$gender)
  place <- sum(field$overall_rating > a$overall_rating) + 1
  raced <- filter(st$history$races %||% tibble(series = character()), series == !!series)
  ranks <- unlist(map(raced[["key"]], \(key) { r <- st$history$results[[key]]; r$rank[r[["fullName"]] %in% a$fullName] }))
  if (length(ranks)) place <- mean(c(place, median(tail(ranks, 5))))
  place
}

# A goal for this week, or NULL if there is nothing to ask of them. `a`: a row of
# current_athletes()
make_comeback <- function(st, a) {
  squads <- st$roster$assignments[[a$gender]]
  squad  <- detect(names(squads), \(s) a$fullName %in% squads[[s]])
  races  <- filter(st$calendar$race_calendar, week == st$time$week, gender == a$gender, !race_type %in% TEAM_RACES)
  goal   <- \(kind, label, ...) list(kind = kind, label = label, ..., done = FALSE)
  if (identical(squad, "practice") && a$energy >= TIRED_BELOW / 2 && any(races$series != JUNIOR)) return(goal("start", "Race this week"))

  series <- names(SERIES_SQUADS)[SERIES_SQUADS == squad]
  if (identical(squad, "wc") && any(races$series == CHAMPS)) series <- CHAMPS
  mine   <- races[races$series %in% series, ]
  if (nrow(mine) == 0) {
    # Rest gives about twice this much
    target <- 5 * ceiling((a$energy + 12) / 5)
    return(if (target <= 90) goal("rest", paste("Rest up to", target, "energy"), target = target))
  }
  # Shooting goals for races everyone starts in
  open <- intersect(unique(mine$race_type), c("SP", "IN", "SI"))
  if (length(open) && runif(1) < 0.4) {
    type   <- open[1]
    known  <- athlete_pool(st)[athlete_pool(st)$fullName == a$fullName, ]
    stages <- getRaceDetails(type)$shoots
    target <- qbinom(0.5, 5 * length(stages), 1 - mean(unlist(known[stages])))
    label  <- paste(if (target == 0) "No miss" else paste("At most", target, if (target == 1) "miss" else "misses"), "in the", tolower(race_label(type)))
    return(goal("shots", label, series = mine$series[1], race_type = type, target = target))
  }
  target <- PLACE_LADDER[PLACE_LADDER >= max(3, 1.25 * expected_place(st, a, mine$series[1]))][1]
  if (is.na(target)) target <- max(PLACE_LADDER)
  goal("place", paste("Top", target, if (mine$series[1] == CHAMPS) "in a race this week" else paste("in", if (mine$series[1] == "IBU Cup") "an" else "a", mine$series[1], "race this week")),
       series = mine$series[1], target = target)
}

# At the start of a week: a new goal for everyone who is unhappy and fit
set_comebacks <- function(st) {
  st$team_life$comebacks <- NULL
  team <- current_athletes(own_athletes(st), st) |> filter(fullName %in% squad_names(st), mood < UNHAPPY, !out)
  for (i in seq_len(nrow(team))) st$team_life$comebacks[[team$fullName[i]]] <- make_comeback(st, team[i, ])
  st
}

cheer_up <- function(st, name) {
  mood <- get_mood(st, name)
  st   <- change_mood(st, name, max(COMEBACK_GAIN, COMEBACK_MOOD - mood))
  st$athlete_development[[name]]$mood_why <- NULL
  st$team_life$comebacks[[name]]$done <- TRUE
  st
}

# After a race
race_comebacks <- function(st, results, info, starters) {
  for (name in intersect(names(discard(st$team_life$comebacks, "done")), starters)) {
    goal <- st$team_life$comebacks[[name]]
    mine <- if ("fullName" %in% names(results)) results[results$fullName == name, ]
    solo <- NROW(mine) == 1
    # A good place counts at a higher level too
    done <- switch(goal$kind,
      start = TRUE,
      place = solo && info$series %in% c(goal$series, "World Cup", CHAMPS) && mine$rank <= goal$target,
      shots = solo && info$series == goal$series && info$race_type == goal$race_type && !is.na(mine$rank) && mine$gap != "LAP" && mine$total_misses <= goal$target,
      FALSE)
    if (done) st <- cheer_up(st, name)
  }
  st
}

# When the week is over: those who had to rest
rest_comebacks <- function(st) {
  for (name in names(keep(st$team_life$comebacks, \(g) !g$done && g$kind == "rest"))) {
    if (get_dev(st, name)$energy >= st$team_life$comebacks[[name]]$target) st <- cheer_up(st, name)
  }
  st
}

# For the screen, in the shape of goal_status()
comeback_status <- function(st) {
  if (length(st$team_life$comebacks) == 0) return(list())
  over <- is.null(find_next_pending_race(st))
  imap(st$team_life$comebacks, \(g, name) list(from = name, face = name, label = g$label, now = "", done = g$done, missed = !g$done && g$kind != "rest" && over)) |> unname()
}
