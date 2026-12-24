# Coaching on the course. At the start of every lap, and when something happens on the way,
# each athlete of the player has a few
# choices that come from who is around them: a group to stay with, someone to catch or to
# wait for, or their own pace. Every choice shows what it does to speed, legs and aim.

GROUP_GAP   <- 3   # skiing together, seconds
CATCH_RANGE <- 40  # nobody chases further than this
WAIT_RANGE  <- 15
BESIDE      <- 6   # against the clock: close enough on the course to ski together

# Following someone: a part of the lap at a time, as fast as it takes to be right behind
# them, within these limits. Behind others the legs last longer. See TACTICS for the units.
FOLLOW <- list(
  "Catch"     = c(low = 0,     high = 0.026),
  "Stay with" = c(low = -0.03, high = 0.05),
  "Hang on"   = c(low = -0.03, high = 0.05),
  "Wait for"  = c(low = -0.03, high = 0.014)
)
DRAFT  <- -0.6
STRAIN <- 0.017  # a pace this much above their own hurts

# What an order means for the parts `rest` (rows of `ski`, the athlete's rows out on the
# course) of a lap: part, speed, drain, aim and `need`, the speed it would take.
tactic_plan <- function(events, ski, rest, tactic, target, now) {
  if (!tactic %in% names(FOLLOW)) {
    if (tactic %in% LAST_PART_ONLY) rest <- tail(rest, 1)
    effect <- TACTICS[[tactic]]
    return(tibble(part = rest, speed = effect[["speed"]], drain = effect[["drain"]], aim = effect[["aim"]], need = 0))
  }
  them  <- events[race_ids(events) == target & !events$lapped, ]
  there <- them$t_end[match(ski$checkpoint_index[rest], them$checkpoint_index)]
  own   <- ski$segment_seconds[rest] * (1 + ski$effort[rest])  # at their own pace
  own[1] <- own[1] * min(1, (ski$t_end[rest[1]] - now) / ski$segment_seconds[rest[1]])
  limit <- FOLLOW[[tactic]]
  clock <- now
  speed <- need <- drain <- numeric(length(rest))
  for (i in seq_along(rest)) {
    time     <- there[i] + 1 - clock
    need[i]  <- if (is.na(time)) 0 else if (time <= 0) 1 else own[i] / time - 1
    speed[i] <- clamp(need[i], limit[["low"]], limit[["high"]])
    clock    <- clock + own[i] / (1 + speed[i])
    together <- !is.na(time) && abs(clock - there[i]) <= GROUP_GAP
    drain[i] <- max(-1.6, PUSH_DRAIN * speed[i] + if (together) DRAFT else 0)
  }
  tibble(part = rest, speed, drain, aim = PUSH_AIM * speed, need)
}

# ---- What is going on around an athlete ---------------------------------------

# Everyone the coach can compare this athlete with: id, name, nation and how many seconds
# they are ahead (negative: behind). On the course if the first across the line wins,
# otherwise by the times at the last checkpoint this athlete passed.
others_around <- function(events, name, t, first_wins) {
  mine <- events[events$fullName == name & events$t_start <= t, ]
  me   <- tail(mine$id, 1)
  none <- tibble(id = character(), name = character(), nation = character(), ahead = numeric())
  if (length(me) == 0) return(none)
  if (first_wins) {
    all <- live_places(events, t)
    all$time <- all$gap
  } else {
    k   <- max(mine$checkpoint_index[mine$t_end <= t], 0)
    all <- events[events$checkpoint_index == k & events$t_end <= t, ]
    all$time <- all$race_time
  }
  if (!me %in% all$id) return(none)
  relay <- "leg" %in% names(events)
  all |>
    transmute(id, name = if (relay) id else word(fullName, -1), nation = events$nation[match(id, events$id)],
              ahead = time[id == me] - time) |>
    filter(id != me) |>
    arrange(desc(ahead))
}

# How much faster than this athlete's own pace the other one was, on the last lap both
# have done so far (share). Only what everyone has seen; 0 before that.
pace_gap <- function(events, name, id, t) {
  ski  <- events[events$checkpoint_type != "SHOOT" & events$t_end <= t, ]
  mine <- ski[ski$fullName == name, ]
  mine <- mine[mine$start_offset == max(mine$start_offset, -Inf), ]
  them <- ski[race_ids(ski) == id, ]
  mine <- tail(mine[mine$checkpoint_index %in% them$checkpoint_index, ], LAP_PARTS)
  if (nrow(mine) == 0) return(0)
  sum(mine$segment_seconds * (1 + mine$effort)) / sum(them$segment_seconds[match(mine$checkpoint_index, them$checkpoint_index)]) - 1
}

