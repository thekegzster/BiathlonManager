#R/simulate.R
getCheckpointTimeSeconds <- function(speed_kph, distance_km){
  segmentSpeed <- rnorm(1, mean = speed_kph, sd = 0.5)
  segmentSpeed <- max(segmentSpeed, 0.1)
  time_seconds <- (distance_km / segmentSpeed) * 3600
  max(time_seconds, 0)
}

simulateOneShootDetail <- function(athlete_row, shootType, n_shots = 5){
  draw <- function(mu, sd, fallback = 2.5) {
    if (is.na(mu) || is.na(sd) || sd <= 0) return(fallback)
    max(rnorm(1, mu, sd), 0.3)
  }
  
  if (shootType == "prone") {
    shot_times <- c(
      draw(athlete_row$prone_shot1_avgSpeed, athlete_row$prone_shot1_sdSpeed),
      draw(athlete_row$prone_shot2_avgSpeed, athlete_row$prone_shot2_sdSpeed),
      draw(athlete_row$prone_shot3_avgSpeed, athlete_row$prone_shot3_sdSpeed),
      draw(athlete_row$prone_shot4_avgSpeed, athlete_row$prone_shot4_sdSpeed),
      draw(athlete_row$prone_shot5_avgSpeed, athlete_row$prone_shot5_sdSpeed)
    )
  } else if (shootType == "stand") {
    shot_times <- c(
      draw(athlete_row$stand_shot1_avgSpeed, athlete_row$stand_shot1_sdSpeed),
      draw(athlete_row$stand_shot2_avgSpeed, athlete_row$stand_shot2_sdSpeed),
      draw(athlete_row$stand_shot3_avgSpeed, athlete_row$stand_shot3_sdSpeed),
      draw(athlete_row$stand_shot4_avgSpeed, athlete_row$stand_shot4_sdSpeed),
      draw(athlete_row$stand_shot5_avgSpeed, athlete_row$stand_shot5_sdSpeed)
    )
  }
  if (n_shots > 5) {
    reload_time <- 6
    extra_n <- n_shots - 5
    if (shootType == "prone") {
      extra <- replicate(
        extra_n,
        draw(athlete_row$prone_shot5_avgSpeed + reload_time, athlete_row$prone_shot5_sdSpeed)
      )
    } else {
      extra <- replicate(
        extra_n,
        draw(athlete_row$stand_shot5_avgSpeed + reload_time, athlete_row$stand_shot5_sdSpeed)
      )
    }
    shot_times <- c(shot_times, extra)
  }
  
  time_leaving_range <- 5
  list(shot_times = shot_times, total_sec  = sum(shot_times) + time_leaving_range)
}

simulateShotHits <- function(p_hit, n_shots = 5){
  p_hit <- suppressWarnings(as.numeric(p_hit))
  runif(n_shots) < p_hit
}

