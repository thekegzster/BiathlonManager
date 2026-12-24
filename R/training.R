# Career development. Every athlete in the world, on the player's team or not, has:
#   - a baseline: small changes to their ratings that build up over the season,
#     driven by age, training and results
#   - form in each skill, in rating points: moves week to week and drops when ill
#   - energy (0-100): spent on training and racing, restored by rest
#   - now and then an illness or injury
# Nothing here is explained on screen; players find out by playing. Rival coaches
# pick their athletes' training with rival_plans().

SKILLS <- c("ski", "prone", "stand")

TRAINING_PLANS <- list(
  ski   = list(label = "Ski",   energy = -12),
  prone = list(label = "Prone", energy = -8),
  stand = list(label = "Stand", energy = -8),
  rest  = list(label = "Rest",  energy = 30)
)
RACE_ENERGY  <- -4
TIRED_BELOW  <- 60    # at or above this, athletes race at full speed
MAX_SLOWDOWN <- 0.04  # share of ski speed lost at zero energy
MAX_FORM     <- 6

# What one rating point is worth, measured from the athlete data
SPEED_PER_POINT <- 0.0025  # share of ski speed
HIT_PER_POINT   <- 0.005   # hit probability
OVR_WEIGHTS     <- c(ski = 0.77, prone = 0.17, stand = 0.17)

# Chance per athlete per week, before tiredness
P_ILLNESS <- 0.040
P_INJURY  <- 0.013

# level: 1 = barely noticeable, 2 = clearly slower, 3 = can't race.
# `cost` is in rating points on race day.
SETBACKS <- tribble(
  ~kind,     ~level, ~chance, ~cost, ~min_weeks, ~max_weeks, ~names,
  "illness", 1L,     0.66,    2,     1,          1,          c("Cold", "Sore throat"),
  "illness", 2L,     0.26,    7,     1,          2,          c("Flu", "Stomach bug"),
  "illness", 3L,     0.08,    0,     2,          3,          c("Chest infection", "High fever"),
  "injury",  1L,     0.50,    2,     1,          2,          c("Sore back", "Sore knee"),
  "injury",  2L,     0.30,    7,     2,          3,          c("Calf strain", "Shoulder strain"),
  "injury",  3L,     0.20,    0,     3,          5,          c("Stress fracture", "Torn muscle")
)

clamp <- function(x, low, high) max(low, min(high, x))
limit_form <- function(form) pmin(pmax(form, -MAX_FORM), MAX_FORM)  # keeps names

# ---- Reading an athlete's state ----------------------------------------------

# Every athlete assigned to a squad, optionally for one gender ("M" / "W").
squad_names <- function(state, genders = c("M", "W")) {
  nms <- unlist(state$roster$assignments[genders], use.names = FALSE)
  unique(nms[nzchar(nms)])
}

get_dev <- function(state, name) {
  d <- state$athlete_development[[name]]
  if (!is.null(d$form) && length(d$form) == 3) return(d)

  # New athlete, or a save from an earlier training system
  shooting <- d$acc_gain %||% (50 * max(d$prone_bonus %||% 0, d$stand_bonus %||% 0))
  list(
    base    = c(ski = min(3, d$ski_gain %||% d$ski_bonus %||% 0),
                prone = min(3, shooting), stand = min(3, shooting)),
    form    = c(ski = 0, prone = 0, stand = 0),
    energy  = d$energy %||% round(100 * (1 - (d$fatigue %||% 0))),
    setback = NULL  # list(name, level, cost, weeks)
  )
}

is_out <- function(dev) !is.null(dev$setback) && dev$setback$level == 3

# This week's plan; rest unless the player chose something.
get_plan <- function(state, name) {
  plan <- state$training$assignments[[name]] %||% "rest"
  if (is_out(get_dev(state, name)) || !plan %in% names(TRAINING_PLANS)) "rest" else plan
}

