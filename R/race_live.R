# What the live race screen shows at a moment in time: who is where on the course,
# the coaching calls, how fast the clock runs, the standings that matter and the
# live feed. `events` are the race's events with an `id` (athlete, or nation in
# relays) and a `race_time` (the time that decides the ranking).

RANGE_AT <- 0.9  # where on the lap the range starts (0-1)

# ---- Checkpoints -------------------------------------------------------------

# "L2 Shoot 1 (prone)" -> "Leg 2 · Prone shooting"
checkpoint_name <- function(events, k) {
  at    <- match(k, events$checkpoint_index)
  label <- sub("^L\\d+ ", "", events$checkpoint_label[at])
  type  <- events$checkpoint_type[at]
  shoot <- if_else(grepl("prone", label), "prone shooting", "standing shooting")
  stage <- sub(".*Shoot (\\d).*", "\\1", label)
  if (any(grepl("Shoot 3", events$checkpoint_label))) shoot <- paste0(shoot, " (", stage, ")")
  name <- case_when(
    events$is_finish[at] ~ "Finish",
    type == "SHOOT"      ~ paste("After", shoot),
    type == "SPLIT"      ~ paste("Lap", events$lap[at], "\u00b7", label),
    TRUE                 ~ paste("Into the range, lap", events$lap[at])
  )
  if (!"leg" %in% names(events)) return(name)
  leg <- events$leg[at]
  if_else(name == "Finish" & leg < max(events$leg), paste("Leg", leg, "\u00b7 Handover"), paste("Leg", leg, "\u00b7", name))
}

# Place and gap of each athlete at the last checkpoint they passed by time `t`.
latest_places <- function(events, names, t) {
  done <- events[events$t_end <= t & !events$lapped, ]
  mine <- done[done$fullName %in% names, ]
  mine <- mine[!duplicated(mine$fullName, fromLast = TRUE), ]
  at   <- lapply(seq_len(nrow(mine)), \(i) done$race_time[done$checkpoint_index == mine$checkpoint_index[i]])
  tibble(
    fullName = mine$fullName,
    place    = map_int(seq_along(at), \(i) sum(at[[i]] < mine$race_time[i]) + 1L),
    gap      = map_dbl(seq_along(at), \(i) mine$race_time[i] - min(at[[i]]))
  )
}

# The order out on the course at time `t` when the first across the line wins: place
# and gap (in time) to the leader for everyone who has started, by `id`.
live_places <- function(events, t) {
  now  <- events[events$t_start < t & events$start_offset < t - 20, ]  # the first metres say nothing
  now  <- now[order(now$checkpoint_index), ]
  now  <- now[!duplicated(now$id, fromLast = TRUE), ]
  # Out of the race: lapped, and not going on
  now  <- now[!(now$t_end <= t & (now$lapped | now$id %in% lapped_by(events, t))), ]
  if (nrow(now) == 0) return(tibble(id = character(), fullName = character(), place = integer(), gap = numeric()))
  # How far they are, counted in checkpoints
  dist <- now$checkpoint_index - 1 + pmin(1, (t - now$t_start) / now$segment_seconds)
  now  <- now[order(-dist, now$t_end), ]
  dist <- sort(dist, decreasing = TRUE)

  lead   <- events[events$id == now$id[1], ]
  passed <- approx(c(0, lead$checkpoint_index), c(lead$t_start[1], lead$t_end), dist)$y  # when the leader was there
  tibble(id = now$id, fullName = now$fullName, place = seq_along(dist), gap = pmax(0, pmin(t, now$t_end) - passed))
}