build_base_startlist <- function(athletes_df, nation_spots_df, g,
                                  standings      = NULL,
                                  race_history   = NULL,
                                  max_spots_cap  = Inf,
                                  is_ibu         = FALSE,
                                  player_nation  = NULL,
                                  player_wc_excl = character()) {
  athletes_df     <- athletes_df |> filter(gender == g)
  nation_spots_df <- nation_spots_df |> filter(gender == g)

  spots <- nation_spots_df |>
    transmute(
      nation    = as.character(nat),
      wc_spots  = as.integer(spots),   # original WC allocation — used for IBU exclusion
      # Use as.double so Inf stays Inf and is not coerced to NA_integer_
      max_spots = as.integer(pmin(as.double(spots), as.double(max_spots_cap)))
    ) |>
    filter(!is.na(nation), nation != "", !is.na(max_spots), max_spots > 0) |>
    distinct(nation, wc_spots, max_spots)

  n_ath <- nrow(athletes_df)
  if (n_ath == 0 || nrow(spots) == 0)
    return(tibble(fullName = character(), nation = character(), gender = character()))

  # ---- 1. Rating score (normalised 0–1) ----
  ovr_raw      <- suppressWarnings(as.numeric(athletes_df$overall_rating))
  ovr_raw[is.na(ovr_raw)] <- 60
  rating_score <- pmin(99, pmax(1, ovr_raw)) / 99

  # ---- 2. Standings score ----
  # Combine WC + IBU standings; use each athlete's best rank across both series.
  # Athletes absent from standings get a small penalty (0.25) — they're unknowns.
  stand_score <- rep(0.5, n_ath)
  if (is.list(standings) && length(standings) > 0) {
    gender_key <- if (toupper(g) == "M") "m" else "w"
    all_stands <- dplyr::bind_rows(
      standings[[paste0("world_cup_", gender_key)]] %||% data.frame(),
      standings[[paste0("ibu_cup_",   gender_key)]] %||% data.frame()
    )
    if (is.data.frame(all_stands) && nrow(all_stands) > 0 &&
        all(c("fullName", "rank") %in% names(all_stands))) {
      best <- all_stands |>
        dplyr::filter(!is.na(.data$rank), .data$rank > 0) |>
        dplyr::group_by(.data$fullName) |>
        dplyr::summarise(best_rank = min(.data$rank, na.rm = TRUE), .groups = "drop")
      max_r <- suppressWarnings(max(best$best_rank, na.rm = TRUE))
      if (is.finite(max_r) && max_r > 1) {
        lkp <- setNames(1 - (best$best_rank - 1) / (max_r - 1), best$fullName)
        for (k in seq_len(n_ath)) {
          nm <- athletes_df$fullName[k]
          v  <- lkp[nm]   # single-bracket: returns NA (not error) for unknown athletes
          stand_score[k] <- if (length(v) == 1L && !is.na(v) && is.finite(v)) v else 0.25
        }
      }
    }
  }

  # ---- 3. Recent form: avg finish percentile over last 3 races ----
  # Top finish (rank 1 in full field) → 1.0;  last place → 0.0.
  # Athletes with no history stay neutral at 0.5.
  form_score <- rep(0.5, n_ath)
  if (is.list(race_history) &&
      is.data.frame(race_history$races)   && nrow(race_history$races)   > 0 &&
      is.list(race_history$results)       && length(race_history$results) > 0) {

    ordered_keys <- rev(race_history$races |>
      dplyr::arrange(.data$week, .data$round) |>
      dplyr::pull(.data$key))

    for (k in seq_len(n_ath)) {
      nm    <- athletes_df$fullName[k]
      percs <- numeric(0)
      for (key in ordered_keys) {
        if (length(percs) >= 3L) break
        res_df <- race_history$results[[key]]
        if (!is.data.frame(res_df) || !"fullName" %in% names(res_df)) next
        r_row <- res_df[res_df$fullName == nm, , drop = FALSE]
        if (nrow(r_row) == 0L) next
        rank_val <- suppressWarnings(as.integer(r_row$rank[[1L]]))
        if (is.na(rank_val)) next
        n_field <- nrow(res_df)
        percs   <- c(percs, 1 - (rank_val - 1L) / max(n_field - 1L, 1L))
      }
      if (length(percs) > 0L) form_score[k] <- mean(percs)
    }
  }

  # ---- Composite score: 50% rating · 30% standings · 20% recent form ----
  athletes_df$.score <- 0.50 * rating_score + 0.30 * stand_score + 0.20 * form_score

  map_dfr(seq_len(nrow(spots)), function(i) {
    nat    <- spots$nation[i]
    nmax   <- spots$max_spots[i]
    wc_n   <- spots$wc_spots[i]    # WC squad size for this nation

    pool <- athletes_df |> filter(nation == nat)
    if (nrow(pool) == 0L) return(NULL)

    # Score + noise so each race has slight variation
    pool$.noisy <- pool$.score + rnorm(nrow(pool), 0, 0.04)
    pool        <- pool[order(-pool$.noisy), ]

    # IBU Cup: exclude athletes that are on the WC team this week
    if (is_ibu) {
      if (!is.null(player_nation) && toupper(nat) == toupper(player_nation)) {
        # Player's team: exclude their explicitly chosen WC athletes
        pool <- pool[!pool$fullName %in% player_wc_excl, , drop = FALSE]
      } else {
        # AI team: skip the top wc_n athletes (their virtual WC squad)
        n_skip <- min(wc_n, nrow(pool))
        if (n_skip >= nrow(pool)) return(NULL)   # entire roster is on WC
        pool <- pool[-seq_len(n_skip), , drop = FALSE]
      }
    }

    num_to_take <- min(nmax, nrow(pool))
    if (num_to_take <= 0L) return(NULL)
    pool[seq_len(num_to_take), c("fullName", "nation", "gender"), drop = FALSE]
  })
}