# Current ratings and condition for a table of athletes.
current_athletes <- function(athletes, state) {
  devs <- lapply(athletes$fullName, get_dev, state = state)
  pull <- function(part, skill) map_dbl(devs, \(d) d[[part]][[skill]])
  pool <- athlete_pool(state)
  data <- pool[match(athletes$fullName, pool$fullName), ]
  gain <- setNames(lapply(SKILLS, pull, part = "base"), SKILLS)
  top  <- function(x) pmin(99, x)

  athletes |> mutate(
    age                   = data$age,
    ski_rating            = top(data$ski_rating + gain$ski),
    prone_rating          = top(data$prone_rating + gain$prone),
    stand_rating          = top(data$stand_rating + gain$stand),
    shoot_accuracy_rating = top(data$shoot_accuracy_rating + (gain$prone + gain$stand) / 2),
    overall_rating        = top(data$overall_rating + OVR_WEIGHTS[["ski"]] * gain$ski +
                                  OVR_WEIGHTS[["prone"]] * gain$prone + OVR_WEIGHTS[["stand"]] * gain$stand),
    ski_form   = pull("form", "ski"),
    prone_form = pull("form", "prone"),
    stand_form = pull("form", "stand"),
    form       = (ski_form * 2 + prone_form + stand_form) / 4,
    energy     = map_dbl(devs, "energy"),
    setback    = map(devs, "setback"),
    out        = map_lgl(devs, is_out)
  )
}

# What the ratings mean on the track right now, form aside: share of athletes of the
# same gender this one out-skis (1-99), and hit rates prone and standing.
real_stats <- function(state, name) {
  pool <- athlete_pool(state)
  pool <- pool[pool$gender == pool$gender[pool$fullName == name], ]
  gain <- map_dbl(pool$fullName, \(n) get_dev(state, n)$base[["ski"]])
  me   <- match(name, pool$fullName)
  base <- get_dev(state, name)$base
  speed <- pool$skiSpeedKPH * (1 + gain * SPEED_PER_POINT)
  list(
    ski_percentile = clamp(round(100 * mean(speed <= speed[me], na.rm = TRUE)), 1, 99),
    prone = clamp(pool$prone[me] + base[["prone"]] * HIT_PER_POINT, 0, 1),
    stand = clamp(pool$stand[me] + base[["stand"]] * HIT_PER_POINT, 0, 1)
  )
}

# ---- Weekly progress ---------------------------------------------------------

# Average rating points gained from one session: the young learn fastest, and
# there is less left to gain near the top.
session_gain <- function(age, rating) {
  by_age <- approx(c(18, 22, 26, 30, 34, 38), c(0.38, 0.30, 0.18, 0.08, 0.03, 0.01), age, rule = 2)$y
  by_age * clamp((99 - rating) / 25, 0.15, 1.2)
}

# Rating points gained or lost per week just from getting older. Shooting holds
# up better than skiing.
age_drift <- function(age, skill) {
  drift <- approx(c(18, 24, 28, 32, 36, 40), c(0.09, 0.05, 0.01, -0.03, -0.09, -0.15), age, rule = 2)$y
  if (skill != "ski" && drift < 0) drift / 3 else drift
}

# 0 when rested, 1 when completely empty
tiredness <- function(energy) max(0, TIRED_BELOW - energy) / TIRED_BELOW

# A new setback, or NULL. Tired athletes are up to three times as likely to get one.
# `medical`: levels of the medical team above average.
roll_setback <- function(energy, medical = 0) {
  risk <- (1 + 2 * tiredness(energy)) * (1 - MEDICAL_RISK * medical)
  roll <- runif(1)
  kind <- if (roll < P_ILLNESS * risk) "illness" else if (roll < (P_ILLNESS + P_INJURY) * risk) "injury"
  if (is.null(kind)) return(NULL)

  options <- SETBACKS[SETBACKS$kind == kind, ]
  s <- options[sample.int(nrow(options), 1, prob = options$chance), ]
  list(name = sample(s$names[[1]], 1), level = s$level, cost = s$cost,
       weeks = s$min_weeks + sample.int(s$max_weeks - s$min_weeks + 1, 1) - 1)
}