# The checkpoint whose standings matter most to the player, and whose athlete it is
# about. Where the first across the line wins: the furthest point any of their
# athletes has reached. In interval starts: the latest shooting, point on the last
# lap or finish. A shooting counts from when a few rivals have left the range.
focus_checkpoint <- function(events, nation, first_wins, t) {
  mine  <- events[events$nation == nation & events$t_start <= t & !events$id %in% lapped_by(events, t), ]
  events <- events[!events$lapped, ]
  left  <- table(events$checkpoint_index[events$t_end <= t])
  busy  <- as.integer(names(left)[left >= 3])
  since <- if_else(mine$checkpoint_type == "SHOOT" & mine$checkpoint_index %in% busy, mine$t_start, mine$t_end)
  known <- since <= t & !mine$lapped
  if (first_wins) {
    known <- known & mine$checkpoint_index == max(mine$checkpoint_index[known], 0)
  } else {
    key   <- mine$checkpoint_type == "SHOOT" | mine$is_finish | (mine$checkpoint_type == "SPLIT" & mine$lap == max(events$lap))
    if (any(known & key)) known <- known & key
  }
  if (any(known)) {
    row <- mine[known, ][which.max(since[known]), ]
    return(list(k = row$checkpoint_index, name = row$fullName))
  }
  passed <- events$checkpoint_index[events$t_end <= t]
  list(k = if (length(passed)) max(passed) else 1L, name = "")
}

# ---- Coaching calls ----------------------------------------------------------

# The player decides how each athlete skis every lap and shoots every stage, what to do
# with the second half of the last lap, and what happens when an athlete struggles to stay
# with someone or is passed. `at` is when the call is due, `note` something to show with the
# athlete, `target` who it is about (athlete, or nation in relays).
CALL_LEAD <- 25  # seconds before the range that its call is made
CALL_WAIT <- 3   # seconds after the range before the next one, to look at the targets

# Athletes this close together (seconds) are handled in one stop
CALL_GROUP <- c(shoot = 20, pace = 15, moment = 5, strain = 3, chase = 3, caught = 3)

# `moves`: the orders so far, see order_athlete()
coach_calls <- function(events, nation, moves = NULL) {
  mine   <- events[events$nation == nation, ]
  shoots <- mine[mine$checkpoint_type == "SHOOT", ]
  starts <- mine[mine$checkpoint_type != "SHOOT" & mine$part == 1, ]
  bind_rows(
    tibble(name = shoots$fullName, kind = "shoot", at = shoots$t_start - CALL_LEAD,
           title = paste(if_else(grepl("prone", shoots$checkpoint_label), "Prone", "Standing"), "shooting"),
           note = "", target = "", lap = shoots$lap, start = shoots$start_offset),
    tibble(name = starts$fullName, kind = "pace", at = starts$t_start + if_else(starts$lap > 1, CALL_WAIT, 0),
           title = if_else(starts$lap == max(events$lap), "The last lap", paste("Lap", starts$lap, "of", starts$laps)),
           note = "", target = "", lap = starts$lap, start = starts$start_offset),
    half_lap_calls(events, nation),
    strain_calls(mine, moves),
    caught_calls(events, nation, moves)
  ) |> mutate(key = paste(name, kind, lap, round(start), sep = "|")) |> select(-start)
}

# Halfway round the last lap of every athlete; in a close fight for a medal it says so
MEDALS <- c("gold", "silver", "bronze")
half_lap_calls <- function(events, nation) {
  half <- events[!events$lapped & events$checkpoint_type == "SPLIT" & events$part == LAP_PARTS / 2 & events$lap == events$laps, ]
  own  <- half[half$nation == nation, ]
  if (nrow(own) == 0) return(NULL)
  note <- map_chr(seq_len(nrow(own)), function(i) {
    if ("leg" %in% names(own) && own$leg[i] < max(events$leg)) return("")
    half  <- half[half$checkpoint_index == own$checkpoint_index[i], ]
    times <- sort(half$race_time[half$t_end <= own$t_end[i]])
    place <- match(own$race_time[i], times)
    secs  <- function(gap) { n <- max(1, round(gap)); paste(n, if (n == 1) "second" else "seconds") }
    if (place %in% 2:4) {
      ahead <- times[place] - times[place - 1]
      if (ahead <= 10) return(paste(secs(ahead), "to", MEDALS[place - 1]))
    }
    behind <- if (place < length(times)) times[place + 1] - times[place] else Inf
    # The next one may still be on the way, but not have shown up yet
    chasers <- half$race_time[half$t_end > own$t_end[i]] - own$race_time[i]
    behind  <- min(behind, chasers[chasers > 0])
    if (place <= 3 && behind <= 6) paste(tools::toTitleCase(MEDALS[place]), "by", secs(behind)) else ""
  })
  tibble(name = own$fullName, kind = "moment", at = own$t_end, title = if_else(nzchar(note), "Fight for the medals", "Half a lap to go"),
         note = note, target = "", lap = own$lap, start = own$start_offset)
}

