# ==============================================================================
# Race simulation
# ==============================================================================
# A race is made in two steps. First everything left to chance is drawn: speeds,
# shot times and one random number per shot. Then the checkpoints are worked out
# from those draws and from the orders each athlete skis and shoots by. So when
# the player changes an order halfway, the race can be worked out again with
# everything that has already happened staying exactly as it was.

RANGE_EXIT_SEC  <- 5   # time to leave the range after the last shot
RELOAD_SEC      <- 6   # extra time per hand-loaded relay spare
MIN_SHOT_SEC    <- 0.8 # nobody shoots faster than this
FALLBACK_SHOT_S <- 2.5 # shot time when an athlete has no shooting data

# How much ski speed changes from race to race. Each athlete's own spread is scaled
# down, then capped: a few have extreme spreads from only a handful of races.
RACE_DAY_SCALE  <- 0.8
RACE_DAY_MAX_SD <- 0.6 # km/h

# ---- Orders ------------------------------------------------------------------

LAP_PARTS <- 4L  # split times come after each quarter of a lap; the last is the range or the finish

# Ways to ski a lap: change in ski speed (share), in how fast the legs are used up
# (share), and in misses at the next shooting (share).
TACTICS <- list(
  "Save"          = c(speed = -0.015, drain = -1.4,  aim = -0.06),
  "Steady"        = c(speed = 0,      drain = 0,     aim = 0),
  "Push"          = c(speed = 0.015,  drain = 1.4,   aim = 0.06),
  "All out"       = c(speed = 0.03,   drain = 2.8,   aim = 0.12),
  "Calm"          = c(speed = -0.02,  drain = -1.86, aim = -0.08),  # only the last part, into the range
  # In a group
  "Sit in"        = c(speed = -0.002, drain = -0.6,  aim = -0.02),
  "Attack"        = c(speed = 0.024,  drain = 2.2,   aim = 0.1),
  # Close to a medal, halfway round the last lap
  "Go now"                = c(speed = 0.03,  drain = 1.4, aim = 0),
  "Wait for the sprint"   = c(speed = 0.022, drain = 1.4, aim = 0),
  "Settle for the place"  = c(speed = 0,     drain = 0,   aim = 0)
)
PUSH_DRAIN <- 93  # what each unit of speed costs, for orders that follow someone
PUSH_AIM   <- 4
# Some are a gamble: how often they work, with fresh and with heavy legs, and the
# speed when they don't
GAMBLES <- list(
  "Attack"              = c(fresh = 0.7,  heavy = 0.4, fail = 0.006),
  "Go now"              = c(fresh = 0.6,  heavy = 0.3, fail = -0.025),
  "Wait for the sprint" = c(fresh = 0.65, heavy = 0.4, fail = -0.008)
)

STYLES <- c(Careful = -1, Normal = 0, Fast = 1)

LAST_PART_ONLY <- c("Calm", "Wait for the sprint")

LEGS_USED  <- 0.65   # share of the legs a steady race takes...
LEGS_SD    <- 0.1    # ...which differs per athlete and day
LEGS_LOW   <- 0.3    # below this, legs get heavy
LEGS_KEEP  <- 0.2    # a good race ends with about this much
HEAVY_LEGS <- 0.08   # share of speed lost with nothing left
HEAVY_AIM  <- 0.5    # extra misses with nothing left
# Athletes who go twice (single mixed relay)
TURN_LAPS    <- 3.5  # laps that take as much out of the legs as a whole race
TURN_RECOVER <- 0.5  # share of the used legs that comes back while the other one skis

# Effect of careful, normal and fast shooting
STYLE_MISSES <- c(0.8, 1, 1.27)
STYLE_TIME   <- c(1.15, 1, 0.87)

# ---- Wind and sights ---------------------------------------------------------

WIND_STEP    <- 20    # seconds between changes of the wind
WIND_MEAN    <- 0.39  # usual strength; at this, athletes shoot as well as their data says
WIND_MISSES  <- 0.9   # extra misses per unit of strength...
STYLE_WIND   <- c(0.8, 1, 1.3)  # ...times this, by shooting style
WIND_LEVELS  <- c(Calm = 0, Breezy = 0.28, Gusty = 0.6)  # from this strength

