# Career saves, athlete development and training.

# --- Path helpers ------------------------------------------------------------

career_save_dir <- function() {
  dir <- file.path(path.expand("~"), "BiathlonManager", "career_saves")
  if (!dir.exists(dir)) dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  dir
}

sanitize_save_name <- function(x) {
  x <- trimws(x)
  # keep letters, numbers, space, underscore, dash
  x <- gsub("[^A-Za-z0-9 _-]", "", x)
  x <- gsub("\\s+", " ", x)
  x
}

career_save_path <- function(save_name) {
  file.path(career_save_dir(), paste0(save_name, ".rds"))
}

delete_career_state <- function(save_name) {
  save_name <- sanitize_save_name(save_name)
  path <- career_save_path(save_name)
  if (!file.exists(path)) return(FALSE)
  ok <- file.remove(path)
  isTRUE(ok)
}

# --- Listing ----------------------------------------------------------------

list_career_saves <- function() {
  dir <- career_save_dir()
  files <- list.files(dir, pattern = "\\.rds$", full.names = TRUE)
  if (length(files) == 0) {
    return(tibble::tibble(
      save_name = character(),
      path = character(),
      modified = as.POSIXct(character())
    ))
  }

  info <- file.info(files)
  tibble::tibble(
    save_name = sub("\\.rds$", "", basename(files)),
    path = files,
    modified = info$mtime
  ) |>
    dplyr::arrange(dplyr::desc(modified))
}

# --- Default career state ----------------------------------------------------

default_career_state <- function(player_name, save_name) {
  list(
    meta = list(
      save_name    = save_name,
      player_name  = player_name,
      created_at   = Sys.time(),
      last_saved_at = Sys.time(),
      version      = 2L
    ),
    progress = list(
      day    = 1L,
      season = 2026L
    ),
    roster = list(
      nation      = NULL,
      athletes    = tibble::tibble(),
      assignments = list(
        M = list(wc = character(), ibu = character()),
        W = list(wc = character(), ibu = character())
      )
    ),
    # Per-athlete form, fatigue, and cumulative training bonuses
    # Keys are fullName strings
    athlete_development = list(),

    # Training focus: list named by fullName -> volume / intensity / shooting / race_prep / recovery / rest
    training = list(
      assignments = list()
    ),

    history = list(
      races   = tibble::tibble(),
      results = list()   # list of named result tibbles keyed by race key
    )
  )
}

# ---- Development helpers ---------------------------------------------------

# Get (or create) development entry for an athlete.
# Athletes start low at Week 0 — the player must build them up.
get_dev <- function(state, name) {
  d <- state$athlete_development[[name]]
  if (is.null(d)) {
    d <- list(
      form               = 0.68,   # low starting form
      fitness            = 0.32,   # base fitness (needs building)
      fatigue            = 0.10,   # fresh at the start
      overtraining       = 0.00,   # no accumulated strain yet
      ski_bonus          = 0.00,
      prone_bonus        = 0.00,
      stand_bonus        = 0.00,
      status             = "healthy",
      injury_weeks_left  = 0L,
      illness_weeks_left = 0L
    )
  }
  # Backfill any missing fields for saves predating this system
  d$fitness            <- d$fitness            %||% 0.32
  d$overtraining       <- d$overtraining       %||% 0.00
  d$status             <- d$status             %||% "healthy"
  d$injury_weeks_left  <- as.integer(d$injury_weeks_left  %||% 0L)
  d$illness_weeks_left <- as.integer(d$illness_weeks_left %||% 0L)
  # Migrate old form values that started at 1.0
  if (!is.null(d$form) && d$form >= 0.99 && (d$fitness %||% 0) <= 0.32) d$form <- 0.68
  d$training_log <- d$training_log %||% list()       # list of weekly snapshots
  d
}