# Told to stay with or to catch someone who is too fast for them: after the first split
strain_calls <- function(mine, moves) {
  if (NROW(moves) == 0) return(NULL)
  moves <- moves[!is.na(moves$strain), ]
  row   <- match(paste(moves$name, moves$strain), paste(mine$fullName, mine$checkpoint_index))
  moves <- moves[!is.na(row), ]
  row   <- row[!is.na(row)]
  tibble(name = moves$name, kind = if_else(moves$tactic == "Catch", "chase", "strain"), at = mine$t_end[row],
         title = if_else(moves$tactic == "Catch", "The gap isn't closing", "Struggling to keep up"), note = "",
         target = moves$target, lap = mine$lap[row], start = mine$start_offset[row])
}

# Someone faster came past in the first half of a lap (not the last one, which has a call there)
caught_calls <- function(events, nation, moves) {
  half <- events[events$nation == nation & events$checkpoint_type == "SPLIT" & events$part == LAP_PARTS / 2 & events$lap > 1 & events$lap < events$laps, ]
  # Those who follow someone have their own plans
  busy <- if (NROW(moves)) with(moves[moves$tactic %in% names(FOLLOW), ], paste(name, k)) else character()
  half <- half[!paste(half$fullName, half$checkpoint_index + LAP_PARTS / 2) %in% busy, ]
  by   <- map_chr(seq_len(nrow(half)), function(i) {
    then <- events[events$checkpoint_index == half$checkpoint_index[i] - LAP_PARTS / 2, ]
    now  <- events[events$checkpoint_index == half$checkpoint_index[i] & events$nation != nation, ]
    was  <- then$t_end[match(now$id, then$id)] - then$t_end[match(half$id[i], then$id)]
    is   <- now$t_end - half$t_end[i]
    past <- which(was > 2 & abs(is) <= 2)
    if (length(past)) now$id[past[which.max(was[past])]] else ""
  })
  half <- half[nzchar(by), ]
  tibble(name = half$fullName, kind = "caught", at = half$t_end, title = "Caught from behind", note = "",
         target = by[nzchar(by)], lap = half$lap, start = half$start_offset)
}

# The next stop among the calls still open: list(at, calls), or NULL.
next_stop <- function(calls) {
  if (nrow(calls) == 0) return(NULL)
  first <- calls[which.min(calls$at), ]
  group <- calls[calls$kind == first$kind & calls$lap == first$lap & calls$at <= first$at + CALL_GROUP[[first$kind]], ]
  # A shooting call has to come before the range, a pace call once they have left it
  list(at = if (first$kind == "shoot") first$at else max(group$at) + 0.01, calls = arrange(group, at))
}

# ---- Clock -------------------------------------------------------------------

AUTO_SPEED <- c(shooting = 1, leaders = 2, approach = 4, finish = 4, last_lap = 10, line = 2, trickle = 20, course = 14, away = 40, over = 60)

# When the athletes at the front shoot, as from-to rows: the first five into the
# range, while the player's are still to come. In interval starts nobody is at the
# front, so the clock only slows down for the player's athletes.
leaders_shooting <- function(shoots, nation, first_wins) {
  if (!first_wins) return(NULL)
  own    <- shoots[shoots$nation == nation, ]
  rivals <- shoots[shoots$nation != nation, ]
  first  <- map_dbl(rivals$checkpoint_index, \(k) min(own$t_start[own$checkpoint_index == k], Inf))
  nth    <- ave(rivals$t_start, rivals$checkpoint_index, FUN = rank)
  rivals <- rivals[nth <= 5 & rivals$t_start < first, ]
  tibble(what = "leaders", from = rivals$t_start, to = rivals$shoot_end)
}