# One week for one athlete. `ratings`: their age and current ratings. `team`: levels
# of their nation's departments (R/budget.R).
develop_athlete <- function(dev, plan, ratings, team = average_team()) {
  team <- team - AVERAGE_LEVEL
  age <- coalesce(ratings$age, 27)  # a few birth years are unknown
  ill <- !is.null(dev$setback)

  for (skill in SKILLS) {
    trained <- plan == skill
    change  <- age_drift(age, skill) + rnorm(1, 0, 0.04)
    # Most sessions give a little, a few click; tired athletes gain less
    if (trained && !ill) {
      gain   <- session_gain(age, ratings[[paste0(skill, "_rating")]])
      change <- change + rexp(1) * gain * (1 - 0.7 * tiredness(dev$energy)) * (ratings$talent %||% 1) *
        (1 + COACH_GAIN * team[[if (skill == "ski") "ski_coach" else "shooting_coach"]])
    }
    dev$base[[skill]] <- dev$base[[skill]] + change

    form <- dev$form[[skill]] * 0.8 + rnorm(1, 0, 0.6) - 1.5 * tiredness(dev$energy)
    if (trained) form <- form + rnorm(1, 1.4, 1.2)
    if (ill)     form <- form - dev$setback$level * 0.7
    dev$form[[skill]] <- limit_form(form)
  }

  dev$energy <- clamp(dev$energy + TRAINING_PLANS[[plan]]$energy, 0, 100)

  if (ill) {
    # Training through it can make it drag on; rest sometimes clears it early
    lucky <- runif(1)
    weeks <- dev$setback$weeks - 1
    if (plan == "rest" && lucky < 0.2 + 0.1 * team[["medical"]]) weeks <- weeks - 1
    if (plan != "rest" && lucky < 0.4) weeks <- weeks + 1
    dev$setback$weeks <- weeks
    if (weeks <= 0) dev["setback"] <- list(NULL)
  } else {
    dev["setback"] <- list(roll_setback(dev$energy, team[["medical"]]))
  }
  dev
}

# What rival coaches choose: rest when ill or low on energy, otherwise train,
# skiing most often and the weaker shooting position more than the other. Medal
# contenders rest before the championships, then sharpen their form.
# `to_champs`: weeks from the next races to the championships.
rival_plans <- function(athletes, nations = nation_scores, to_champs = NA) {
  n        <- nrow(athletes)
  rest_below <- runif(n, 55, 85)
  if (to_champs %in% -1:2) {
    rest_below[is_contender(athletes, nations)] <- if (to_champs > 0) 85 else 72
  }
  resting  <- !map_lgl(athletes$setback, is.null) | athletes$energy < rest_below
  shooting <- if_else(runif(n) < 0.65, athletes$prone_rating < athletes$stand_rating,
                      athletes$prone_rating >= athletes$stand_rating)
  case_when(resting ~ "rest", runif(n) < 0.45 ~ "ski", shooting ~ "prone", TRUE ~ "stand")
}

# Advance every athlete by one week. `rivals_only` leaves the player's team alone.
apply_training_week <- function(state, rivals_only = FALSE) {
  mine     <- squad_names(state)
  athletes <- current_athletes(athlete_pool(state), state)
  if (rivals_only) athletes <- filter(athletes, nation != norm_code(state$roster$nation))
  plans    <- rival_plans(athletes, nation_pool(state), weeks_to_champs(state, (state$time$week %||% 0L) + 1L))
  own      <- which(athletes$fullName %in% mine)
  plans[own] <- map_chr(athletes$fullName[own], get_plan, state = state)

  teams <- map(set_names(unique(athletes$nation)), \(n) team_levels(state, n))

  # Plain lists: picking table rows one by one is slow
  ratings <- transpose(select(athletes, age, any_of("talent"), ends_with("_rating")))
  state$athlete_development[athletes$fullName] <- lapply(seq_along(plans), function(i) {
    develop_athlete(get_dev(state, athletes$fullName[i]), plans[i], ratings[[i]], teams[[athletes$nation[i]]])
  })
  state
}

# Saves from before rivals developed: let them catch up with the season so far.
ensure_rivals <- function(state) {
  nation <- norm_code(state$roster$nation)
  pool   <- athlete_pool(state)
  rivals <- pool$fullName[pool$nation != nation]
  if (!nzchar(nation) || any(rivals %in% names(state$athlete_development))) return(state)
  for (week in seq_len(state$time$week %||% 0)) state <- apply_training_week(state, rivals_only = TRUE)
  state
}