# Apply one week of training to every assigned athlete.
# Returns updated state; injury/illness notifications stored in
# state$training$week_messages for the server to display.
apply_training_week <- function(state) {
  assignments <- state$training$assignments %||% list()

  # Focuses that accumulate hard load and overtraining risk
  hard_focuses <- c("volume", "intensity")

  # Per-focus weekly deltas
  # fitness   : 0-1, determines form ceiling
  # fatigue   : 0-1, suppresses form
  # overtraining : 0-1, drives injury/illness probability
  focus_effects <- list(
    volume    = list(fitness_delta =  0.070, fatigue_delta =  0.120,
                     overtraining_delta =  0.050, ski_bonus = 0.15),
    intensity = list(fitness_delta =  0.040, fatigue_delta =  0.100,
                     overtraining_delta =  0.080, ski_bonus = 0.25),
    shooting  = list(prone_bonus = 0.006, stand_bonus = 0.006,
                     fatigue_delta =  0.030, overtraining_delta =  0.010),
    race_prep = list(fitness_delta = -0.015, fatigue_delta = -0.070,
                     overtraining_delta = -0.040, ski_bonus = 0.08),
    recovery  = list(fitness_delta = -0.030, fatigue_delta = -0.140,
                     overtraining_delta = -0.080),
    rest      = list(fitness_delta = -0.050, fatigue_delta = -0.180,
                     overtraining_delta = -0.120)
  )

  week_messages <- list()

  compute_form <- function(fitness, fatigue, ill_penalty = 0) {
    target <- 0.60 + (fitness * 0.60) - (fatigue * 0.50) - ill_penalty
    max(0.55, min(1.20, target))
  }

  apply_focus_deltas <- function(dev, fx) {
    dev$ski_bonus    <- (dev$ski_bonus   %||% 0) + (fx$ski_bonus   %||% 0)
    dev$prone_bonus  <- (dev$prone_bonus %||% 0) + (fx$prone_bonus %||% 0)
    dev$stand_bonus  <- (dev$stand_bonus %||% 0) + (fx$stand_bonus %||% 0)
    dev$fitness      <- max(0.0, min(1.0, (dev$fitness      %||% 0.32) + (fx$fitness_delta      %||% 0)))
    dev$fatigue      <- max(0.0, min(1.0, (dev$fatigue      %||% 0.10) + (fx$fatigue_delta      %||% 0)))
    dev$overtraining <- max(0.0, min(1.0, (dev$overtraining %||% 0.00) + (fx$overtraining_delta %||% 0)))
    dev
  }

  for (nm in names(assignments)) {
    dev <- get_dev(state, nm)

    # Injured: forced rest, countdown
    if (identical(dev$status, "injured")) {
      dev$injury_weeks_left <- max(0L, dev$injury_weeks_left - 1L)
      dev <- apply_focus_deltas(dev, focus_effects[["rest"]])
      form_target <- compute_form(dev$fitness, dev$fatigue)
      dev$form <- max(0.55, min(1.20, (dev$form %||% 0.68) + (form_target - (dev$form %||% 0.68)) * 0.30))
      if (dev$injury_weeks_left <= 0L) {
        dev$status <- "healthy"
        week_messages[[length(week_messages) + 1]] <- list(
          name = nm, type = "recovery",
          msg  = paste0(nm, " has recovered from injury and can train again.")
        )
      }
      state$athlete_development[[nm]] <- dev
      next
    }

    # Ill: reduced capacity, countdown
    if (identical(dev$status, "ill")) {
      dev$illness_weeks_left <- max(0L, dev$illness_weeks_left - 1L)
      dev <- apply_focus_deltas(dev, focus_effects[["recovery"]])
      form_target <- compute_form(dev$fitness, dev$fatigue, ill_penalty = 0.08)
      dev$form <- max(0.55, min(1.20, (dev$form %||% 0.68) + (form_target - (dev$form %||% 0.68)) * 0.30))
      if (dev$illness_weeks_left <= 0L) {
        dev$status <- "healthy"
        week_messages[[length(week_messages) + 1]] <- list(
          name = nm, type = "recovery",
          msg  = paste0(nm, " has recovered from illness.")
        )
      }
      state$athlete_development[[nm]] <- dev
      next
    }

    # Healthy: apply chosen focus
    focus <- assignments[[nm]] %||% "race_prep"
    arch  <- dev$archetype %||% "allrounder"
    fx    <- focus_effects[[focus]] %||% focus_effects[["race_prep"]]
    fx    <- apply_arch_mults(fx, focus, arch)
    dev   <- apply_focus_deltas(dev, fx)

    # Overtraining decays naturally when not pushing hard
    if (!focus %in% hard_focuses) {
      dev$overtraining <- max(0.0, dev$overtraining * 0.85)
    }

    # Form converges 30% toward its target each week
    form_target <- compute_form(dev$fitness, dev$fatigue)
    dev$form <- max(0.55, min(1.20, (dev$form %||% 0.68) + (form_target - (dev$form %||% 0.68)) * 0.30))

    # Training log (keep last 8 weeks)
    log_entry <- list(
      focus   = focus,
      form    = round(dev$form * 100),
      fitness = round(dev$fitness * 100),
      fatigue = round(dev$fatigue * 100)
    )
    dev$training_log <- head(c(list(log_entry), dev$training_log), 8)

    # Objectives progress
    dev$objectives <- update_objectives_progress(dev$objectives, dev, current_wc_round(state))

    # Injury / Illness probability roll
    ot  <- dev$overtraining
    fat <- dev$fatigue

    p_injury  <- max(0, 0.010 + ot * 0.14 + max(0, fat - 0.70) * 0.10 + if (ot > 0.5) 0.06 else 0)
    p_illness <- max(0, 0.008 + ot * 0.09 + max(0, fat - 0.65) * 0.06)

    if (runif(1) < p_injury) {
      # Higher overtraining shifts severity toward serious
      sev_roll <- runif(1) + ot * 0.30
      severity <- if (sev_roll < 0.45) 1L else if (sev_roll < 0.80) 2L else sample(3L:4L, 1L)
      dev$status            <- "injured"
      dev$injury_weeks_left <- severity
      label <- c("mild", "moderate", "severe", "serious")[min(severity, 4L)]
      week_messages[[length(week_messages) + 1]] <- list(
        name = nm, type = "injury",
        msg  = paste0(nm, " has picked up a ", label, " injury! Out for ", severity, " week(s).")
      )
    } else if (runif(1) < p_illness) {
      dur <- sample(1L:2L, 1L)
      dev$status             <- "ill"
      dev$illness_weeks_left <- dur
      week_messages[[length(week_messages) + 1]] <- list(
        name = nm, type = "illness",
        msg  = paste0(nm, " has fallen ill and will be at reduced capacity for ", dur, " week(s).")
      )
    }

    state$athlete_development[[nm]] <- dev
  }

  state$training$week_messages <- week_messages
  state
}