build_relay_startlist <- function(athletes_df, g, team_size = 4){
  pool <- athletes_df |>
    filter(gender == g) |>
    filter(!is.na(nation), nation != "") |>
    select(fullName, nation, gender, dplyr::any_of("overall_rating"))

  # Weight selection toward higher-rated relay athletes
  if ("overall_rating" %in% names(pool)) {
    pool$.score <- suppressWarnings(as.numeric(pool$overall_rating))
    pool$.score[is.na(pool$.score)] <- 60
    pool$.score <- pool$.score / 99
  } else {
    pool$.score <- 0.5
  }

  teams <- pool |>
    count(nation, name = "n") |>
    filter(n >= team_size) |>
    arrange(nation)

  if (nrow(teams) == 0) {
    return(tibble(fullName = character(), nation = character(), gender = character(),
                  team_order = integer(), leg = integer(), order = integer()))
  }

  out <- map_dfr(seq_len(nrow(teams)), function(i){
    nat   <- teams$nation[i]
    squad <- pool |> filter(nation == nat)

    # Pick top team_size by noisy score (best athletes mostly selected, with slight rotation)
    squad$.noisy <- squad$.score + rnorm(nrow(squad), 0, 0.05)
    squad        <- squad[order(-squad$.noisy), ]
    squad[seq_len(team_size), ] |> mutate(leg = row_number())
  })

  out |>
    arrange(nation, leg) |>
    mutate(
      team_order = dense_rank(nation),
      order = row_number()
    )
}

