# Season calendar: generation, and tracking which race is next.

ROUNDS <- 9L  # of the World Cup and of the IBU Cup

pick_one <- function(x) x[sample.int(length(x), 1)]

create_venue_schedules <- function(venue_details,
                                   n_events = ROUNDS,
                                   n_wrl_wc = ROUNDS - 1,
                                   forbidden_ibu_positions_wc = c(1, 2, ROUNDS),
                                   na_countries = c("USA", "CAN")) {

  vd <- venue_details
  vd$venue_id <- as.character(vd$venue_id)
  vd$level    <- as.character(vd$level)
  vd$country  <- as.character(vd$country)

  wrl_ids <- vd$venue_id[vd$level == "WRL"]
  ibu_ids <- vd$venue_id[vd$level == "IBU"]

  allowed_ibu_positions_wc <- setdiff(seq_len(n_events), forbidden_ibu_positions_wc)

  # -----------------------------
  # Helper: build ordered schedule with NA block constraint and optional fixed venue position
  # -----------------------------
  order_with_na_block <- function(selected_ids,
                                  fixed_pos = integer(0),
                                  fixed_id  = character(0)) {

    selected_ids <- as.character(selected_ids)

    # Identify North America venues among selected_ids
    sel_meta <- vd[match(selected_ids, vd$venue_id), c("venue_id", "country")]
    na_ids <- sel_meta$venue_id[sel_meta$country %in% na_countries]
    na_ids <- unique(as.character(na_ids))

    k <- length(na_ids)

    # If no NA venues, just handle fixed slot (if any) and randomize the rest
    if (k == 0) {
      out <- rep(NA_character_, n_events)
      remaining <- selected_ids

      if (length(fixed_pos) == 1 && length(fixed_id) == 1) {
        out[fixed_pos] <- fixed_id
        remaining <- setdiff(remaining, fixed_id)
      }

      n_empty <- sum(is.na(out))
      if (n_empty > 0L) {
        if (length(remaining) == 0L) remaining <- selected_ids
        out[is.na(out)] <- sample(remaining, n_empty,
                                  replace = (length(remaining) < n_empty))
      }
      return(out)
    }

    starts <- 1:(n_events - k + 1)
    valid_starts <- starts

    fixed_is_set <- (length(fixed_pos) == 1 && length(fixed_id) == 1)

    fixed_is_na <- FALSE
    if (fixed_is_set) fixed_is_na <- fixed_id %in% na_ids

    if (fixed_is_set && fixed_is_na) {
      # Block must include fixed_pos
      candidates <- valid_starts[fixed_pos >= valid_starts & fixed_pos <= (valid_starts + k - 1)]

      # If impossible, relax to any valid_starts that exist (or any starts)
      if (length(candidates) == 0) candidates <- valid_starts
      if (length(candidates) == 0) candidates <- starts

      block_start <- pick_one(candidates)

    } else {

      # Block must avoid putting NA at fixed_pos (if fixed venue is not NA)
      if (fixed_is_set) {
        valid_starts2 <- valid_starts[!(fixed_pos >= valid_starts & fixed_pos <= (valid_starts + k - 1))]
        # If that removes everything, fall back to the unfiltered valid_starts
        if (length(valid_starts2) > 0) valid_starts <- valid_starts2
      }

      if (length(valid_starts) == 0) valid_starts <- starts

      block_start <- pick_one(valid_starts)
    }

    block_pos <- block_start:(block_start + k - 1)

    # Build output with NA block placed
    out <- rep(NA_character_, n_events)

    # Place fixed venue if set
    remaining <- selected_ids
    if (fixed_is_set) {
      out[fixed_pos] <- fixed_id
      remaining <- setdiff(remaining, fixed_id)
    }

    # Fill NA block
    if (fixed_is_set && fixed_is_na) {
      # fixed_id must land at fixed_pos (already set), fill other NA slots with remaining NA ids
      other_na <- setdiff(na_ids, fixed_id)
      fill_pos <- setdiff(block_pos, fixed_pos)
      out[fill_pos] <- sample(other_na, length(fill_pos), replace = FALSE)
    } else {
      # no fixed NA, just permute NA venues into the block
      out[block_pos] <- sample(na_ids, k, replace = FALSE)
    }

    # Fill remaining positions with the remaining venues
    used      <- out[!is.na(out)]
    remaining <- setdiff(selected_ids, used)
    n_empty   <- sum(is.na(out))
    if (n_empty > 0L) {
      if (length(remaining) == 0L) {
        # Extreme fallback: reuse any selected venue to fill empties
        remaining <- selected_ids
      }
      out[is.na(out)] <- sample(remaining, n_empty,
                                replace = (length(remaining) < n_empty))
    }

    out
  }

  # -----------------------------
  # World Cup selection
  # -----------------------------
  wc_wrl <- sample(wrl_ids, n_wrl_wc, replace = FALSE)
  wc_ibu <- sample(ibu_ids, 1, replace = FALSE)
  wc_ibu_pos <- sample(allowed_ibu_positions_wc, 1)

  wc_selected <- c(wc_wrl, wc_ibu)
  wc_ids <- order_with_na_block(
    selected_ids = wc_selected,
    fixed_pos = wc_ibu_pos,
    fixed_id  = wc_ibu
  )

  world_cup <- merge(
    data.frame(round = seq_len(n_events), venue_id = wc_ids, series = "World Cup", stringsAsFactors = FALSE),
    vd,
    by = "venue_id",
    all.x = TRUE,
    sort = FALSE
  )
  world_cup <- world_cup[order(world_cup$round), c("series", "round", "venue_id", "name", "country", "level")]

  # -----------------------------
  # IBU Cup selection
  # -----------------------------
  remaining_wrl <- setdiff(wrl_ids, wc_wrl)  # all WRL not used in WC

  n_need_ibu_fill <- n_events - length(remaining_wrl)

  ibu_pool <- setdiff(ibu_ids, wc_ibu)

  if (n_need_ibu_fill < 0) n_need_ibu_fill <- 0

  if (length(ibu_pool) < n_need_ibu_fill) {
    # If there are not enough IBU-only venues, allow reusing IBU venues
    ibu_fill <- sample(ibu_pool, n_need_ibu_fill, replace = TRUE)
  } else {
    ibu_fill <- sample(ibu_pool, n_need_ibu_fill, replace = FALSE)
  }

  ibu_selected <- c(remaining_wrl, ibu_fill)

  ibu_ids_final <- order_with_na_block(
    selected_ids = ibu_selected
  )

  ibu_cup <- merge(
    data.frame(round = seq_len(n_events), venue_id = ibu_ids_final, series = "IBU Cup", stringsAsFactors = FALSE),
    vd,
    by = "venue_id",
    all.x = TRUE,
    sort = FALSE
  )
  ibu_cup <- ibu_cup[order(ibu_cup$round), c("series", "round", "venue_id", "name", "country", "level")]

  list(
    world_cup = world_cup,
    ibu_cup   = ibu_cup
  )
}