# Current World Cup round: the highest round with at least one race completed.
current_wc_round <- function(state) {
  rounds <- suppressWarnings(as.integer(names(state$calendar$progress[["World Cup"]])))
  max(0L, rounds, na.rm = TRUE)
}

# Every athlete assigned to a squad, optionally for one gender ("M" / "W").
squad_names <- function(state, genders = c("M", "W")) {
  nms <- unlist(state$roster$assignments[genders], use.names = FALSE)
  unique(nms[nzchar(nms)])
}

# How strongly training shows up on race day. AI athletes always race at their
# baseline ratings, so these are deliberately small.
TRAINING_EFFECT <- list(
  neutral_form   = 0.80,   # form at which an athlete skis at their base speed
  form_weight    = 0.08,   # ski speed change per 1.0 of form (about -2% to +3%)
  ski_weight     = 0.0025, # ski speed change per 1.0 of ski bonus
  max_ski_gain   = 0.01,   # cap on the ski bonus (+1% speed)
  shoot_weight   = 0.5,    # hit probability gained per 1.0 of shooting bonus
  max_shoot_gain = 0.04    # cap on the shooting bonus (+4 points of accuracy)
)

# Apply form, illness and training bonuses to the player's athletes in a field.
apply_training_to_field <- function(df, state) {
  fx   <- TRAINING_EFFECT
  devs <- state$athlete_development %||% list()

  for (i in which(df$fullName %in% names(devs))) {
    d    <- devs[[df$fullName[i]]]
    form <- (d$form %||% 0.68) - if (identical(d$status, "ill")) 0.06 else 0
    form <- max(0.55, min(1.20, form))

    ski_gain <- min(fx$max_ski_gain, (d$ski_bonus %||% 0) * fx$ski_weight)
    df$skiSpeedKPH[i] <- df$skiSpeedKPH[i] *
      (1 + (form - fx$neutral_form) * fx$form_weight + ski_gain)

    shoot_gain <- function(bonus) min(fx$max_shoot_gain, (bonus %||% 0) * fx$shoot_weight)
    df$prone[i] <- min(1, df$prone[i] + shoot_gain(d$prone_bonus))
    df$stand[i] <- min(1, df$stand[i] + shoot_gain(d$stand_bonus))
  }
  df
}