# Where bullets land, for the player's athletes: distances in target radii. Their
# sights are a little off on the day and the wind pushes the shots sideways.
SIGHT_SD     <- 0.36
SIGHT_DRIFT  <- 0.07  # how much the aim wanders from one shooting to the next
WIND_DRIFT   <- 0.6
CLICK        <- 0.2   # one click on the sights
STANCE_SCALE <- c(prone = 1, stand = 0.6)  # the standing target is bigger
COACHED_MISSES <- 0.65 # makes up for the wind and for sights that are not quite right

# Wind for a whole race: from -1 (hard to the left) to 1 (hard to the right). `usual`: its
# usual strength, one number or one for every step.
draw_wind <- function(usual = NULL) {
  usual <- usual %||% (sample(c(0, 0.25, 0.5, 0.75), 1, prob = c(0.25, 0.35, 0.25, 0.15)) * sample(c(-1, 1), 1))
  gusts <- as.numeric(stats::filter(rnorm(900, 0, 0.09), 0.94, method = "recursive"))
  clamp_wind(usual + gusts)
}
clamp_wind <- function(w) pmax(-1, pmin(1, w))
wind_at    <- function(wind, t) wind[pmin(length(wind), floor(pmax(0, t) / WIND_STEP) + 1)]
wind_level <- function(w) names(WIND_LEVELS)[findInterval(abs(w), WIND_LEVELS)]

# What athletes choose without the player: mostly steady, often a push at the end.
# On average this is worth as much as skiing steady and shooting normally.
auto_orders <- function(n, n_laps, n_shoot, legs_used) {
  pick <- function(size, odds) sample(c(-1, 0, 1), size, TRUE, odds)
  pace <- matrix(pick(n * n_laps, c(0.1, 0.85, 0.05)), nrow = n)
  # The last lap is pushed by those who feel they have the legs for it
  pace[, n_laps] <- as.numeric(rnorm(n, legs_used, LEGS_SD / 2) < LEGS_USED - 0.04)
  pace   <- pace[, rep(seq_len(n_laps), each = LAP_PARTS), drop = FALSE] + 2  # one per part of a lap
  effect <- function(what) matrix(map_dbl(TACTICS[c("Save", "Steady", "Push")], what)[pace], nrow = n)
  none   <- matrix(0, n, n_shoot)
  list(speed = effect("speed"), drain = effect("drain"), aim = effect("aim"),
       shoot = matrix(pick(n * n_shoot, c(0.2, 0.6, 0.2)), nrow = n), click_x = none, click_y = none)
}

# ---- Drawing and working out a field -----------------------------------------