simulateAthleteEvents <- function(df, name, race_type, start_offset_sec = 0,
                                    tactic = "balanced", form = 1.0){
  athlete_row <- df |> filter(fullName == name) |> slice(1)

  details <- getRaceDetails(race_type, athlete_row$gender)

  # Tactic modifiers
  # aggressive: faster shooting but less accurate
  # conservative: slower but more accurate
  tac_speed_mult <- switch(tactic,
    "aggressive"   = 0.82,
    "conservative" = 1.22,
    1.0  # balanced
  )
  tac_acc_mult <- switch(tactic,
    "aggressive"   = 0.91,
    "conservative" = 1.10,
    1.0  # balanced
  )

  # Form multiplier affects skiing speed (0.85–1.15 range)
  form <- max(0.80, min(1.20, as.numeric(form %||% 1.0)))

  skiSpeed <- rnorm(1, athlete_row$skiSpeedKPH * form, athlete_row$sdSkiSpeedKPH)
  skiSpeed <- max(skiSpeed, 0.1)
  
  lap_times <- map_dbl(seq_len(details$ski_laps), ~ getCheckpointTimeSeconds(skiSpeed, details$ski_length))
  
  shoot_total_times <- numeric(details$num_shoot)
  shoot_misses <- integer(details$num_shoot)
  shoot_shot_times <- vector("list", details$num_shoot)
  shoot_shot_hits  <- vector("list", details$num_shoot)
  shoot_extra_used <- integer(details$num_shoot)
  
  for (s in seq_len(details$num_shoot)) {
    stype <- details$shoots[s]

    base_p_hit <- if (stype == "prone") athlete_row$prone else athlete_row$stand
    p_hit <- min(0.99, as.numeric(base_p_hit) * tac_acc_mult)

    # Apply tactic speed modifier to a temporary copy of athlete_row
    tac_row <- athlete_row
    if (stype == "prone") {
      tac_row$prone_shot1_avgSpeed <- athlete_row$prone_shot1_avgSpeed * tac_speed_mult
      tac_row$prone_shot2_avgSpeed <- athlete_row$prone_shot2_avgSpeed * tac_speed_mult
      tac_row$prone_shot3_avgSpeed <- athlete_row$prone_shot3_avgSpeed * tac_speed_mult
      tac_row$prone_shot4_avgSpeed <- athlete_row$prone_shot4_avgSpeed * tac_speed_mult
      tac_row$prone_shot5_avgSpeed <- athlete_row$prone_shot5_avgSpeed * tac_speed_mult
    } else {
      tac_row$stand_shot1_avgSpeed <- athlete_row$stand_shot1_avgSpeed * tac_speed_mult
      tac_row$stand_shot2_avgSpeed <- athlete_row$stand_shot2_avgSpeed * tac_speed_mult
      tac_row$stand_shot3_avgSpeed <- athlete_row$stand_shot3_avgSpeed * tac_speed_mult
      tac_row$stand_shot4_avgSpeed <- athlete_row$stand_shot4_avgSpeed * tac_speed_mult
      tac_row$stand_shot5_avgSpeed <- athlete_row$stand_shot5_avgSpeed * tac_speed_mult
    }

    # Always shoot the first 5
    detail5 <- simulateOneShootDetail(tac_row, stype, n_shots = 5)
    hits5   <- simulateShotHits(p_hit, n_shots = 5)
    
    shot_times_used <- detail5$shot_times
    shot_hits_used  <- hits5
    
    # Relay spares: only shoot extras IF needed, and stop early once all 5 targets are down
    extra_used <- 0
    remaining  <- 5 - as.integer(sum(hits5, na.rm = TRUE))
    remaining  <- max(0, remaining)
    
    if (!is.null(details$relay_spares) && isTRUE(details$relay_spares > 0) && remaining > 0) {
      max_extra <- as.integer(details$relay_spares)
      
      for (k in seq_len(max_extra)) {
        # Generate one extra shot time (reuse your existing timing generator)
        extra_detail <- simulateOneShootDetail(athlete_row, stype, n_shots = 6)
        extra_time   <- extra_detail$shot_times[6]
        
        extra_hit <- simulateShotHits(p_hit, n_shots = 1L)[1]
        
        shot_times_used <- c(shot_times_used, extra_time)
        shot_hits_used  <- c(shot_hits_used, extra_hit)
        
        extra_used <- extra_used + 1
        if (isTRUE(extra_hit)) remaining <- remaining - 1
        
        if (remaining <= 0) break
      }
    }
    
    misses <- max(0, remaining)
    penalty_sec <- details$penalty * misses
    
    # total time = time to shoot the shots you actually took + leave range + penalty
    time_leaving_range <- 5
    shoot_total_times[s] <- sum(shot_times_used) + time_leaving_range + penalty_sec
    shoot_misses[s] <- misses
    shoot_shot_times[[s]] <- shot_times_used
    shoot_shot_hits[[s]]  <- shot_hits_used
    shoot_extra_used[s] <- extra_used
    
  }
  
  checkpoints <- list()
  idx <- 1
  for (i in seq_len(details$ski_laps)) {
    # Split checkpoint at midpoint of each lap
    half_lap <- lap_times[i] / 2
    checkpoints[[idx]] <- tibble(
      checkpoint_index = idx,
      checkpoint_type  = "SPLIT",
      checkpoint_label = paste0("Lap ", i, " — Midpoint"),
      segment_seconds  = half_lap,
      misses           = NA_integer_,
      shot_times       = list(NULL),
      shot_hits        = list(NULL)
    )
    idx <- idx + 1

    # Lap checkpoint (second half)
    checkpoints[[idx]] <- tibble(
      checkpoint_index = idx,
      checkpoint_type  = "LAP",
      checkpoint_label = paste0("Lap ", i),
      segment_seconds  = lap_times[i] - half_lap,
      misses           = NA_integer_,
      shot_times       = list(NULL),
      shot_hits        = list(NULL)
    )
    idx <- idx + 1

    if (i <= details$num_shoot) {
      checkpoints[[idx]] <- tibble(
        checkpoint_index = idx,
        checkpoint_type  = "SHOOT",
        checkpoint_label = paste0("Shoot ", i, " (", details$shoots[i], ")"),
        segment_seconds  = shoot_total_times[i],
        misses           = shoot_misses[i],
        extra_used       = shoot_extra_used[i],
        shot_times       = list(shoot_shot_times[[i]]),
        shot_hits        = list(shoot_shot_hits[[i]])
      )
      idx <- idx + 1
    }
  }
  
  bind_rows(checkpoints) |>
    mutate(
      fullName = athlete_row$fullName,
      nation = athlete_row$nation,
      gender = athlete_row$gender,
      start_offset = start_offset_sec,
      t_end = start_offset_sec + cumsum(segment_seconds),
      t_start = dplyr::lag(t_end, default = start_offset_sec),
      is_finish = checkpoint_index == max(checkpoint_index)
    )
}