# --- Save / Load -------------------------------------------------------------

save_career_state <- function(state) {
  stopifnot(is.list(state), !is.null(state$meta$save_name))
  state$meta$last_saved_at <- Sys.time()
  path <- career_save_path(state$meta$save_name)
  saveRDS(state, path)
  invisible(path)
}

load_career_state <- function(save_name) {
  save_name <- sanitize_save_name(save_name)
  path <- career_save_path(save_name)
  if (!file.exists(path)) stop("Save file not found.")
  readRDS(path)
}

# ---- Archetypes ---------------------------------------------------------------

ARCHETYPE_INFO <- list(
  sprinter = list(
    label = "Sprinter", icon = "\u26a1",
    color = "#e05c5c",
    desc  = "Explosive skier. Intensity and race prep yield big gains. Higher overtraining risk.",
    strong = c("intensity", "race_prep")
  ),
  marksman = list(
    label = "Marksman", icon = "\ud83c\udfaf",
    color = "#5c9ee0",
    desc  = "Precision shooter. Shooting practice is highly effective. Ski base harder to build.",
    strong = c("shooting")
  ),
  endurance = list(
    label = "Endurance", icon = "\u26f0\ufe0f",
    color = "#7ec87e",
    desc  = "Built for long efforts. Volume training is extra effective. Very resistant to overtraining.",
    strong = c("volume")
  ),
  racer = list(
    label = "Race Machine", icon = "\ud83c\udfc6",
    color = "#e8a838",
    desc  = "Peaks dramatically before races. Race prep is highly effective. Hard to predict off-peak.",
    strong = c("race_prep")
  ),
  allrounder = list(
    label = "All-Rounder", icon = "\u2b50",
    color = "#9b7fd4",
    desc  = "Consistent responder to all training types. No major weaknesses or strengths.",
    strong = character()
  )
)

# Per-focus multipliers per archetype. Named lists: ski_bonus, prone, stand, fitness, fatigue, ot
ARCHETYPE_MULTS <- list(
  sprinter = list(
    volume    = list(ski_bonus = 1.30, fitness = 1.10, fatigue = 1.10),
    intensity = list(ski_bonus = 1.70, fitness = 1.10, ot = 1.30, fatigue = 1.15),
    shooting  = list(prone = 0.70, stand = 0.70),
    race_prep = list(ski_bonus = 1.50, fatigue = 1.50),
    recovery  = list(),
    rest      = list()
  ),
  marksman = list(
    volume    = list(ski_bonus = 0.70, fitness = 0.85),
    intensity = list(ski_bonus = 0.80, ot = 1.15),
    shooting  = list(prone = 2.00, stand = 2.00, fatigue = 0.75),
    race_prep = list(),
    recovery  = list(fatigue = 1.10),
    rest      = list()
  ),
  endurance = list(
    volume    = list(fitness = 1.50, ski_bonus = 1.20, ot = 0.60, fatigue = 0.85),
    intensity = list(ot = 0.75, fitness = 1.10),
    shooting  = list(),
    race_prep = list(fatigue = 1.15),
    recovery  = list(fatigue = 1.30, ot = 1.20),
    rest      = list()
  ),
  racer = list(
    volume    = list(fitness = 0.90),
    intensity = list(ski_bonus = 1.10),
    shooting  = list(),
    race_prep = list(fatigue = 1.80, ski_bonus = 1.60),
    recovery  = list(),
    rest      = list()
  ),
  allrounder = list(
    volume = list(), intensity = list(), shooting = list(),
    race_prep = list(), recovery = list(), rest = list()
  )
)