# Everything left to chance for these athletes. Athletes of the `coached` nation
# wait for the player's orders; the others follow their own. `fmt`: course and shooting.
draw_field <- function(df, race_type, names, coached = "", fmt = getRaceDetails(race_type)) {
  rows  <- match(names, df$fullName)
  field <- df[rows[!is.na(rows)], ]
  n     <- nrow(field)
  if (n == 0) return(NULL)

  # Skiing: one race-day speed per athlete, then lap-to-lap variation
  race_day_sd <- pmin(field$sdSkiSpeedKPH * RACE_DAY_SCALE, RACE_DAY_MAX_SD)
  race_speed  <- pmax(0.1, rnorm(n, field$skiSpeedKPH, race_day_sd))
  lap_speed   <- matrix(pmax(0.1, rnorm(n * fmt$ski_laps, race_speed, 0.5)), nrow = n)

  # Shooting: an [athlete x shot] matrix per stage, spares included
  stages <- lapply(fmt$shoots, function(stance) {
    shot_time <- function(k, extra = 0) {
      mean <- field[[paste0(stance, "_shot", k, "_avgSpeed")]] + extra
      sd   <- field[[paste0(stance, "_shot", k, "_sdSpeed")]]
      ok   <- !is.na(mean) & !is.na(sd) & sd > 0
      out  <- rep(FALLBACK_SHOT_S, n)
      out[ok] <- rnorm(sum(ok), mean[ok], sd[ok])
      # The quickest ones differ a little too
      low <- out < MIN_SHOT_SEC
      out[low] <- MIN_SHOT_SEC + runif(sum(low), 0, 0.6)
      out
    }
    times <- c(lapply(1:5, shot_time), lapply(seq_len(fmt$relay_spares), \(s) shot_time(5, RELOAD_SEC)))
    list(p_hit = coalesce(field[[stance]], 0),
         times = matrix(unlist(times), nrow = n),
         luck  = matrix(runif(n * length(times)), nrow = n),
         angle = matrix(runif(n * length(times), 0, 2 * pi), nrow = n),
         scale = STANCE_SCALE[[stance]])
  })

  legs_used <- pmax(0.4, rnorm(n, LEGS_USED, LEGS_SD))
  orders <- auto_orders(n, fmt$ski_laps, length(fmt$shoots), legs_used)
  mine   <- field$nation == coached
  orders <- map(orders, \(x) { x[mine, ] <- 0; x })
  n_shoot <- length(fmt$shoots)
  drift   <- \() matrix(rnorm(n * n_shoot, 0, SIGHT_DRIFT), nrow = n) + rnorm(n, 0, SIGHT_SD)

  list(
    race_type = race_type,
    laps      = fmt$ski_laps,
    legs_over = fmt$ski_laps,  # laps over which legs_used is spent
    athletes  = select(field, fullName, nation, gender),
    lap_sec   = unname(fmt$ski_km[field$gender]) / lap_speed * 3600,
    legs_used = legs_used,
    stages    = stages,
    orders    = orders,
    mine      = mine,
    sight_x   = drift() * mine,
    sight_y   = drift() * mine,
    zero_luck = matrix(runif(n * 5), nrow = n),
    zero_turn = matrix(runif(n * 5, 0, 2 * pi), nrow = n),
    luck      = matrix(runif(n * fmt$ski_laps), nrow = n)
  )
}

# The four turns of a single mixed relay: each athlete is drawn once for the whole day,
# then their laps and shootings are split over their two turns.
draw_turns <- function(df, race_type, roster, coached) {
  whole <- lapply(1:2, function(who) {
    fmt <- getRaceDetails(race_type)
    fmt$ski_laps <- sum(SMX_TURNS[c(who, who + 2)])
    fmt$shoots   <- rep(fmt$shoots, 2)
    draw_field(df, race_type, roster$fullName[roster$leg == who], coached, fmt)
  })
  lapply(seq_along(SMX_TURNS), function(turn) {
    who    <- (turn - 1) %% 2 + 1
    draw   <- whole[[who]]
    if (is.null(draw)) return(NULL)
    second <- turn > 2
    laps   <- seq_len(SMX_TURNS[turn]) + if (second) SMX_TURNS[who] else 0L
    shoots <- 1:2 + if (second) 2L else 0L
    parts  <- as.integer(outer(seq_len(LAP_PARTS), LAP_PARTS * (laps - 1), "+"))
    cut    <- \(x, by) x[, by, drop = FALSE]
    draw$laps      <- length(laps)
    draw$legs_over <- TURN_LAPS
    draw$stages    <- draw$stages[shoots]
    draw[c("lap_sec", "luck")]    <- map(draw[c("lap_sec", "luck")], cut, laps)
    draw[c("sight_x", "sight_y")] <- map(draw[c("sight_x", "sight_y")], cut, shoots)
    draw$orders <- imap(draw$orders, \(x, what) cut(x, if (what %in% c("speed", "drain", "aim")) parts else shoots))
    draw
  })
}

