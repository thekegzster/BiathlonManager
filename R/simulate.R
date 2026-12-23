# ==============================================================================
# Race simulation
# ==============================================================================

RANGE_EXIT_SEC  <- 5   # time to leave the range after the last shot
RELOAD_SEC      <- 6   # extra time per hand-loaded relay spare
FALLBACK_SHOT_S <- 2.5 # shot time when an athlete has no shooting data

# How much ski speed changes from race to race. Each athlete's own spread is scaled
# down, then capped: a few have extreme spreads from only a handful of races.
RACE_DAY_SCALE  <- 0.8
RACE_DAY_MAX_SD <- 0.6 # km/h

# Simulate every athlete in `names` over one race and return one row per
# athlete per checkpoint. `start_offsets_sec` lines up with `names`.
simulateFieldEvents <- function(df, race_type, names, start_offsets_sec) {
  rows    <- match(names, df$fullName)
  offsets <- as.numeric(start_offsets_sec)[!is.na(rows)]
  field   <- df[rows[!is.na(rows)], ]
  n       <- nrow(field)
  if (n == 0) return(tibble())

  fmt     <- getRaceDetails(race_type)
  n_laps  <- fmt$ski_laps
  n_shoot <- length(fmt$shoots)

  # ---- Skiing: one race-day speed per athlete, then lap-to-lap variation ----
  race_day_sd <- pmin(field$sdSkiSpeedKPH * RACE_DAY_SCALE, RACE_DAY_MAX_SD)
  race_speed  <- pmax(0.1, rnorm(n, field$skiSpeedKPH, race_day_sd))
  lap_speed   <- matrix(pmax(0.1, rnorm(n * n_laps, race_speed, 0.5)), nrow = n)
  lap_sec     <- unname(fmt$ski_km[field$gender]) / lap_speed * 3600

  # ---- Shooting: a [athlete x shot] matrix per stage; unused spares are NA ----
  shot_time <- function(mean, sd) {
    ok  <- !is.na(mean) & !is.na(sd) & sd > 0
    out <- rep(FALLBACK_SHOT_S, n)
    out[ok] <- pmax(0.3, rnorm(sum(ok), mean[ok], sd[ok]))
    out
  }

  stages <- lapply(fmt$shoots, function(stance) {
    avg   <- function(k) field[[paste0(stance, "_shot", k, "_avgSpeed")]]
    sdev  <- function(k) field[[paste0(stance, "_shot", k, "_sdSpeed")]]
    p_hit <- pmin(0.99, field[[stance]])
    shoot <- function() coalesce(runif(n) < p_hit, FALSE)

    times <- vapply(1:5, function(k) shot_time(avg(k), sdev(k)), numeric(n))
    hits  <- vapply(1:5, function(k) shoot(), logical(n))
    dim(times) <- dim(hits) <- c(n, 5L)
    missed <- 5L - as.integer(rowSums(hits))

    # Relay spares are only used while targets are still standing
    for (s in seq_len(fmt$relay_spares)) {
      needs  <- missed > 0L
      hit    <- shoot()
      times  <- cbind(times, ifelse(needs, shot_time(avg(5) + RELOAD_SEC, sdev(5)), NA))
      hits   <- cbind(hits,  ifelse(needs, hit, NA))
      missed <- missed - (needs & hit)
    }

    list(
      misses = missed,
      sec    = rowSums(times, na.rm = TRUE) + RANGE_EXIT_SEC + fmt$penalty * missed,
      times  = apply(times, 1, function(x) x[!is.na(x)], simplify = FALSE),
      hits   = apply(hits,  1, function(x) x[!is.na(x)], simplify = FALSE)
    )
  })

  # ---- Checkpoints: midpoint, lap and (while stages remain) shooting per lap ----
  no_shots <- vector("list", n)
  checkpoint <- function(type, label, sec, misses = NA_integer_, times = no_shots, hits = no_shots) {
    tibble(athlete = seq_len(n), checkpoint_type = type, checkpoint_label = label,
           segment_seconds = sec, misses = misses, shot_times = times, shot_hits = hits)
  }

  checkpoints <- list()
  for (lap in seq_len(n_laps)) {
    half <- lap_sec[, lap] / 2
    checkpoints <- c(checkpoints, list(
      checkpoint("SPLIT", paste0("Lap ", lap, " \u2014 Midpoint"), half),
      checkpoint("LAP",   paste0("Lap ", lap), half)
    ))
    if (lap <= n_shoot) {
      st <- stages[[lap]]
      checkpoints <- c(checkpoints, list(
        checkpoint("SHOOT", paste0("Shoot ", lap, " (", fmt$shoots[lap], ")"),
                   st$sec, st$misses, st$times, st$hits)
      ))
    }
  }

  bind_rows(checkpoints, .id = "checkpoint_index") |>
    mutate(checkpoint_index = as.integer(checkpoint_index)) |>
    arrange(athlete, checkpoint_index) |>
    mutate(
      fullName     = field$fullName[athlete],
      nation       = field$nation[athlete],
      gender       = field$gender[athlete],
      start_offset = offsets[athlete],
      t_end        = start_offset + ave(segment_seconds, athlete, FUN = cumsum),
      t_start      = t_end - segment_seconds,
      is_finish    = checkpoint_index == max(checkpoint_index)
    ) |>
    select(-athlete)
}

# Simulate a relay leg by leg; each leg starts when the nation's previous one ends.
simulateRelayFieldEvents <- function(df, roster, race_type) {
  n_legs <- sum(relay_legs(race_type))
  roster <- roster |>
    arrange(team_order, leg) |>
    group_by(nation) |>
    filter(n() == n_legs) |>
    ungroup()
  if (nrow(roster) == 0) return(tibble())

  handover <- setNames(rep(0, n_distinct(roster$nation)), unique(roster$nation))
  legs     <- vector("list", n_legs)

  for (lg in seq_len(n_legs)) {
    team <- roster[roster$leg == lg, ]
    ev   <- simulateFieldEvents(df, race_type, team$fullName, handover[team$nation])

    finish <- ev[ev$is_finish, ]
    handover[finish$nation] <- finish$t_end

    # Checkpoint numbers run on across the whole relay
    legs[[lg]] <- ev |>
      mutate(
        leg              = lg,
        checkpoint_index = (lg - 1L) * max(checkpoint_index) + checkpoint_index,
        checkpoint_label = paste0("L", lg, " ", checkpoint_label)
      )
  }
  bind_rows(legs)
}

# Run any race. `sprint_seed` (fullName, race_seconds) gives a pursuit its
# staggered start; without it a pursuit is run as an interval start.
run_race <- function(df, race_type, roster, sprint_seed = NULL) {
  if (is_team_race(race_type)) return(simulateRelayFieldEvents(df, roster, race_type))

  roster  <- arrange(roster, order)
  offsets <- if (race_type == "PU" && !is.null(sprint_seed)) {
    secs <- sprint_seed$race_seconds[match(roster$fullName, sprint_seed$fullName)]
    secs - min(sprint_seed$race_seconds)
  } else if (race_type %in% c("MS", "M6")) {
    rep(0, nrow(roster))
  } else {
    (seq_len(nrow(roster)) - 1) * 30
  }
  simulateFieldEvents(df, race_type, roster$fullName, offsets)
}