create_season_race_calendar <- function(venue_schedules,
                                        max_individual_outside_1 = 2L,
                                        max_mixedpkg_outside_1   = 2L,
                                        p_mixedpkg = 0.25,
                                        p_individual = 0.30,
                                        p_sprint_alone = 0.15) {
  wc <- venue_schedules$world_cup
  ic <- venue_schedules$ibu_cup

  # Canonical ordering within a venue (enforces SP before PU)
  canonical_order <- function(events, ms_type) {
    base <- c("SP", "PU", "IN", "RL", ms_type, "MX", "SMX")
    events <- unique(events)
    base[base %in% events]
  }

  # Build race rows for one venue-stop
  build_rows_for_stop <- function(stop_row, events, ms_type) {
    events <- canonical_order(events, ms_type)

    out <- list()
    k <- 0L

    add_race <- function(race_type, gender) {
      k <<- k + 1L
      out[[k]] <<- data.frame(
        series    = stop_row$series,
        round     = stop_row$round,
        venue_id  = stop_row$venue_id,
        venue     = stop_row$name,
        country   = stop_row$country,
        level     = stop_row$level,
        race_no   = k,
        race_type = race_type,
        gender    = gender,
        stringsAsFactors = FALSE
      )
    }

    for (ev in events) {
      if (ev %in% c("MX", "SMX")) {
        add_race(ev, "X")
      } else {
        add_race(ev, "M")
        add_race(ev, "W")
      }
    }

    do.call(rbind, out)
  }

  # Core generator for a single tour
  generate_tour <- function(tour_df, ms_type) {
    tour_df <- tour_df[order(tour_df$round), ]

    ind_used_outside <- 0L
    mixed_used_outside <- 0L
    sprint_alone_used <- FALSE

    tour_rows <- vector("list", nrow(tour_df))
    for (i in seq_len(nrow(tour_df))) {
      r <- tour_df$round[i]
      stop_row <- tour_df[i, , drop = FALSE]

      # ---- Fixed programs for the first and last round ----
      if (r == 1L) {
        # All races except mass start variant
        events <- c("SP", "PU", "IN", "RL", "MX", "SMX")

      } else if (r == ROUNDS) {
        events <- c("SP", "PU", ms_type)

      } else {

        # ---- Normal rounds: exactly 6 races total ----
        # Either 3 paired events (6 races) or mixedpkg + 2 paired events (2 + 4 = 6)
        can_use_mixed <- mixed_used_outside < max_mixedpkg_outside_1
        include_mixedpkg <- can_use_mixed && (runif(1) < p_mixedpkg)

        n_pairs_needed <- if (include_mixedpkg) 2L else 3L

        # Mass start allowed only from round 3 onward
        mass_allowed <- (r >= 3L)

        # Decide if this is the one "sprint only" stop (no PU)
        can_sprint_alone <- (!sprint_alone_used)
        sprint_alone <- can_sprint_alone && (runif(1) < p_sprint_alone)

        pairs <- character(0)

        # Start by ensuring we have at least SP (and usually PU)
        if (sprint_alone) {
          pairs <- c(pairs, "SP")
        } else {
          pairs <- c(pairs, "SP", "PU")
        }

        # Fill remaining paired event slots
        remaining_slots <- n_pairs_needed - length(pairs)

        candidates <- c("IN", "RL", ms_type)
        if (!mass_allowed) candidates <- setdiff(candidates, ms_type)

        # Prefer to include Individual if we "want" it and we still have quota
        can_use_ind <- ind_used_outside < max_individual_outside_1
        want_ind <- can_use_ind && (runif(1) < p_individual)

        # Build a weighted-ish fill set without extra packages
        pick_pool <- candidates

        if (remaining_slots > 0) {
          picks <- character(0)

          if (want_ind && ("IN" %in% pick_pool)) {
            picks <- c(picks, "IN")
            pick_pool <- setdiff(pick_pool, "IN")
          }

          if (length(picks) < remaining_slots) {
            # Sample remaining needed from the remaining pool
            need <- remaining_slots - length(picks)
            if (length(pick_pool) < need) {
              pick_pool <- unique(c(pick_pool, "RL", "IN", ms_type))
              pick_pool <- setdiff(pick_pool, picks)
            }
            # Final safety: if still under-supplied use replace = TRUE
            if (length(pick_pool) == 0L) pick_pool <- c("RL", "IN")
            actual_need <- min(need, length(pick_pool))
            picks <- c(picks, sample(pick_pool, actual_need,
                                     replace = (length(pick_pool) < need)))
          }

          pairs <- c(pairs, picks)
        }

        # Enforce PU requires SP
        if ("PU" %in% pairs && !("SP" %in% pairs)) {
          pairs <- c("SP", pairs)
        }

        # Update counters (outside the first and last round only)
        if ("IN" %in% pairs) ind_used_outside <- ind_used_outside + 1L
        if (include_mixedpkg) mixed_used_outside <- mixed_used_outside + 1L
        if (("SP" %in% pairs) && !("PU" %in% pairs)) sprint_alone_used <- TRUE

        events <- pairs
        if (include_mixedpkg) events <- c(events, "MX", "SMX")
      }

      tour_rows[[i]] <- build_rows_for_stop(stop_row, events, ms_type)
    }

    do.call(rbind, tour_rows)
  }

  wc_rows <- generate_tour(wc, ms_type = "MS")
  ic_rows <- generate_tour(ic, ms_type = "M6")

  out <- rbind(wc_rows, ic_rows)
  out <- out[order(out$series, out$round, out$race_no), ]
  rownames(out) <- NULL
  out
}