# One row per athlete per checkpoint. `offsets`: start times in seconds. The
# player's athletes also get where every bullet landed (shot_x, shot_y). `legs`: what is
# left in everyone's legs at the start. `effort`: the speed order of a part of the lap;
# `aim`: extra misses at a shooting, from the way they skied and from heavy legs.
build_field <- function(draw, offsets, engine, legs = rep(1, nrow(draw$athletes))) {
  fmt     <- getRaceDetails(draw$race_type)
  n       <- nrow(draw$athletes)
  n_laps  <- draw$laps
  n_shoot <- length(draw$stages)
  before  <- legs
  clock   <- offsets
  wind    <- engine$wind
  # The sights were set in the first wind, or with changing weather in that of the own start
  zeroed  <- if (is.null(engine$snow)) wind[1] else wind_at(wind, offsets)
  heavy   <- function(legs) pmax(0, LEGS_LOW - legs) / LEGS_LOW

  no_shots   <- vector("list", n)
  lap <- part <- 1L
  checkpoint <- function(type, label, sec, misses = NA_integer_, effort = NA_real_, aim = NA_real_, times = no_shots, hits = no_shots, x = no_shots, y = no_shots) {
    # A plain list made into a table: tibble() itself is slow, and a race has many checkpoints
    columns <- list(athlete = seq_len(n), checkpoint_type = type, checkpoint_label = label,
                    segment_seconds = sec, misses = misses, shot_times = times, shot_hits = hits, shot_x = x, shot_y = y, legs_from = before, legs = legs,
                    lap = lap, laps = n_laps, part = part, effort = effort, aim = aim, lapped = FALSE)
    new_tibble(lapply(columns, rep_len, n), nrow = n)
  }

  shoot <- function(k, aim) {
    stage  <- draw$stages[[k]]
    style  <- draw$orders$shoot[, k] + 2
    now    <- wind_at(wind, clock)
    aim    <- (1 + aim) * (1 + HEAVY_AIM * heavy(legs))
    p_miss <- (1 - stage$p_hit) * STYLE_MISSES[style] * (1 + WIND_MISSES * (abs(now) - WIND_MEAN) * STYLE_WIND[style]) *
      aim * if_else(draw$mine, COACHED_MISSES, 1)
    # Shots scatter round the middle just so much that this share misses the target
    spread <- sqrt(log(1 - stage$luck) / log(pmax(0.01, pmin(0.95, p_miss))))
    drift  <- draw$sight_x[, k] + draw$mine * WIND_DRIFT * (now - zeroed)
    x      <- spread * cos(stage$angle) + stage$scale * (drift + CLICK * draw$orders$click_x[, k])
    y      <- spread * sin(stage$angle) + stage$scale * (draw$sight_y[, k] + CLICK * draw$orders$click_y[, k])
    hits   <- x^2 + y^2 < 1
    times  <- pmax(stage$times * STYLE_TIME[style], MIN_SHOT_SEC)
    missed <- 5L - as.integer(rowSums(hits[, 1:5, drop = FALSE]))

    # Relay spares are only used while targets are still standing
    for (s in seq_len(fmt$relay_spares)) {
      needs  <- missed > 0L
      missed <- missed - (needs & hits[, 5 + s])
      hits[!needs, 5 + s] <- times[!needs, 5 + s] <- x[!needs, 5 + s] <- y[!needs, 5 + s] <- NA
    }
    fired <- function(m) lapply(seq_len(n), \(i) m[i, !is.na(m[i, ])])
    where <- function(m) if (any(draw$mine)) fired(m) else no_shots
    list(misses = missed, aim = aim - 1, times = fired(times), hits = fired(hits), x = where(x), y = where(y),
         sec = rowSums(times, na.rm = TRUE) + RANGE_EXIT_SEC + fmt$penalty * missed)
  }

  # Per lap: the splits, the end of the lap and (while stages remain) the shooting
  lap_km      <- fmt$ski_km[[draw$athletes$gender[1]]]
  checkpoints <- list()
  for (lap in seq_len(n_laps)) {
    for (part in seq_len(LAP_PARTS)) {
      at     <- LAP_PARTS * (lap - 1) + part
      before <- legs
      legs   <- pmin(1, pmax(0, legs - draw$legs_used / (LAP_PARTS * draw$legs_over) * (1 + draw$orders$drain[, at])))
      speed  <- (1 + draw$orders$speed[, at]) * (1 - HEAVY_LEGS * heavy((before + legs) / 2)) * (1 - SNOW_SLOW * snow_at(engine, clock))
      sec    <- draw$lap_sec[, lap] / LAP_PARTS / speed
      clock  <- clock + sec
      checkpoints <- c(checkpoints, list(
        if (part < LAP_PARTS) checkpoint("SPLIT", paste(round(lap_km * (lap - 1 + part / LAP_PARTS), 1), "km"), sec, effort = draw$orders$speed[, at])
        else checkpoint("LAP", paste("Lap", lap), sec, effort = draw$orders$speed[, at])
      ))
    }
    if (lap <= n_shoot) {
      before <- legs
      st    <- shoot(lap, draw$orders$aim[, at])
      clock <- clock + st$sec
      checkpoints <- c(checkpoints, list(
        checkpoint("SHOOT", paste0("Shoot ", lap, " (", fmt$shoots[lap], ")"),
                   st$sec, st$misses, aim = st$aim, times = st$times, hits = st$hits, x = st$x, y = st$y)
      ))
    }
  }

  bind_rows(checkpoints, .id = "checkpoint_index") |>
    mutate(checkpoint_index = as.integer(checkpoint_index)) |>
    arrange(athlete, checkpoint_index) |>
    mutate(
      fullName     = draw$athletes$fullName[athlete],
      nation       = draw$athletes$nation[athlete],
      gender       = draw$athletes$gender[athlete],
      start_offset = offsets[athlete],
      t_end        = start_offset + ave(segment_seconds, athlete, FUN = cumsum),
      t_start      = t_end - segment_seconds,
      is_finish    = checkpoint_index == max(checkpoint_index)
    ) |>
    select(-athlete)
}