assign_archetype <- function(ski_r, acc_r, speed_r, overall_r) {
  shoot_avg <- (acc_r + speed_r) / 2
  gap       <- ski_r - shoot_avg

  if (gap > 10)                  return("sprinter")
  if ((shoot_avg - ski_r) > 10)  return("marksman")
  if (overall_r >= 78)           return("racer")
  if (ski_r < 67)                return("endurance")
  return("allrounder")
}

apply_arch_mults <- function(fx, focus, archetype) {
  mults <- ARCHETYPE_MULTS[[archetype]][[focus]]
  if (!is.null(mults$ski_bonus)) fx$ski_bonus          <- (fx$ski_bonus          %||% 0) * mults$ski_bonus
  if (!is.null(mults$prone))     fx$prone_bonus         <- (fx$prone_bonus        %||% 0) * mults$prone
  if (!is.null(mults$stand))     fx$stand_bonus         <- (fx$stand_bonus        %||% 0) * mults$stand
  if (!is.null(mults$fitness))   fx$fitness_delta       <- (fx$fitness_delta      %||% 0) * mults$fitness
  if (!is.null(mults$fatigue))   fx$fatigue_delta       <- (fx$fatigue_delta      %||% 0) * mults$fatigue
  if (!is.null(mults$ot))        fx$overtraining_delta  <- (fx$overtraining_delta %||% 0) * mults$ot
  fx
}

generate_athlete_objectives <- function(archetype, race_calendar) {
  # Peak race: target round 6 or 7 (late mid-season)
  peak_round <- 6L
  peak_venue <- "target race"
  if (NROW(race_calendar) > 0) {
    rounds <- sort(unique(race_calendar$round))
    n <- length(rounds)
    peak_round <- if (n >= 6) rounds[ceiling(n * 0.65)] else rounds[max(1, n - 1)]
    vrow <- filter(race_calendar, round == peak_round, series == "World Cup")
    if (nrow(vrow) > 0) peak_venue <- vrow$venue[1]
  }

  # Skill goal: archetype weakness
  skill_goal <- if (archetype %in% c("sprinter", "racer", "allrounder")) {
    list(type = "shooting", target = 0.08,
         label = "Build shooting bonus to +8%")
  } else {
    list(type = "ski", target = 0.35,
         label = "Build ski speed bonus to +0.35")
  }

  list(
    peak = list(
      round  = as.integer(peak_round),
      venue  = peak_venue,
      label  = paste0("Peak form for Round ", peak_round, " \u2014 ", peak_venue),
      done   = FALSE
    ),
    skill = c(skill_goal, list(done = FALSE)),
    load = list(
      weeks_clean = 0L,
      target      = 6L,
      label       = "Maintain low overtraining load for 6 weeks",
      done        = FALSE
    )
  )
}

update_objectives_progress <- function(objectives, dev, current_round) {
  if (length(objectives) == 0) return(objectives)

  # Load: count weeks with low overtraining
  if (!objectives$load$done) {
    if (dev$overtraining < 0.30) objectives$load$weeks_clean <- objectives$load$weeks_clean + 1L
    objectives$load$done <- objectives$load$weeks_clean >= objectives$load$target
  }

  if (!objectives$skill$done) {
    bonus <- if (objectives$skill$type == "shooting") max(dev$prone_bonus, dev$stand_bonus) else dev$ski_bonus
    objectives$skill$done <- bonus >= objectives$skill$target
  }

  # Peak: form must reach 90% once the target round has arrived
  if (!objectives$peak$done && current_round >= objectives$peak$round) {
    objectives$peak$done <- dev$form >= 0.90
  }

  objectives
}