# Before the championships existed, round 7 was a long event in their place. Take it
# out of seasons that haven't raced it yet.
drop_old_round_7 <- function(st) {
  cal   <- st$calendar$race_calendar
  raced <- any(st$history$races[["round"]] >= 7)
  if (is.null(cal) || max(cal$round) <= ROUNDS || (st$time$week %||% 0L) > 7 || raced) return(st)

  renumber <- function(df) {
    df <- df[df$round != 7, ]
    later <- df$round > 7
    df$round[later] <- df$round[later] - 1L
    if ("week" %in% names(df)) df$week[df$week > 7] <- df$week[df$week > 7] - 1L
    df
  }
  new <- renumber(cal)
  # Fewer races, so fewer good results to ask for
  individual <- function(df, series) sum(df$series == series & !df$race_type %in% c("RL", "MX", "SMX"))
  st$goals <- map(st$goals, function(g) {
    if (g$kind == "finishes") g$target <- max(2, round(g$target * individual(new, g$series) / individual(cal, g$series)))
    g
  })
  st$calendar$race_calendar   <- new
  st$calendar$world_cup_stops <- renumber(st$calendar$world_cup_stops)
  st$calendar$ibu_cup_stops   <- renumber(st$calendar$ibu_cup_stops)
  if (!is.null(st$time$max_week)) st$time$max_week <- season_weeks(st)
  st
}