# ---- Whole races -------------------------------------------------------------

# Legs at the start of the next turn, for athletes with this much left after their last
turn_legs <- function(left) 1 - (1 - left) * (1 - TURN_RECOVER)

# Work out all events of a race. `engine`: list(draws, wind, snow, offsets, first_wins), one draw per relay
# leg and a single one otherwise. It travels with the events for order_athlete().
build_race <- function(engine) {
  if (is.null(engine$draws[[1]])) return(tibble())
  if (!is_team_race(engine$draws[[1]]$race_type)) {
    events <- build_field(engine$draws[[1]], engine$offsets, engine)
  } else {
    # Each leg starts when the nation's previous one ends
    handover <- NULL
    passed   <- 0L         # checkpoints so far
    tired    <- numeric()  # legs left after their last turn, by athlete
    legs     <- vector("list", length(engine$draws))
    for (lg in seq_along(engine$draws)) {
      draw   <- engine$draws[[lg]]
      nation <- draw$athletes$nation
      fresh  <- turn_legs(coalesce(unname(tired[draw$athletes$fullName]), 1))
      ev     <- build_field(draw, if (lg == 1) rep(0, length(nation)) else unname(handover[nation]), engine, fresh)
      ends     <- ev[ev$is_finish, ]
      handover <- setNames(ends$t_end, ends$nation)
      tired[ends$fullName] <- ends$legs

      # Checkpoint numbers run on across the whole relay
      legs[[lg]] <- ev |>
        mutate(
          leg              = lg,
          checkpoint_index = passed + checkpoint_index,
          checkpoint_label = paste0("L", lg, " ", checkpoint_label)
        )
      passed <- max(legs[[lg]]$checkpoint_index)
    }
    events <- bind_rows(legs)
  }
  if (engine$first_wins) events <- pull_lapped(events)
  attr(events, "engine") <- engine
  events
}

