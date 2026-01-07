#R/simulate.R
getCheckpointTimeSeconds <- function(speed_kph, distance_km){
  segmentSpeed <- rnorm(1, mean = speed_kph, sd = 0.5)
  segmentSpeed <- max(segmentSpeed, 0.1)
  time_seconds <- (distance_km / segmentSpeed) * 3600
  max(time_seconds, 0)
}

simulateOneShootDetail <- function(athlete_row, shootType){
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
  } else {
    stop("Unknown shoot type")
  }
  
  time_leaving_range <- 5
  list(shot_times = shot_times, total_sec  = sum(shot_times) + time_leaving_range)
}

simulateShotHits <- function(p_hit){
  p_hit <- suppressWarnings(as.numeric(p_hit))
  runif(5) < p_hit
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
    print(i)
    print(nat)
    print(nmax)
    
    pool <- athletes_df |>
      filter(nation == nat) |> 
      select(fullName, nation, gender)
    
    num_to_take <- min(nmax, nrow(pool))
    pool[sample.int(nrow(pool), size = num_to_take), , drop = FALSE]
  })
}

simulateAthleteEvents <- function(df, name, race_type, start_offset_sec = 0){
  athlete_row <- df |> filter(fullName == name) |> slice(1)
  if (nrow(athlete_row) == 0) stop("Athlete not found")
  
  details <- getRaceDetails(race_type, athlete_row$gender)
  
  skiSpeed <- rnorm(1, athlete_row$skiSpeedKPH, athlete_row$sdSkiSpeedKPH)
  skiSpeed <- max(skiSpeed, 0.1)
  
  lap_times <- map_dbl(seq_len(details$ski_laps), ~ getCheckpointTimeSeconds(skiSpeed, details$ski_length))
  
  shoot_total_times <- numeric(details$num_shoot)
  shoot_misses <- integer(details$num_shoot)
  shoot_shot_times <- vector("list", details$num_shoot)
  shoot_shot_hits  <- vector("list", details$num_shoot)
  
  for (s in seq_len(details$num_shoot)) {
    stype <- details$shoots[s]
    detail <- simulateOneShootDetail(athlete_row, stype)
    
    p_hit <- if (stype == "prone") athlete_row$prone else athlete_row$stand
    hits_vec <- simulateShotHits(p_hit)
    misses <- sum(!hits_vec)
    
    penalty_sec <- details$penalty * misses
    
    shoot_total_times[s] <- detail$total_sec + penalty_sec
    shoot_misses[s] <- misses
    shoot_shot_times[[s]] <- detail$shot_times
    shoot_shot_hits[[s]]  <- hits_vec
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

