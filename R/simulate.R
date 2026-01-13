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

build_base_startlist <- function(athletes_df, nation_spots_df, g){
  athletes_df <- athletes_df |> 
    filter(gender == g)
  
  nation_spots_df <- nation_spots_df |> 
    filter(gender == g)
  
  spots <- nation_spots_df |>
    transmute(nation = as.character(nat), max_spots = as.integer(spots)) |>
    filter(!is.na(nation), nation != "", !is.na(max_spots), max_spots > 0) |>
    distinct(nation, max_spots)
  
  map_dfr(seq_len(nrow(spots)), function(i){
    nat  <- spots$nation[i]
    nmax <- spots$max_spots[i]
    
    pool <- athletes_df |>
      filter(nation == nat) |> 
      select(fullName, nation, gender)
    
    num_to_take <- min(nmax, nrow(pool))
    pool[sample.int(nrow(pool), size = num_to_take), , drop = FALSE]
  })
}

build_relay_startlist <- function(athletes_df, g, team_size = 4){
  pool <- athletes_df |>
    filter(gender == g) |>
    filter(!is.na(nation), nation != "") |>
    select(fullName, nation, gender)
  
  teams <- pool |>
    count(nation, name = "n") |>
    filter(n >= team_size) |>
    arrange(nation)
  
  if (nrow(teams) == 0) {
    return(tibble(fullName = character(), nation = character(), gender = character(),
                  team_order = integer(), leg = integer(), order = integer()))
  }
  
  out <- map_dfr(seq_len(nrow(teams)), function(i){
    nat <- teams$nation[i]
    squad <- pool |> filter(nation == nat)
    
    picked <- squad[sample.int(nrow(squad), size = team_size), , drop = FALSE] |>
      mutate(leg = row_number())
    
    picked
  })
  
  out |>
    arrange(nation, leg) |>
    mutate(
      team_order = dense_rank(nation),
      order = row_number()
    )
}

simulateAthleteEvents <- function(df, name, race_type, start_offset_sec = 0){
  athlete_row <- df |> filter(fullName == name) |> slice(1)

  details <- getRaceDetails(race_type, athlete_row$gender)
  
  skiSpeed <- rnorm(1, athlete_row$skiSpeedKPH, athlete_row$sdSkiSpeedKPH)
  skiSpeed <- max(skiSpeed, 0.1)
  
  lap_times <- map_dbl(seq_len(details$ski_laps), ~ getCheckpointTimeSeconds(skiSpeed, details$ski_length))
  
  shoot_total_times <- numeric(details$num_shoot)
  shoot_misses <- integer(details$num_shoot)
  shoot_shot_times <- vector("list", details$num_shoot)
  shoot_shot_hits  <- vector("list", details$num_shoot)
  shoot_extra_used <- integer(details$num_shoot)
  
  for (s in seq_len(details$num_shoot)) {
    stype <- details$shoots[s]
    
    p_hit <- if (stype == "prone") athlete_row$prone else athlete_row$stand
    
    # Always shoot the first 5
    detail5 <- simulateOneShootDetail(athlete_row, stype, n_shots = 5)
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
    checkpoints[[idx]] <- tibble(
      checkpoint_index = idx,
      checkpoint_type  = "LAP",
      checkpoint_label = paste0("Lap ", i),
      segment_seconds  = lap_times[i],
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

simulateFieldEvents <- function(df, race_type, start_interval_sec = 30, field_n = 80, names = NULL){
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
    ~ simulateAthleteEvents(df, .x, race_type, start_offset_sec = (.y - 1) * start_interval_sec)
  )
}

simulateFieldEventsWithOffsets <- function(df, race_type, names, start_offsets_sec){
  names <- unique(names)
  all_names <- unique(df$fullName)
  names <- names[names %in% all_names]
  
  # ensure numeric offsets, same length
  start_offsets_sec <- as.numeric(start_offsets_sec)
  
  map2_dfr(
    names,
    start_offsets_sec,
    ~ simulateAthleteEvents(df, .x, race_type, start_offset_sec = .y)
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