# Create the season calendar the first time a career needs it. It is seeded from
# the save name, so a save always gets the same season.
ensure_calendar_in_state <- function(st) {
  st <- drop_old_round_7(st)
  if (JUNIOR %in% st$calendar$race_calendar$series) return(full_junior_worlds(st))

  # Seeding must not leak out, or every race afterwards would be predictable
  old_rng <- get0(".Random.seed", envir = globalenv(), inherits = FALSE)
  on.exit(if (!is.null(old_rng)) assign(".Random.seed", old_rng, envir = globalenv()))

  seed <- st$calendar$seed %||% (sum(utf8ToInt(st$meta$save_name)) * 101L)
  set.seed(seed)
  # A calendar from before the championships existed only needs those added
  if (isTRUE(st$calendar$generated)) return(add_junior_races(add_championships(st)))
  schedules <- create_venue_schedules(venue_details)

  st$calendar$seed            <- seed
  st$calendar$world_cup_stops <- schedules$world_cup
  st$calendar$ibu_cup_stops   <- schedules$ibu_cup
  st$calendar$race_calendar   <- create_season_race_calendar(schedules)
  st$calendar$progress        <- st$calendar$progress %||% list("World Cup" = list(), "IBU Cup" = list())
  st$calendar$generated       <- TRUE
  add_junior_races(add_championships(st))
}

# race_no of the next unraced event in a round, or NA once the round is complete.
next_race_no <- function(st, series_name, round_no) {
  progress <- st$calendar$progress[[series_name]][[as.character(round_no)]]
  if (!is.null(progress)) return(as.integer(progress))

  cal <- st$calendar$race_calendar
  nos <- cal$race_no[cal$series == series_name & cal$round == round_no]
  if (length(nos)) min(nos) else NA_integer_
}

# Unraced events of one series, in running order; only those of one week if given.
pending_races <- function(st, series_name, week = NULL) {
  cal     <- st$calendar$race_calendar
  cal     <- cal[cal$series == series_name & (if (is.null(week)) TRUE else cal$week == week), ]
  rounds  <- unique(cal$round)
  next_no <- map_int(rounds, \(r) next_race_no(st, series_name, r))
  cal[coalesce(cal$race_no >= next_no[match(cal$round, rounds)], FALSE), ]
}

# Race context (from one calendar row) passed around while a career race is set up.
race_info <- function(row) {
  list(
    series    = as.character(row$series),
    round     = as.integer(row$round),
    venue_id  = as.character(row$venue_id),
    race_type = as.character(row$race_type),
    gender    = as.character(row$gender)
  )
}

# Key under which a race's results are stored in the save.
race_key <- function(info, race_type = info$race_type) {
  paste(info$series, info$round, race_type, info$gender, sep = "|")
}

find_next_pending_race <- function(st) {
  for (series_name in SERIES) {
    pending <- pending_races(st, series_name, st$time$week)
    if (nrow(pending) > 0) return(race_info(pending[1, ]))
  }
  NULL
}