# The choices at a call, up to six. `hold` is what athletes do by themselves. One row each:
# id, label, note, tactic, target, and the expected speed, drain and aim (`risky`: it can
# also go wrong). `kind` and `target`: see coach_calls(). `spare`: see athlete_feeling().
MAX_OPTIONS <- 6
ski_options <- function(events, name, t, first_wins, kind = "pace", target = "", spare = 0) {
  ski    <- events[events$fullName == name & events$checkpoint_type != "SHOOT" & events$t_end > t, ]
  ski    <- ski[ski$lap == ski$lap[1] & ski$start_offset == ski$start_offset[1], ]
  secs   <- sum(ski$segment_seconds)
  last   <- ski$lap[1] == ski$laps[1]
  around <- others_around(events, name, t, TRUE)
  gap    <- function(s) paste(max(1, round(abs(s))), "s")

  option <- function(id, label, tactic, note = "") {
    effect <- TACTICS[[tactic]]
    if (tactic == "Calm") effect[c("speed", "drain")] <- effect[c("speed", "drain")] / nrow(ski)
    tibble(id, label, note, tactic, target = "", risky = tactic %in% names(GAMBLES),
           speed = effect[["speed"]], drain = effect[["drain"]], aim = effect[["aim"]])
  }
  # `who`: a row of others_around()
  follow <- function(id, tactic, who, label = paste(tactic, who$name)) {
    faster <- pace_gap(events, name, who$id, t)
    limit  <- FOLLOW[[tactic]]
    speed  <- clamp(who$ahead / secs + faster, limit[["low"]], limit[["high"]])
    after  <- clamp(faster, limit[["low"]], limit[["high"]])  # once they are together
    tibble(id, label, note = if (abs(who$ahead) > GROUP_GAP) gap(who$ahead) else "", tactic, target = who$id, risky = FALSE,
           speed, drain = max(-1.6, PUSH_DRAIN * speed + DRAFT * if (tactic == "Catch") 0.3 else 1), aim = PUSH_AIM * after)
  }
  save <- option("ease", "Save legs", "Save")
  own  <- option("own", "Own pace", "Steady")
  as_hold <- \(x) mutate(x, id = "hold")
  # Legs to spare at the end of the lap
  left_after <- \(x) spare - x$drain * LEGS_USED / ski$laps[1] * nrow(ski) / LAP_PARTS

  front  <- filter(around, ahead >= 0)          # farthest first
  back   <- filter(around, ahead < 0)           # nearest first
  group  <- filter(front, ahead <= GROUP_GAP)
  size   <- sum(abs(around$ahead) <= GROUP_GAP)
  behind <- head(filter(back, ahead >= -WAIT_RANGE), 1)
  wait   <- if (nrow(behind)) follow("wait", "Wait for", behind, if (behind$ahead >= -GROUP_GAP) paste("Let", behind$name, "lead") else paste("Wait for", behind$name))

  # The one they follow or chase is too fast for them
  if (kind %in% c("strain", "chase")) {
    who  <- filter(around, id == target)
    hang <- if (nrow(who)) follow("hang", if (kind == "chase") "Catch" else "Hang on", who, if (kind == "chase") "Keep chasing" else paste("Hang on to", who$name))
    off  <- option("off", "Back off", "Steady")
    if (is.null(hang) || left_after(hang) < 0) off <- as_hold(off) else hang <- as_hold(hang)
    behind <- head(filter(back, ahead >= -WAIT_RANGE), 1)
    return(bind_rows(hang, off, if (nrow(behind)) follow("wait", "Wait for", behind), save))
  }
  # Somebody faster comes past
  if (kind == "caught") {
    who <- filter(around, id == target)
    return(bind_rows(if (nrow(who)) follow("go", "Stay with", who, paste("Go with", who$name)), option("hold", "Let them go", "Steady"),
                     option("push", "Push", "Push"), save))
  }

  if (!first_wins) {
    # Against the clock: the podium if it is close, otherwise the next one up. Someone who
    # happens to be right there on the course can be a help.
    times  <- others_around(events, name, t, FALSE)
    better <- rev(times$ahead[times$ahead > 0])
    place  <- length(better) + 1
    aim_at <- if (place > 3 && better[place - 3] <= 15) 3 else place - 1
    push   <- option("go", "Push", "Push")
    if (aim_at >= 1 && better[place - aim_at] <= CATCH_RANGE) push <- option("go", paste("Go for", ordinal(aim_at)), "Push", gap(better[place - aim_at]))
    near   <- filter(around, abs(ahead) <= BESIDE)
    near   <- near[map_dbl(near$id, \(id) pace_gap(events, name, id, t)) > -0.01, ]
    near   <- near[order(abs(near$ahead)), ][seq_len(min(1, nrow(near))), ]
    return(bind_rows(if (kind != "moment") save, if (!last) option("calm", "Ease into the range", "Calm"), as_hold(own),
                     if (nrow(near)) follow("with", "Stay with", near), push,
                     if (last) option("all", "Empty the tank", "All out")))
  }

  chased <- filter(front, ahead > GROUP_GAP, ahead <= CATCH_RANGE)  # nearest last
  chase  <- function(id, who) {
    x <- follow(id, "Catch", who)
    if (who$ahead / secs > FOLLOW$Catch[["high"]]) mutate(x, label = paste("Close in on", who$name)) else x
  }
  catch  <- if (nrow(chased)) chase("go", tail(chased, 1))
  # The group beyond that one, if it can be reached
  beyond <- if (nrow(chased)) filter(chased, ahead > min(ahead) + GROUP_GAP, ahead / secs <= FOLLOW$Catch[["high"]])
  beyond <- if (NROW(beyond)) chase("far", tail(beyond, 1))

  if (kind == "moment") {
    return(head(bind_rows(
      option("hold", "Settle for the place", "Settle for the place"),
      if (size > 0) option("sprint", "Wait for the sprint", "Wait for the sprint"),
      if (nrow(group)) follow("with", "Stay with", tail(group, 1)) else wait,
      if (size > 0) option("now", "Go now", "Go now") else option("push", "Push", "Push"),
      catch, if (size == 0) option("all", "Empty the tank", "All out")
    ), MAX_OPTIONS))
  }

  calm <- if (!last) option("calm", "Ease into the range", "Calm")
  # Everyone starts together
  if (nrow(around) == 0) {
    together <- t <= 1 && all(events$start_offset[events$checkpoint_index == 1] == 0)
    if (!together) return(bind_rows(save, calm, as_hold(own), option("go", "Push", "Push")))
    return(bind_rows(save, calm, option("hold", "Stay in group", "Sit in"), own, option("go", "Push", "Push"), option("attack", "Attack", "Attack")))
  }

  hold <- as_hold(own)
  best <- stay <- NULL
  if (nrow(group)) {
    with <- tail(group, 1)
    stay <- follow("with", "Stay with", with, if (size > 1) "Stay in group" else paste("Stay with", with$name))
    # By themselves they only go along if it suits them
    if (left_after(stay) > -0.03 && abs(pace_gap(events, name, with$id, t)) < STRAIN) { hold <- as_hold(stay); stay <- own }
    # The strongest of the group may go away with it
    pace <- map_dbl(group$id, \(id) pace_gap(events, name, id, t))
    lead <- if (any(pace != 0)) which.max(pace) else 1L
    if (group$id[lead] != with$id) best <- follow("best", "Stay with", group[lead, ])
    wait <- NULL
  }
  attack <- if (size > 0) option("attack", "Attack", "Attack")
  all <- if (last && size == 0) option("all", "Empty the tank", "All out")
  push <- if (is.null(catch) && size == 0) option("go", "Push", "Push")
  out <- bind_rows(save, calm, wait, hold, stay, best, catch, beyond, push, attack, all)
  # Too many: leave out what matters least
  for (id in c("far", "own", "calm")) if (nrow(out) > MAX_OPTIONS) out <- out[out$id != id, ]
  head(out, MAX_OPTIONS)
}