simulateFieldEvents <- function(df, race_type, start_interval_sec = 30, field_n = 80,
                                  names = NULL, tactics_map = list(), form_map = list()){
  all_names <- unique(df$fullName)

  if (!is.null(names)) {
    names <- unique(names)
    names <- names[names %in% all_names]
  } else {
    names <- sample(all_names, size = min(field_n, length(all_names)), replace = FALSE)
  }

  map2_dfr(
    names,
    seq_along(names),
    function(nm, idx) {
      tac  <- tactics_map[[nm]] %||% "balanced"
      form <- form_map[[nm]]    %||% 1.0
      simulateAthleteEvents(df, nm, race_type,
                            start_offset_sec = (idx - 1) * start_interval_sec,
                            tactic = tac, form = form)
    }
  )
}

simulateFieldEventsWithOffsets <- function(df, race_type, names, start_offsets_sec,
                                             tactics_map = list(), form_map = list()){
  names <- unique(names)
  all_names <- unique(df$fullName)
  names <- names[names %in% all_names]

  start_offsets_sec <- as.numeric(start_offsets_sec)

  map2_dfr(
    names,
    start_offsets_sec,
    function(nm, off) {
      tac  <- tactics_map[[nm]] %||% "balanced"
      form <- form_map[[nm]]    %||% 1.0
      simulateAthleteEvents(df, nm, race_type, start_offset_sec = off,
                            tactic = tac, form = form)
    }
  )
}

simulateRelayFieldEvents <- function(df, roster){
  
  roster <- roster |>
    filter(!is.na(fullName), fullName != "") |>
    arrange(team_order, leg)
  
  # Only complete teams of 4 legs
  roster <- roster |>
    group_by(nation) |>
    filter(n() >= 4) |>
    slice_head(n = 4) |>
    ungroup()
  
  if (nrow(roster) == 0) return(tibble())
  
  ev_all <- list()
  last_finish_by_nation <- setNames(rep(0, length(unique(roster$nation))), unique(roster$nation))
  
  for (lg in 1:4) {
    leg_roster <- roster |> filter(leg == lg) |> arrange(team_order)
    
    start_offsets <- vapply(leg_roster$nation, function(nat) last_finish_by_nation[[nat]], numeric(1))
    
    leg_ev <- map2_dfr(
      leg_roster$fullName,
      start_offsets,
      ~ simulateAthleteEvents(df, .x, race_type = "RL", start_offset_sec = .y)
    ) |>
      left_join(leg_roster |> select(fullName, nation, leg, team_order), by = c("fullName", "nation"))
    
    # --- Relay: make checkpoint indices global across legs ---
    cp_per_leg <- max(leg_ev$checkpoint_index, na.rm = TRUE)
    
    leg_ev <- leg_ev |>
      mutate(
        checkpoint_index = (leg - 1L) * cp_per_leg + checkpoint_index,
        checkpoint_label = paste0("L", leg, " ", checkpoint_label)
      )
    
    # update exchange times: finish time of this leg for each nation
    leg_finish <- leg_ev |>
      group_by(nation) |>
      summarise(finish_time = max(t_end), .groups = "drop")
    
    for (i in seq_len(nrow(leg_finish))) {
      last_finish_by_nation[[ leg_finish$nation[i] ]] <- leg_finish$finish_time[i]
    }
    
    ev_all[[lg]] <- leg_ev
  }
  
  bind_rows(ev_all)
}