# Run any race. `sprint_seed` (fullName, race_seconds) gives a pursuit its
# staggered start; without it a pursuit is run as an interval start. `coached`:
# the nation that gets its orders from the player. `weather`: see R/weather.R.
run_race <- function(df, race_type, roster, sprint_seed = NULL, coached = "", weather = NULL) {
  if (is_team_race(race_type)) {
    n_legs <- sum(relay_legs(race_type))
    roster <- roster |>
      arrange(team_order, leg) |>
      group_by(nation) |>
      filter(n() == n_legs) |>
      ungroup()
    draws <- if (race_type == "SMX") draw_turns(df, race_type, roster, coached)
             else lapply(seq_len(n_legs), \(lg) draw_field(df, race_type, roster$fullName[roster$leg == lg], coached))
    return(build_race(list(draws = draws, first_wins = TRUE, wind = draw_wind())))
  }

  roster  <- roster |> arrange(order) |> filter(fullName %in% df$fullName)
  offsets <- if (race_type == "PU" && !is.null(sprint_seed)) {
    secs <- sprint_seed$race_seconds[match(roster$fullName, sprint_seed$fullName)]
    secs - min(sprint_seed$race_seconds)
  } else if (is_mass_start(race_type)) {
    rep(0, nrow(roster))
  } else {
    (seq_len(nrow(roster)) - 1) * 30
  }
  line <- if (!is.null(weather)) map(weather[c("wind", "snow")], weather_line, nrow(roster), race_type)
  build_race(list(draws = list(draw_field(df, race_type, roster$fullName, coached)), wind = draw_wind(line$wind), snow = line$snow,
                  first_wins = is_mass_start(race_type) || race_type == "PU" && !is.null(sprint_seed),
                  offsets = offsets))
}

# Give an athlete orders at race time `now` and work the race out again. `orders`:
#   tactic           a name from TACTICS or FOLLOW, for the rest of the lap; FOLLOW also
#                    needs a `target` (athlete, or nation in relays)
#   shoot            shooting style, at the next shooting
#   click_x, click_y clicks on the sights, from the next shooting on
order_athlete <- function(events, name, orders, now, chain = TRUE) {
  engine <- attr(events, "engine")
  for (lg in seq_along(engine$draws)) {
    draw <- engine$draws[[lg]]
    i    <- match(name, draw$athletes$fullName)
    if (is.na(i)) next
    ev    <- events[events$fullName == name, ]
    if ("leg" %in% names(ev)) ev <- ev[ev$leg == lg, ]
    range <- ev[ev$checkpoint_type == "SHOOT", ]
    ski   <- ev[ev$checkpoint_type != "SHOOT", ]

    k <- which(range$t_start >= now)[1]
    if (!is.na(k)) {
      if (!is.null(orders$shoot)) draw$orders$shoot[i, k] <- orders$shoot
      for (what in intersect(names(orders), c("click_x", "click_y"))) {
        rest <- k:nrow(range)
        draw$orders[[what]][i, rest] <- draw$orders[[what]][i, rest] + orders[[what]]
      }
      orders$shoot <- NULL  # clicks stay on the rifle, the rest is for this turn only
    }

    part <- which(ski$t_end > now)[1]
    if (!is.null(orders$tactic) && !is.na(part)) {
      lap    <- ski$lap[part]
      plan   <- tactic_plan(events, ski, part:(LAP_PARTS * lap), orders$tactic, orders$target, now)
      gamble <- GAMBLES[[orders$tactic]]
      worked <- TRUE
      if (!is.null(gamble)) {
        fresh <- legs_at(events, now)[[name]] >= LEGS_LOW
        # Another draw for the last push than for an attack earlier in the lap
        luck  <- if (orders$tactic == "Attack") draw$luck[i, lap] else 1 - draw$luck[i, lap]
        worked <- luck <= gamble[[if (fresh) "fresh" else "heavy"]]
        if (!worked) plan$speed <- gamble[["fail"]]
      }
      rest <- plan$part
      done <- if (rest[1] == part) max(0, (now - ski$t_start[part]) / ski$segment_seconds[part]) else 0
      for (what in c("speed", "drain", "aim")) {
        before <- draw$orders[[what]][i, rest[1]]
        draw$orders[[what]][i, rest]    <- plan[[what]]
        draw$orders[[what]][i, rest[1]] <- done * before + (1 - done) * plan[[what]][1]
      }
      # For the live feed (how it went shows at the end of the lap), and for the call that
      # follows after the first split if the pace is too much for them. One a lap.
      end   <- ski$checkpoint_index[part] + LAP_PARTS - ski$part[part]
      hurts <- orders$tactic %in% c("Stay with", "Catch") && any(plan$need[-1] > STRAIN)
      engine$moves <- bind_rows(filter(engine$moves %||% tibble(name = character(), k = integer()), !(name == !!name & k == end)), tibble(
        name = name, tactic = orders$tactic, target = orders$target %||% "", label = orders$label %||% orders$tactic,
        k = end, worked = worked, strain = if (hurts) ski$checkpoint_index[part] else NA_integer_))
      orders$tactic <- NULL
    }
    engine$draws[[lg]] <- draw
  }
  events <- build_race(engine)
  # Teammates who follow this one go along with the new pace
  if (chain && nrow(events) && NROW(engine$moves)) {
    me   <- race_ids(events)[match(name, events$fullName)]
    with <- filter(engine$moves, target == me, name != !!name, tactic %in% names(FOLLOW),
                   map2_lgl(name, k, \(n, k) any(events$fullName == n & events$checkpoint_index == k & events$t_end > now)))
    for (i in seq_len(nrow(with))) {
      events <- order_athlete(events, with$name[i], as.list(with[i, c("tactic", "target", "label")]), now, chain = FALSE)
    }
  }
  events
}