# How fast the clock runs by itself at `t`, and until when: list(speed, until). With the
# finish line on screen (`watch_finish`: finish_runs()) it slows down for those who matter there.
auto_speed <- function(events, shoots, nation, leaders, t, watch_finish = NULL) {
  mine  <- events[events$nation == nation, ]
  range <- shoots[shoots$nation == nation, ]
  first <- range$t_start + map_dbl(range$shot_times, 1)  # the first shot
  end   <- mine[mine$is_finish | mine$lapped, ]
  final <- mine[mine$checkpoint_type != "SHOOT" & mine$lap == max(mine$lap, 0), ]
  spans <- bind_rows(
    tibble(what = "shooting", from = first - 4, to = range$shoot_end + 2),
    tibble(what = "approach", from = range$t_start - 10, to = first - 4),
    tibble(what = "finish",   from = end$t_end - 12, to = end$t_end + 4),
    tibble(what = "last_lap", from = final$t_start, to = final$t_end),
    tibble(what = "course",   from = mine$t_start, to = mine$t_end),
    leaders,
    if (!is.null(watch_finish)) tibble(what = if_else(watch_finish$key, "line", "trickle"), from = watch_finish$fin - 14, to = watch_finish$fin + 3)
  )
  if (is.null(watch_finish) && (nrow(mine) == 0 || t >= max(mine$t_end) + 4)) return(list(speed = AUTO_SPEED[["over"]], until = Inf))
  now  <- spans$what[spans$from <= t & spans$to > t]
  what <- intersect(names(AUTO_SPEED), now)[1]
  ends <- c(spans$from, spans$to)
  list(speed = AUTO_SPEED[[if (!is.na(what)) what else if (t >= max(mine$t_end, 0) + 4) "over" else "away"]], until = min(ends[ends > t], Inf))
}

# ---- Course ------------------------------------------------------------------

# Everyone on the course at time `t`: lap (within their leg) and position along it.
course_positions <- function(events, t) {
  now  <- events[events$t_start <= t & events$t_end > t, ]
  part <- (t - now$t_start) / now$segment_seconds
  # The last part of a lap ends at the range, or on the last lap at the line beyond it
  from <- (now$part - 1) / LAP_PARTS * RANGE_AT
  to   <- if_else(now$is_finish, 1, now$part / LAP_PARTS * RANGE_AT)
  x    <- if_else(now$checkpoint_type == "SHOOT", RANGE_AT + (0.2 + 0.6 * part) * (1 - RANGE_AT), from + part * (to - from))
  tibble(fullName = now$fullName, nation = now$nation, id = now$id, lap = now$lap, laps = now$laps, x = x)
}

# The rivals to follow. Where the first across the line wins: the top ten at the
# latest checkpoint, and until then the favourites. In interval starts: the
# favourites, and those out on the course who were in the top five at the last
# checkpoint they passed. So the flags only change at checkpoints.
rivals_to_follow <- function(events, nation, favourites, first_wins, t, n = 10) {
  if (!first_wins) {
    out  <- setdiff(events$fullName[events$t_start <= t & events$t_end > t & events$nation != nation], favourites)
    best <- latest_places(events, out, t)
    best <- best[best$place <= 5, ]
    return(c(favourites, head(best$fullName[order(best$place, best$gap)], n)))
  }
  done <- events[events$t_end <= t & !events$lapped, ]
  left <- table(done$checkpoint_index)
  k    <- as.integer(names(left)[left >= n])
  if (length(k) == 0) return(favourites)
  done <- done[done$checkpoint_index == max(k), ]
  top  <- head(done[order(done$race_time), ], n)
  top$id[top$nation != nation]
}

# ---- Range -------------------------------------------------------------------

# Seconds of the race for which athletes stay on screen after they have left the range: long
# enough to see how they did, however fast the clock runs
hang_time <- function(speed) min(50, 5 + 3 * speed)

# Athletes on the range at time `t` (and `linger` seconds after), with their targets
# and the place they leave in if every shot still to come hits.
range_now <- function(shoots, t, linger = hang_time(1)) {
  shoots <- shoots |> mutate(
    fired = map2_int(shot_times, t_start, \(times, start) sum(t >= start + cumsum(times))),
    down  = map2_int(shot_hits, fired, \(hits, n) sum(head(hits, n))),
    # Shots that had to hit to clear the targets but didn't; spares make up for them
    owed  = if_else(fired >= 5, 5L - down, fired - down),
    leaves = if_else(t_end <= t, race_time,
                     race_time - segment_seconds + (shoot_end - t_start) + owed * (t_end - shoot_end) / pmax(1, misses))
  )
  active <- shoots[shoots$t_start <= t & t <= shoots$shoot_end + linger, ]
  active$place <- map_int(seq_len(nrow(active)), function(i) {
    others <- shoots$leaves[shoots$checkpoint_index == active$checkpoint_index[i] & shoots$t_start <= t]
    sum(others < active$leaves[i]) + 1L
  })
  active
}

