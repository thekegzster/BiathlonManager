server_calendar <- function(input, output, session, career_state) {

  # Label for the pre-race team select screen topbar
  output$career_team_select_race_label <- renderUI({
    st <- career_state()
    cr <- st$calendar$current_race %||% list()
    if (length(cr) == 0) return(tags$span("Select Team"))

    vname <- cr$venue_id %||% ""
    if (exists("venue_details") && is.data.frame(venue_details)) {
      v <- venue_details |> dplyr::filter(.data$venue_id == vname) |> dplyr::slice(1)
      if (nrow(v) > 0) vname <- v$name[1]
    }
    rt_label <- switch(cr$race_type %||% "",
      IN = "Individual", SP = "Sprint", PU = "Pursuit",
      MS = "Mass Start", M6 = "Mass Start 60", RL = "Relay",
      SI = "Short Individual", cr$race_type %||% ""
    )
    tags$span(paste0(vname, "  —  ", rt_label, " (", cr$gender %||% "", ")"))
  })

  next_race_no_for <- function(series, round, cal_df, st) {
    # Default is first race_no in that stop
    df_sr <- cal_df |> filter(.data$series == series, .data$round == round)
    if (!nrow(df_sr)) return(NA_integer_)
    
    first_no <- suppressWarnings(min(df_sr$race_no, na.rm = TRUE))
    if (!is.finite(first_no)) first_no <- NA_integer_
    
    p <- st$calendar$progress[[series]][[as.character(round)]] %||% first_no
    as.integer(p)
  }
  
  get_progress_next_no <- function(st, series, round, default_first_no) {
    st <- st %||% list()
    p  <- st$calendar$progress %||% list()
    
    series_bucket <- p[[series]]
    if (!is.list(series_bucket)) return(as.integer(default_first_no))
    
    key <- as.character(round)
    val <- series_bucket[[key]]
    if (is.null(val) || is.na(val)) return(as.integer(default_first_no))
    
    as.integer(val)
  }
  
  create_venue_schedules <- function(venue_details,
                                     n_events = 10,
                                     n_wrl_wc = 9,
                                     forbidden_ibu_positions_wc = c(1, 2, 7, 10),
                                     na_countries = c("USA", "CAN"),
                                     na_forbidden_position = 7) {
    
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
      
      # Determine valid block starts so that NA block does NOT include forbidden position
      starts <- 1:(n_events - k + 1)
      valid_starts <- starts[!(na_forbidden_position >= starts & na_forbidden_position <= (starts + k - 1))]
      
      fixed_is_set <- (length(fixed_pos) == 1 && length(fixed_id) == 1)
      
      fixed_is_na <- FALSE
      if (fixed_is_set) fixed_is_na <- fixed_id %in% na_ids
      
      # If constraints eliminate all valid starts, relax the NA-forbidden constraint rather than crashing
      if (length(valid_starts) == 0) {
        valid_starts <- starts
      }
      
      if (fixed_is_set && fixed_is_na) {
        # Block must include fixed_pos
        candidates <- valid_starts[fixed_pos >= valid_starts & fixed_pos <= (valid_starts + k - 1)]
        
        # If impossible, relax to any valid_starts that exist (or any starts)
        if (length(candidates) == 0) candidates <- valid_starts
        if (length(candidates) == 0) candidates <- starts
        
        block_start <- sample(candidates, 1)
        
      } else {
        
        # Block must avoid putting NA at fixed_pos (if fixed venue is not NA)
        if (fixed_is_set) {
          valid_starts2 <- valid_starts[!(fixed_pos >= valid_starts & fixed_pos <= (valid_starts + k - 1))]
          # If that removes everything, fall back to the unfiltered valid_starts
          if (length(valid_starts2) > 0) valid_starts <- valid_starts2
        }
        
        if (length(valid_starts) == 0) valid_starts <- starts
        
        block_start <- sample(valid_starts, 1)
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

      # Enforce consecutiveness: all NA venues must appear in a contiguous run
      na_in_out <- which(out %in% na_ids)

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
                                          max_individual_outside_1_7 = 2L,
                                          max_mixedpkg_outside_1_7   = 2L,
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
      
      add_pair <- function(race_type) {
        k <<- k + 1L
        out[[length(out) + 1L]] <<- data.frame(
          series   = stop_row$series,
          round    = stop_row$round,
          venue_id = stop_row$venue_id,
          venue    = stop_row$name,
          country  = stop_row$country,
          level    = stop_row$level,
          race_no  = k,
          race_type = race_type,
          gender    = "M",
          stringsAsFactors = FALSE
        )
        k <<- k + 1L
        out[[length(out) + 1L]] <<- data.frame(
          series   = stop_row$series,
          round    = stop_row$round,
          venue_id = stop_row$venue_id,
          venue    = stop_row$name,
          country  = stop_row$country,
          level    = stop_row$level,
          race_no  = k,
          race_type = race_type,
          gender    = "W",
          stringsAsFactors = FALSE
        )
      }
      
      add_mixed <- function(race_type) {
        k <<- k + 1L
        out[[length(out) + 1L]] <<- data.frame(
          series   = stop_row$series,
          round    = stop_row$round,
          venue_id = stop_row$venue_id,
          venue    = stop_row$name,
          country  = stop_row$country,
          level    = stop_row$level,
          race_no  = k,
          race_type = race_type,
          gender    = "X",  # mixed
          stringsAsFactors = FALSE
        )
      }
      
      for (ev in events) {
        if (ev %in% c("MX", "SMX")) {
          add_mixed(ev)
        } else {
          add_pair(ev)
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
        
        # ---- Fixed programs for round 1 and round 7 ----
        if (r == 1L) {
          # All races except mass start variant
          events <- c("SP", "PU", "IN", "RL", "MX", "SMX")
          
        } else if (r == 7L) {
          # All races including mass start variant
          events <- c("SP", "PU", "IN", "RL", ms_type, "MX", "SMX")
          
        } else {
          
          # ---- Normal rounds: exactly 6 races total ----
          # Either 3 paired events (6 races) or mixedpkg + 2 paired events (2 + 4 = 6)
          can_use_mixed <- mixed_used_outside < max_mixedpkg_outside_1_7
          want_mixed <- can_use_mixed && (runif(1) < p_mixedpkg)
          
          include_mixedpkg <- want_mixed
          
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
            # If we have room, include SP+PU as a block
            if (n_pairs_needed >= 2L) {
              pairs <- c(pairs, "SP", "PU")
            } else {
              # n_pairs_needed == 1 would not happen here given our design, but keep safe:
              pairs <- c(pairs, "SP")
            }
          }
          
          # Fill remaining paired event slots
          remaining_slots <- n_pairs_needed - length(pairs)
          
          candidates <- c("IN", "RL", ms_type)
          if (!mass_allowed) candidates <- setdiff(candidates, ms_type)
          
          # Prefer to include Individual if we "want" it and we still have quota
          can_use_ind <- ind_used_outside < max_individual_outside_1_7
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
          
          # Update counters (outside rounds 1 and 7 only)
          if ("IN" %in% pairs) ind_used_outside <- ind_used_outside + 1L
          if (include_mixedpkg) mixed_used_outside <- mixed_used_outside + 1L
          if (("SP" %in% pairs) && !("PU" %in% pairs)) sprint_alone_used <- TRUE
          
          events <- pairs
          if (include_mixedpkg) events <- c(events, "MX", "SMX")
          
          # Final sanity: exactly 6 races
          race_count <- 0L
          for (ev in events) {
            if (ev %in% c("MX", "SMX")) race_count <- race_count + 1L else race_count <- race_count + 2L
          }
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
  
  vd <- get("venue_details", inherits = TRUE)
  
  # ---- Small helpers ----
  short_race_label <- function(rt) {
    # Keep concise, game-like
    switch(
      rt,
      SP  = "Sprint",
      PU  = "Pursuit",
      IN  = "Individual",
      RL  = "Relay",
      MS  = "Mass Start",
      M6  = "Mass Start 60",
      MX  = "Mixed Relay",
      SMX = "Single Mixed",
      rt
    )
  }
  
  gender_label <- function(g) {
    switch(g, M = "Men's", W = "Women's", X = "Mixed", g)
  }
  
  ensure_calendar_in_state <- function(st) {
    st <- st %||% list()
    st$calendar <- st$calendar %||% list()
    st$ui <- st$ui %||% list()
    
    # If already generated, do nothing
    if (isTRUE(st$calendar$generated) &&
        is.data.frame(st$calendar$world_cup_stops %||% NULL) &&
        is.data.frame(st$calendar$ibu_cup_stops %||% NULL) &&
        is.data.frame(st$calendar$race_calendar %||% NULL)) {
      return(st)
    }
    
    # Make generation reproducible per save (preferred)
    seed <- st$calendar$seed %||% NULL
    if (is.null(seed)) {
      # deterministic-ish fallback based on save name
      save_name <- st$save_name %||% st$meta$save_name %||% ""
      if (!nzchar(save_name)) {
        seed <- as.integer(stats::runif(1, 1, 1e7))
      } else {
        seed <- sum(utf8ToInt(save_name)) * 101L
      }
      st$calendar$seed <- seed
    }
    
    # Try to generate calendar; retry with a fresh seed if an edge-case fails
    gen_ok <- FALSE
    max_tries <- 8L
    attempt   <- 0L
    while (!gen_ok && attempt < max_tries) {
      attempt <- attempt + 1L
      result <- tryCatch({
        withr::with_seed(seed, {
          schedules <- create_venue_schedules(vd)
          races     <- create_season_race_calendar(schedules)
        })
        list(ok = TRUE, schedules = schedules, races = races)
      }, error = function(e) {
        list(ok = FALSE, msg = conditionMessage(e))
      })

      if (isTRUE(result$ok)) {
        gen_ok <- TRUE
      } else {
        # Rotate to a new seed and try again
        seed <- as.integer((seed * 1103515245L + 12345L) %% 2147483647L)
        st$calendar$seed <- seed
      }
    }

    if (!gen_ok) {
      warning("Calendar generation failed after ", max_tries, " attempts: ",
              result$msg %||% "unknown error")
      return(st)
    }

    st$calendar$world_cup_stops <- result$schedules$world_cup
    st$calendar$ibu_cup_stops   <- result$schedules$ibu_cup
    st$calendar$race_calendar   <- result$races
    st$calendar$generated       <- TRUE
    st
  }
  
  ensure_race_progress_in_state <- function(st) {
    st <- st %||% list()
    st$calendar <- st$calendar %||% list()
    
    if (is.null(st$calendar$progress) || !is.list(st$calendar$progress)) {
      st$calendar$progress <- list()
    }
    
    # Ensure series buckets exist
    if (is.null(st$calendar$progress[["World Cup"]])) st$calendar$progress[["World Cup"]] <- list()
    if (is.null(st$calendar$progress[["IBU Cup"]]))   st$calendar$progress[["IBU Cup"]]   <- list()
    
    st
  }
  
  # ---- Initialize calendar when entering Career tabset / when state changes ----
  observe({
    st <- career_state()
    req(st)
    
    st2 <- ensure_calendar_in_state(st)
    st2 <- ensure_race_progress_in_state(st2)
    
    if (!identical(st, st2)) {
      career_state(st2)
      if (!is.null(session$userData$request_career_save)) session$userData$request_career_save()
    }
  })
  
  # ---- Reactive accessors ----
  current_week <- reactive({
    st <- career_state(); req(st)
    as.integer(st$time$week %||% 0)
  })
  
  current_week_round <- reactive({
    w <- as.integer(current_week())
    if (w >= 1L && w <= 10L) return(w)
    NA_integer_
  })
  
  
  wc_stops <- reactive({
    st <- career_state(); req(st)
    st$calendar$world_cup_stops
  })
  
  ibu_stops <- reactive({
    st <- career_state(); req(st)
    st$calendar$ibu_cup_stops
  })
  
  race_calendar <- reactive({
    st <- career_state(); req(st)
    st$calendar$race_calendar
  })
  
  # Track which stop is selected, separately for WC/IBU
  selected_wc_round <- reactiveVal(1L)
  selected_ibu_round <- reactiveVal(1L)
  
  # Sync selected rounds from persisted UI state
  observe({
    st <- career_state(); req(st)
    st_ui <- st$ui %||% list()
    
    if (!is.null(st_ui$calendar_wc_round)) {
      r <- as.integer(st_ui$calendar_wc_round)
      if (!is.na(r) && !identical(selected_wc_round(), r)) {
        selected_wc_round(r)
      }
    }
    if (!is.null(st_ui$calendar_ibu_round)) {
      r <- as.integer(st_ui$calendar_ibu_round)
      if (!is.na(r) && !identical(selected_ibu_round(), r)) {
        selected_ibu_round(r)
      }
    }
  })
  
  # When series tab changes, keep selection stable; if invalid, reset to 1
  observeEvent(input$calendar_series, {
    series <- input$calendar_series %||% "World Cup"
    
    if (identical(series, "World Cup")) {
      max_r <- nrow(wc_stops() %||% data.frame())
      if (is.na(selected_wc_round()) || selected_wc_round() < 1L || selected_wc_round() > max_r) {
        selected_wc_round(1L)
      }
    } else {
      max_r <- nrow(ibu_stops() %||% data.frame())
      if (is.na(selected_ibu_round()) || selected_ibu_round() < 1L || selected_ibu_round() > max_r) {
        selected_ibu_round(1L)
      }
    }
  }, ignoreInit = TRUE)
  
  # ---- Venue list UI builders (left side) ----
  build_venue_list_ui <- function(stops_df, selected_round, click_input_id) {
    if (is.null(stops_df) || !is.data.frame(stops_df) || nrow(stops_df) == 0) {
      return(div(class = "bm-empty", "No venues generated yet."))
    }
    
    div(
      class = "bm-nation-list",
      lapply(seq_len(nrow(stops_df)), function(i) {
        rr <- stops_df[i, , drop = FALSE]
        is_sel <- identical(as.integer(selected_round), as.integer(rr$round))
        
        cls <- paste("bm-nation", if (is_sel) "is-selected" else "")
        
        # Use venue country for flags (your app already uses CountryFlags/<CODE>.png)
        ctry <- rr$country %||% ""
        vnm  <- rr$name %||% ""
        rid  <- rr$round %||% i
        
        tags$button(
          type = "button",
          class = cls,
          onclick = sprintf(
            "Shiny.setInputValue('%s', %d, {priority: 'event'})",
            click_input_id, as.integer(rid)
          ),
          tags$div(
            class = "bm-nation__flagwrap",
            tags$img(
              src = paste0("CountryFlags/", ctry, ".png"),
              class = "bm-flag",
              onerror = "this.style.display='none';"
            )
          ),
          tags$div(
            class = "bm-nation__meta",
            tags$div(class = "bm-nation__code", paste0("R", rid, "  •  ", ctry)),
            tags$div(class = "bm-nation__hint", vnm)
          )
        )
      })
    )
  }
  
  output$calendar_venue_list_wc <- renderUI({
    build_venue_list_ui(
      stops_df = wc_stops(),
      selected_round = selected_wc_round(),
      click_input_id = "calendar_pick_wc_round"
    )
  })
  
  output$calendar_venue_list_ibu <- renderUI({
    build_venue_list_ui(
      stops_df = ibu_stops(),
      selected_round = selected_ibu_round(),
      click_input_id = "calendar_pick_ibu_round"
    )
  })
  
  observeEvent(input$calendar_pick_wc_round, {
    selected_wc_round(as.integer(input$calendar_pick_wc_round))
    # Persist UI preference (optional)
    st <- career_state()
    if (!is.null(st)) {
      st$ui <- st$ui %||% list()
      st$ui$calendar_series <- "World Cup"
      st$ui$calendar_wc_round <- selected_wc_round()
      career_state(st)
    }
  }, ignoreInit = TRUE)
  
  observeEvent(input$calendar_pick_ibu_round, {
    selected_ibu_round(as.integer(input$calendar_pick_ibu_round))
    st <- career_state()
    if (!is.null(st)) {
      st$ui <- st$ui %||% list()
      st$ui$calendar_series <- "IBU Cup"
      st$ui$calendar_ibu_round <- selected_ibu_round()
      career_state(st)
    }
  }, ignoreInit = TRUE)
  
  # ---- Which series + round are “active” for the right-side panel ----
  active_series <- reactive({
    input$calendar_series %||% "World Cup"
  })
  
  active_round <- reactive({
    if (identical(active_series(), "World Cup")) selected_wc_round() else selected_ibu_round()
  })
  
  active_stop <- reactive({
    r <- active_round()
    if (identical(active_series(), "World Cup")) {
      df <- wc_stops(); req(df)
      df[df$round == r, , drop = FALSE]
    } else {
      df <- ibu_stops(); req(df)
      df[df$round == r, , drop = FALSE]
    }
  })
  
  # ---- Right-side header ----
  output$calendar_venue_header <- renderUI({
    rr <- active_stop()
    req(nrow(rr) == 1)
    
    series <- active_series()
    round  <- rr$round %||% ""
    vnm    <- rr$name %||% ""
    ctry   <- rr$country %||% ""
    lvl    <- rr$level %||% ""
    
    div(
      class = "bm-myteam__header",
      div(
        class = "bm-myteam__left",
        div(
          class = "bm-myteam__flagwrap",
          tags$img(
            src = paste0("CountryFlags/", ctry, ".png"),
            class = "bm-flag",
            onerror = "this.style.display='none';"
          )
        ),
        div(
          style = "display:flex; flex-direction:column; gap:2px;",
          div(class = "bm-myteam__label", paste0(series, " — Round ", round)),
          div(class = "bm-sub", paste0(vnm, " (", ctry, ")"))
        )
      )
    )
  })
  
  # ---- Right-side schedule table ----
  output$calendar_venue_schedule <- DT::renderDT({
    rr <- active_stop()
    req(nrow(rr) == 1)
    
    cal <- race_calendar()
    req(is.data.frame(cal), nrow(cal) > 0)
    
    series <- active_series()
    round  <- rr$round
    
    df <- cal |>
      filter(series == !!series, round == !!round) |>
      mutate(
        # Build one human-readable line per race
        display = {
          g_txt  <- vapply(gender, gender_label, character(1))
          rt_txt <- vapply(race_type, short_race_label, character(1))
          
          km_txt <- vapply(seq_len(n()), function(i) {
            g_code  <- gender[i]
            rt_code <- race_type[i]
            
            if (identical(g_code, "X")) return("")
            
            det <- tryCatch(getRaceDetails(rt_code, g_code), error = function(e) NULL)
            if (is.null(det) || is.null(det$ski_length) || is.null(det$ski_laps)) return("")
            
            km <- det$ski_length * det$ski_laps
            paste0(" ", format(round(km, 1), nsmall = ifelse(abs(km - round(km)) < 1e-9, 0, 1)), "km")
          }, character(1))
          
          paste0(g_txt, km_txt, " ", rt_txt)
        },
        
        # Race button
        action = {
          wk_round <- current_week_round()
          
          if (is.na(wk_round)) {
            rep("", n())
          } else {
            st <- career_state()
            cal_all <- race_calendar()
            
            # IMPORTANT: series/round are columns here; grab scalar values
            series0 <- as.character(series[1])
            round0  <- as.integer(round[1])
            
            # Only enable races for the current week round
            if (!identical(round0, as.integer(wk_round))) {
              rep("", n())
            } else {
              
              # Normalize series key to match st$calendar$progress names
              series_key0 <- case_when(
                series0 %in% c("World Cup", "WC") ~ "World Cup",
                series0 %in% c("IBU Cup", "IBU")  ~ "IBU Cup",
                TRUE                              ~ series0
              )
              
              # Compute first race_no for this stop (fallback)
              df_sr <- cal_all |>
                filter(.data$series == series0, .data$round == wk_round)
              
              first_no <- suppressWarnings(min(df_sr$race_no, na.rm = TRUE))
              if (!is.finite(first_no)) first_no <- NA_integer_
              
              # Safe progress read: DO NOT use p[[series_key]] unless key exists
              p <- st$calendar$progress %||% list()
              series_bucket <- if (series_key0 %in% names(p)) p[[series_key0]] else NULL
              
              next_no <- if (is.list(series_bucket)) {
                val <- series_bucket[[as.character(wk_round)]]
                if (is.null(val) || is.na(val)) first_no else as.integer(val)
              } else {
                first_no
              }
              
              if (is.na(next_no)) {
                rep("", n())
              } else {
                show_btn <- (round == wk_round) & (race_no == next_no)
                
                ifelse(
                  show_btn,
                  sprintf(
                    paste0(
                      "<button type='button' class='bm-btn bm-btn--race race-btn' ",
                      "data-series='%s' data-round='%s' data-venue='%s' data-race='%s' data-gender='%s'>Race</button>"
                    ),
                    htmltools::htmlEscape(series_key0),
                    htmltools::htmlEscape(round),
                    htmltools::htmlEscape(venue_id),
                    htmltools::htmlEscape(race_type),
                    htmltools::htmlEscape(gender)
                  ),
                  ""
                )
              }
            }
          }
        }
        
      ) |>
      select(display, action)
    race_click_id <- session$ns("career_race_click")
    
    DT::datatable(
      df,
      rownames = FALSE,
      escape = FALSE,
      colnames = c("Schedule", ""),
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(
          list(targets = 1, width = "90px", className = "dt-right") # button column
        )
      ),
      callback = DT::JS(
        "var $tblBody = $(table.table().body());",
        "$tblBody.off('click', 'button.race-btn');",
        "$tblBody.on('click', 'button.race-btn', function(e) {",
        "  e.preventDefault();",
        "  e.stopPropagation();",
        "  e.stopImmediatePropagation();",
        "  var $b = $(this);",
        sprintf(
          "  Shiny.setInputValue('%s', { series: $b.data('series'), round: $b.data('round'), venue_id: $b.data('venue'), race_type: $b.data('race'), gender: $b.data('gender') }, {priority: 'event'});",
          race_click_id
        ),
        "  return false;",
        "});"
      ),
      class = "bm-dt"
    )
  }, server = FALSE)
  
  observeEvent(input$career_race_click, {
    x <- input$career_race_click
    req(x$series, x$round, x$venue_id, x$race_type, x$gender)
    
    st <- career_state(); req(st)
    st <- ensure_race_progress_in_state(st)
    
    st$calendar$current_race <- list(
      series   = as.character(x$series),
      round    = as.integer(x$round),
      venue_id = as.character(x$venue_id),
      race_type = as.character(x$race_type),
      gender    = as.character(x$gender)
    )
    
    career_state(st)
    
    # Navigation
    if (is.function(session$userData$set_mode)) {
      if (identical(as.character(x$race_type), "PU")) {
        session$userData$set_mode("career_race")
      } else {
        session$userData$set_mode("career_team_select")
      }
    }
  }, ignoreInit = TRUE)
  
}