# The five prone shots an athlete of the player zeroes with before the start, in the
# first wind: where they land and whether they hit.
zero_shots <- function(engine, name) {
  draw   <- detect(engine$draws, \(d) name %in% d$athletes$fullName)
  i      <- match(name, draw$athletes$fullName)
  p_miss <- clamp((1 - draw$stages[[1]]$p_hit[i]) * COACHED_MISSES, 0.01, 0.95)
  spread <- sqrt(log(1 - draw$zero_luck[i, ]) / log(p_miss))
  x      <- spread * cos(draw$zero_turn[i, ]) + draw$sight_x[i, 1]
  y      <- spread * sin(draw$zero_turn[i, ]) + draw$sight_y[i, 1]
  list(x = x, y = y, hits = x^2 + y^2 < 1)
}

# Legs left (0-1) at race time `t`, by athlete.
legs_at <- function(events, t) {
  ev     <- events[events$t_start <= t, ]
  part   <- pmin(1, (t - ev$t_start) / ev$segment_seconds)
  last   <- !duplicated(ev$fullName, fromLast = TRUE)
  setNames((ev$legs_from + part * (ev$legs - ev$legs_from))[last], ev$fullName[last])
}

# An athlete's legs now, what is to spare on top of a steady race to the finish, and how
# they say it.
FEELINGS <- list(
  empty  = c("These legs won't last", "I'm struggling", "I'm just hanging on"),
  heavy  = c("Legs are a bit heavy", "Not my best legs today", "I need to be careful"),
  okay   = c("Feeling okay", "Legs are fine", "All under control"),
  strong = c("I've got more in me", "I feel great", "Legs are flying")
)
athlete_feeling <- function(events, name, t) {
  ski   <- events[events$fullName == name & events$checkpoint_type != "SHOOT", ]
  now   <- c(which(ski$t_end > t), nrow(ski))[1]
  turn  <- if ("leg" %in% names(ski)) ski$leg else rep(1L, nrow(ski))
  draw  <- attr(events, "engine")$draws[[turn[now]]]
  i     <- match(name, draw$athletes$fullName)
  spend <- \(parts) draw$legs_used[i] * sum(parts) / (LAP_PARTS * draw$legs_over)
  legs  <- legs_at(events, t)[[name]]
  left  <- legs - spend(ski$t_end > t & turn == turn[now])
  for (later in setdiff(turn[now:nrow(ski)], turn[now])) left <- turn_legs(left) - spend(turn == later)
  level <- names(FEELINGS)[findInterval(left, c(-Inf, 0.15, 0.28, 0.45))]
  list(level = level, text = FEELINGS[[level]][(nchar(name) + ski$lap[now]) %% 3 + 1], legs = legs, spare = left - LEGS_KEEP)
}