# ---- How it turned out ---------------------------------------------------------

# For the live feed, at the end of the lap an order was for
move_story <- function(events, moves, nation) {
  if (NROW(moves) == 0) return(NULL)
  told <- pmap(moves, function(name, tactic, target, k, worked, ...) {
    at   <- events[events$checkpoint_index == k & !events$lapped, ]
    mine <- at[at$fullName == name, ]
    if (nrow(mine) == 0) return(NULL)
    line <- \(text, tone) tibble(t = mine$t_end, id = mine$id, nation = nation, name = name, text = text, tone = tone, own = TRUE)
    if (tactic == "Attack") return(if (worked) line("The attack sticks", "good") else line("The attack comes to nothing", "bad"))
    them <- at[at$id == target, ]
    if (nrow(them) == 0) return(NULL)
    who  <- if ("leg" %in% names(events)) target else word(target, -1)
    lost <- mine$t_end - them$t_end
    if (tactic == "Catch") {
      if (lost <= GROUP_GAP) line(paste("Catches", who), "good") else line(sprintf("Still %d s behind %s", round(lost), who), "bad")
    } else if (tactic %in% c("Stay with", "Hang on")) {
      if (lost > GROUP_GAP) line(paste("Can't hold on to", who), "bad")
      else if (tactic == "Hang on") line(paste("Hangs on to", who), "good")
    } else if (abs(lost) <= GROUP_GAP) line(paste("Skis with", who), "")
  })
  bind_rows(told)
}

