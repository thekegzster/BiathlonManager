# Coaching on the course. At the start of every lap each athlete of the player has three
# choices that come from who is around them: a group to stay with, someone to catch or to
# wait for, or their own pace. Every choice shows what it does to speed, legs and aim.

GROUP_GAP   <- 3   # skiing together, seconds
CATCH_RANGE <- 40  # nobody chases further than this
WAIT_RANGE  <- 10

# Following someone: as fast as it takes to be with them at the end of the lap, within
# these limits. Behind others the legs last longer (`draft`). See TACTICS for the units.
FOLLOW <- list(
  "Catch"     = c(low = 0,      high = 0.022, draft = -0.2),
  "Stay with" = c(low = -0.008, high = 0.014, draft = -0.6),
  "Wait for"  = c(low = -0.025, high = 0,     draft = -0.3)
)
follow_effect <- function(tactic, needed) {
  f     <- FOLLOW[[tactic]]
  speed <- clamp(needed, f[["low"]], f[["high"]])
  c(speed = speed, drain = PUSH_DRAIN * speed + f[["draft"]], aim = PUSH_AIM * speed)
}

# The effect of an order for the rest of lap `lap` of `ski`, the athlete's rows out on the
# course. A second behind the target is close enough.
tactic_effect <- function(events, ski, lap, tactic, target, now) {
  if (!tactic %in% names(FOLLOW)) return(TACTICS[[tactic]])
  end    <- ski[ski$lap == lap & ski$part == LAP_PARTS, ]
  theirs <- events$t_end[race_ids(events) == target & events$checkpoint_index %in% end$checkpoint_index & !events$lapped]
  needed <- if (length(theirs)) (end$t_end - theirs - 1) / (end$t_end - now) else 0
  follow_effect(tactic, needed)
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

# The three choices for the lap that starts now. The second is what athletes do by
# themselves. One row each: id, label, note, tactic, target, and the expected speed,
# drain and aim (`risky`: it can also go wrong).
ski_options <- function(events, name, t, first_wins, around = others_around(events, name, t, first_wins)) {
  ski    <- events[events$fullName == name & events$checkpoint_type != "SHOOT" & events$t_end > t, ]
  secs   <- sum(ski$segment_seconds[ski$lap == ski$lap[1] & ski$start_offset == ski$start_offset[1]])
  gap    <- function(s) paste(max(1, round(abs(s))), "s")
  option <- function(label, tactic, note = "", target = "", ahead = 0) {
    effect <- if (tactic %in% names(FOLLOW)) follow_effect(tactic, ahead / secs) else TACTICS[[tactic]]
    tibble(label = label, note = note, tactic = tactic, target = target, risky = tactic %in% names(GAMBLES),
           speed = effect[["speed"]], drain = effect[["drain"]], aim = effect[["aim"]])
  }
  three <- function(ease, hold, go) mutate(bind_rows(ease, hold, go), id = c("ease", "hold", "go"))
  save  <- option("Save legs", "Save")
  even  <- option("Own pace", "Steady")
  push  <- option("Push", "Push")

  if (!first_wins) {
    # Against the clock: the podium if it is close, otherwise the next one up
    better <- rev(around$ahead[around$ahead > 0])
    place  <- length(better) + 1
    aim_at <- if (place > 3 && better[place - 3] <= 15) 3 else place - 1
    if (aim_at >= 1 && better[place - aim_at] <= CATCH_RANGE) push <- option(paste("Go for", ordinal(aim_at)), "Push", gap(better[place - aim_at]))
    return(three(save, even, push))
  }
  # Everyone starts together
  if (nrow(around) == 0) {
    if (t > 1 || min(events$start_offset) < max(events$start_offset[events$lap == 1 & events$checkpoint_index == 1])) return(three(save, even, push))
    return(three(save, option("Stay in group", "Sit in"), option("Attack", "Attack")))
  }

  front <- filter(around, ahead >= 0)          # farthest first
  with  <- tail(filter(front, ahead <= GROUP_GAP), 1)
  back  <- head(filter(around, ahead < 0), 1)  # nearest first
  next_up <- tail(filter(front, ahead > GROUP_GAP, ahead <= CATCH_RANGE), 1)
  size  <- sum(abs(around$ahead) <= GROUP_GAP)

  go <- if (nrow(next_up)) {
    near <- next_up$ahead / secs <= FOLLOW$Catch[["high"]]
    option(paste(if (near) "Catch" else "Close in on", next_up$name), if (near) "Catch" else "Push",
           gap(next_up$ahead), if (near) next_up$id else "", next_up$ahead)
  } else if (size > 0) option("Attack", "Attack") else push

  if (nrow(with)) {
    return(three(save, option(if (size > 1) "Stay in group" else paste("Stay with", with$name), "Stay with", target = with$id, ahead = with$ahead), go))
  }
  # At the front of a group, or somebody comes from behind who can share the work
  if (nrow(back) && back$ahead >= -WAIT_RANGE) {
    label <- if (back$ahead >= -GROUP_GAP) "Let them lead" else paste("Wait for", back$name)
    save  <- option(label, "Wait for", if (back$ahead < -GROUP_GAP) gap(back$ahead) else "", back$id, back$ahead)
  }
  three(save, even, go)
}

# The last push, halfway round the last lap
medal_options <- function() {
  tactic <- c("Settle for the place", "Wait for the sprint", "Go now")
  map(tactic, \(x) tibble(label = x, note = "", tactic = x, target = "", risky = x %in% names(GAMBLES),
                          speed = TACTICS[[x]][["speed"]], drain = TACTICS[[x]][["drain"]], aim = 0)) |>
    bind_rows() |> mutate(id = c("hold", "wait", "go"))
}

# ---- How it turned out ---------------------------------------------------------

# For the live feed, at the end of the lap an order was for
move_story <- function(events, moves, nation) {
  if (NROW(moves) == 0) return(NULL)
  told <- pmap(moves, function(name, tactic, target, label, k, worked) {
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
    } else if (tactic == "Stay with" && lost > GROUP_GAP) line(paste("Can't hold on to", who), "bad")
  })
  bind_rows(told)
}

# ---- On screen -----------------------------------------------------------------

# What is left in the legs. The mark is what a steady race to the finish takes: what is
# beyond it can be spent.
legs_bar <- function(legs, spare, label = TRUE) {
  need <- clamp(legs - spare, 0, 1)
  pct  <- \(x) sprintf("%.0f%%", 100 * clamp(x, 0, 1))
  div(
    class = paste("legs", if (spare < 0) "is-short"), role = "img",
    `aria-label` = paste0("Legs ", pct(legs), ", a steady race needs ", pct(need)),
    if (label) span(class = "legs__label", "Legs"),
    div(class = "legs__track",
        div(class = "legs__need", style = paste0("width:", pct(min(legs, need)))),
        div(class = "legs__spare", style = paste0("width:", pct(legs - need))),
        div(class = "legs__mark", style = paste0("left:", pct(need))))
  )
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