# ---- Live feed ---------------------------------------------------------------

place_text <- function(place) if_else(place == 1, "in the lead", paste("in", map_chr(place, ordinal)))

# Everything worth telling about the race, in order: time, id, nation, name, text,
# tone ("good", "bad", "gold" or "") and own. Only uses what is known at that time.
race_story <- function(events, nation, favourites, first_wins) {
  out    <- lapped_at(events)
  gone   <- tibble(t = as.numeric(out), id = names(out), nation = events$nation[match(names(out), events$id)],
                   name = names(out), text = "Lapped and out of the race", tone = "bad", own = nation == !!nation)
  events <- events[!events$lapped, ]
  told <- events[events$checkpoint_type == "SHOOT" | events$is_finish |
                   (events$checkpoint_type == "SPLIT" & events$part == LAP_PARTS / 2 & events$lap == max(events$lap)), ] |>
    group_by(checkpoint_index) |>
    mutate(
      place = map2_int(race_time, t_end, \(r, e) sum(race_time < r & t_end <= e) + 1L),
      gap   = race_time - map_dbl(t_end, \(e) min(race_time[t_end <= e])),
      nth   = rank(t_end, ties.method = "first")
    ) |>
    group_by(fullName, start_offset) |>
    mutate(before = lag(place), last_shoot = checkpoint_type == "SHOOT" & lap == max(lap[checkpoint_type == "SHOOT"])) |>
    ungroup()

  relay_end <- if ("leg" %in% names(told)) told$leg == max(told$leg) else TRUE
  told <- told |> mutate(
    own    = nation == !!nation,
    shot   = checkpoint_type == "SHOOT",
    home   = is_finish & relay_end,
    spares = lengths(shot_hits) - 5L,
    result = case_when(
      misses == 0 & spares > 0 ~ paste(spares, if_else(spares == 1, "spare", "spares")),
      misses == 0 ~ "Clean",
      TRUE ~ paste(misses, if_else(misses == 1, "miss", "misses"))
    ),
    behind = if_else(place == 1, "", paste0(" \u00b7 +", formatMS(pmax(0, gap)))),
    text = case_when(
      shot & own & is_finish    ~ paste0(result, ", hands over ", place_text(place), behind),
      shot & own                ~ paste0(result, ", leaves ", place_text(place), behind),
      shot & place == 1         ~ paste0(result, ", takes the lead"),
      shot                      ~ paste0(result, ", drops to ", map_chr(place, ordinal)),
      home & place == 1 & first_wins ~ "Wins the race",
      home & place == 1         ~ "Best time at the finish",
      home                      ~ paste0("Finishes ", map_chr(place, ordinal), behind),
      is_finish                 ~ paste0("Hands over ", place_text(place), behind),
      !is.na(before) & place < before ~ paste0("Up to ", map_chr(place, ordinal), " on the last lap"),
      !is.na(before) & place > before ~ paste0("Down to ", map_chr(place, ordinal), " on the last lap"),
      TRUE                      ~ paste0("Halfway round the last lap ", place_text(place))
    ),
    tone = case_when(
      home & place <= 3                 ~ "gold",
      shot & misses == 0                ~ "good",
      shot & misses >= 2                ~ "bad",
      TRUE                              ~ ""
    ),
    # Rivals only make the feed when they change the race
    tell = own |
      (shot & place == 1 & (first_wins & nth == 1 | !first_wins & last_shoot & nth > 15)) |
      (shot & misses >= 2 & ((first_wins & !is.na(before) & before <= 3) | id %in% favourites) & place > 3) |
      (home & if_else(rep(first_wins, n()), place <= 3, place == 1 & nth > 15))
  )
  told |> filter(tell) |>
    transmute(t = t_end, id, nation, name = fullName, text, tone, own) |>
    bind_rows(gone) |> arrange(t)
}