# Names of athletes with a setback they didn't have before, by setback.
new_setbacks <- function(before, after) {
  nms <- squad_names(after)
  hit <- nms[map_lgl(nms, \(n) is.null(get_dev(before, n)$setback) && !is.null(get_dev(after, n)$setback))]
  split(hit, map_chr(hit, \(n) get_dev(after, n)$setback$name))
}

# ---- Racing ------------------------------------------------------------------

# Everyone fit to race, for choosing teams. Tired, ill and out-of-form athletes
# look weaker to their coach than their rating says.
available_athletes <- function(state) {
  current_athletes(athlete_pool(state), state) |>
    filter(!out) |>
    mutate(overall_rating = overall_rating + form - 8 * map_dbl(energy, tiredness) -
             map_dbl(setback, \(s) if (is.null(s)) 0 else 1.5 * s$cost))
}

# Race field with every athlete at their current level.
apply_training_to_field <- function(df, state) {
  for (i in which(df$fullName %in% names(state$athlete_development))) {
    d      <- get_dev(state, df$fullName[i])
    # Racing while ill usually costs something, but now and then it doesn't
    cost   <- if (is.null(d$setback) || runif(1) < 0.25) 0 else d$setback$cost * runif(1, 0.5, 1.3)
    points <- d$base + d$form - cost * c(1, 0.5, 0.5)
    df$skiSpeedKPH[i] <- df$skiSpeedKPH[i] * (1 + points[["ski"]] * SPEED_PER_POINT) *
      (1 - tiredness(d$energy) * MAX_SLOWDOWN)
    df$prone[i] <- clamp(df$prone[i] + points[["prone"]] * HIT_PER_POINT, 0, 1)
    df$stand[i] <- clamp(df$stand[i] + points[["stand"]] * HIT_PER_POINT, 0, 1)
  }
  df
}

# What a race does to the athletes who started it: it costs energy, a
# result better or worse than their rating moves form and baseline, and racing
# through illness can make it worse.
apply_race_effects <- function(state, results, starters) {
  surprise <- numeric()
  if ("fullName" %in% names(results)) {
    pool     <- athlete_pool(state)
    overall  <- coalesce(pool$overall_rating[match(results$fullName, pool$fullName)], 60)
    expected <- rank(-overall, ties.method = "average")
    surprise <- setNames((expected - results$rank) / nrow(results), results$fullName)
  }

  for (name in starters) {
    dev <- get_dev(state, name)
    dev$energy <- clamp(dev$energy + RACE_ENERGY, 0, 100)

    s <- if (name %in% names(surprise)) surprise[[name]] else 0
    dev$base <- dev$base + clamp(s * 0.2, -0.1, 0.1)
    dev$form <- limit_form(dev$form + clamp(s * 2, -0.8, 0.8))

    if (!is.null(dev$setback) && runif(1) < 0.65) {
      dev$form <- limit_form(dev$form - runif(1, 0.3, 1.2))
      if (runif(1) < 0.35) dev$setback$weeks <- dev$setback$weeks + 1
    }
    state$athlete_development[[name]] <- dev
  }
  state
}

# ---- Display -----------------------------------------------------------------

energy_color <- function(energy) {
  if (energy >= TIRED_BELOW) "var(--green)" else if (energy >= TIRED_BELOW / 2) "var(--yellow)" else "var(--red)"
}

# Arrow for current form; nothing when it's normal
form_arrow <- function(form) {
  arrow <- if (abs(form) < 1.2) return(NULL) else if (form > 0) "\u25b2" else "\u25bc"
  if (abs(form) >= 3.5) arrow <- strrep(arrow, 2)
  tags$span(class = paste0("form-arrow form-arrow--", if (form > 0) "up" else "down"), arrow)
}

# e.g. "Flu 2w"; NULL when healthy
setback_chip <- function(setback) {
  if (is.null(setback)) return(NULL)
  tags$span(class = paste0("setback setback--", setback$level), paste0(setback$name, " ", setback$weeks, "w"))
}