# ---- On screen -----------------------------------------------------------------

# What is left in the legs, full at the start. The mark is where they should be: what a
# steady race to the finish takes. The colour follows FEELINGS.
legs_track <- function(legs, need) {
  spare <- legs - need
  pct   <- \(x) sprintf("%.0f%%", 100 * clamp(x, 0, 1))
  div(class = paste("meter__track", if (spare < -0.15) "is-low" else if (spare < -0.05) "is-short"),
      div(class = "meter__fill", style = paste0("width:", pct(legs))),
      div(class = "meter__mark", style = paste0("left:", pct(need))))
}
legs_bar <- function(legs, spare) {
  need <- clamp(legs - spare, 0, 1)
  div(class = "legs", role = "img", `aria-label` = sprintf("Legs %.0f%%, target %.0f%%", 100 * legs, 100 * need),
      span(class = "legs__label", "Legs"), legs_track(legs, need))
}

# On the athlete cards: legs with their target, and how steady the aim will be on the
# range against their normal shooting (`aim`: extra misses, as a share)
legs_meter <- function(legs, spare) {
  need <- clamp(legs - spare, 0, 1)
  div(class = "meter meter--legs",
      span(class = "meter__label", "Legs"), legs_track(legs, need), span(class = "meter__value", sprintf("%.0f%%", 100 * legs)),
      span(class = "meter__target", span(style = sprintf("left:%.0f%%", clamp(100 * need, 14, 86)), sprintf("Target %.0f%%", 100 * need))))
}
AIM_WORDS <- c("Sharp", "Good", "Normal", "Shaky", "Wild")
aim_meter <- function(aim) {
  level <- findInterval(aim, c(-Inf, -0.05, -0.01, 0.03, 0.2))
  div(class = "meter meter--aim",
      span(class = "meter__label", "Aim"),
      div(class = paste("meter__track", if (level == 5) "is-low" else if (level == 4) "is-short"),
          div(class = "meter__fill", style = sprintf("width:%.0f%%", 100 * clamp(0.7 - aim * if (aim < 0) 3 else 1.2, 0.06, 1))),
          div(class = "meter__mark", style = "left:70%")),
      span(class = "meter__value", AIM_WORDS[level]))
}

# The gaps to those close by, the way they ski: ahead is to the right
STRIP_RANGE <- 20
gap_strip <- function(around, nation) {
  near <- filter(around, abs(ahead) <= STRIP_RANGE)
  if (nrow(near) == 0) return(NULL)
  flag <- \(nat, x, class = "") tags$img(src = paste0("CountryFlags/", nat, ".png"), alt = "", class = class,
                                         style = sprintf("left:%.1f%%", 50 + 47 * x / STRIP_RANGE))
  tag  <- function(who) if (nrow(who)) {
    span(class = "gap-strip__tag", style = sprintf("left:%.1f%%", 50 + 47 * who$ahead / STRIP_RANGE),
         sprintf("%s %s%d", who$name, if (who$ahead > 0) "+" else "\u2212", round(abs(who$ahead))))
  }
  div(class = "gap-strip", div(class = "gap-strip__line"),
      map2(near$nation, near$ahead, flag), flag(nation, 0, "is-own"),
      tag(tail(filter(near, ahead > GROUP_GAP), 1)), tag(head(filter(near, ahead < -GROUP_GAP), 1)))
}

# A choice with its effects as bars: to the right is good, to the left it costs
option_button <- function(option, name, shooting) {
  bar <- function(label, x) {
    x <- clamp(x, -1, 1)
    if (abs(x) < 0.02) x <- 0
    div(class = "effect", span(class = "effect__label", label),
        div(class = "effect__track", if (x != 0) div(
          class = paste("effect__bar", if (x > 0) "is-good" else "is-bad", if (label == "Speed" && option$risky) "is-risky"),
          style = sprintf("%s:50%%; width:%.0f%%", if (x > 0) "left" else "right", max(6, 50 * abs(x))))))
  }
  tags$button(
    type = "button", class = "ski-option", `data-name` = name, `data-choice` = option$id,
    onclick = "Shiny.setInputValue('coach_order', Object.assign({}, this.dataset), {priority: 'event'})",
    div(class = "ski-option__top", span(class = "ski-option__label", option$label), span(class = "ski-option__note", option$note)),
    bar("Speed", option$speed / 0.024), bar("Legs", -option$drain / 2.2), if (shooting) bar("Aim", -option$aim / 0.1)
  )
}
