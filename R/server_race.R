# R/server_race.R
server_race <- function(input, output, session,
                        field_df,
                        field_events,
                        startlist_roster,
                        sim_time,
                        running,
                        results_shown,
                        race_phase,
                        sprint_results,
                        current_biathlete) {
  
  # Proxies MUST be created inside the server function
  startlist_proxy   <- DT::dataTableProxy("startlist")
  leaderboard_proxy <- DT::dataTableProxy("leaderboard")
  
  #For double clicking to go to biathlete page
  go_biathlete <- function(name) {
    if (is.null(name) || !nzchar(name)) return()
    current_biathlete(name)
    
    # update the search box (if it exists in UI)
    updateSelectizeInput(session, "bio_search", selected = name)
    
    # navigate
    updateTabsetPanel(session, "new_game_tabs", selected = "Biathlete")
  }
  
  observeEvent(input$startlist_dbl,         go_biathlete(input$startlist_dbl))
  observeEvent(input$leaderboard_dbl,       go_biathlete(input$leaderboard_dbl))
  observeEvent(input$startlist_editor_dbl,  go_biathlete(input$startlist_editor_dbl))
  
  #Footer for next race
  results_footer <- function(show_next) {
    if (isTRUE(show_next)) {
      tagList(
        actionButton("next_race", "Next race", class = "btn-primary"),
        modalButton("Close")
      )
    } else {
      modalButton("Close")
    }
  }
  
  #Show results modal function
  show_results_modal <- function(show_next = FALSE) {
    showModal(
      modalDialog(
        title = tags$div(
          style = "display:flex; align-items:center; justify-content:space-between;",
          tags$span("Results"),
          actionButton(
            "close_results",
            label = "\u00D7",
            class = "btn btn-link",
            style = "font-size:22px; line-height:22px; text-decoration:none; padding:0 6px;"
          )
        ),
        size = "l",
        easyClose = FALSE,
        footer = results_footer(show_next),
        DTOutput("results_table")
      )
    )
  }
  
  # Close results modal
  observeEvent(input$close_results, {
    removeModal()
  })
  
  #Show Results
  observeEvent(input$show_results, {
    req(field_events())
    st <- state()
    if (nrow(st) == 0) return()
    
    if (!all(st$status == "Finished")) {
      showModal(
        modalDialog(
          title = "Results",
          "Race not finished yet.",
          easyClose = TRUE,
          footer = modalButton("Close")
        )
      )
      return()
    }
    
    show_next <- identical(input$race_type, "SPPU") && race_phase() == "SPRINT"
    
    if (show_next && is.null(sprint_results())) {
      sprint_results(final_results())
    }
    
    show_results_modal(show_next = show_next)
  })
  
  # Shared state at sim_time (used for startlist + end-of-race detection)
  state <- reactive({
    req(field_events())
    deriveState(field_events(), sim_time())
  })
  
  # Clock
  output$clock_ui <- renderUI({
    t_str <- formatHMS(sim_time())
    
    tags$div(
      class = paste("race-clock", if (isTRUE(running())) "is-running" else "is-paused"),
      tags$div(class = "race-clock__label", "RACE TIME"),
      tags$div(class = "race-clock__time", t_str)
    )
  })
  
  # ----------------------------
  # Startlist DT (render once, then replaceData)
  # ----------------------------
  output$startlist <- DT::renderDT({
    empty <- tibble(
      nation = character(),
      fullName = character(),
      status = character(),
      checkpoint_label = character(),
      highlight = logical()
    )
    
    DT::datatable(
      empty,
      rownames = FALSE,
      escape = FALSE,
      colnames = c("", "Name", "Status", "Checkpoint", "highlight"),
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(
          list(targets = 4, visible = FALSE) # hide highlight
        ),
        rowCallback = JS(
          "function(row, data) {",
          "  if (data[4] === true) {",
          "    $(row).addClass('highlight-row');",
          "  }",
          "}"
        )
      )
    )
  })
  
  #Observe for the start list table
  observe({
    req(field_events())
    sel <- input$fav_nation %||% ""
    
    st <- state() |>
      mutate(
        nation_code = nation,
        nation = flag_img(nation, height = 14),
        highlight = (sel != "" & nation_code == sel)
      ) |>
      select(nation, fullName, status, checkpoint_label, highlight)
    
    DT::replaceData(
      startlist_proxy,
      st,
      resetPaging = FALSE,
      rownames = FALSE
    )
  })
  
  # ----------------------------
  # Leaderboard DT (render once, then replaceData)
  # ----------------------------
  output$leaderboard <- DT::renderDT({
    empty <- tibble(
      rank = character(),
      fullName = character(),
      nation = character(),
      checkpoint_label = character(),
      split = character(),
      cumulative = character(),
      gap = character(),
      misses_cp = character(),
      misses_total = character(),
      highlight = logical()
    )
    
    DT::datatable(
      empty,
      rownames = FALSE,
      escape = FALSE,
      colnames = c("Rank", "Name", "Country", "Checkpoint", "Split", "Cumulative Time", "Gap", "Misses", "Total Misses", "highlight"),
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(
          list(targets = 9, visible = FALSE)
        ),
        rowCallback = JS(
          "function(row, data) {",
          "  if (data[9] === true) {",
          "    $(row).addClass('highlight-row');",
          "  }",
          "}"
        )
      )
    )
  })
  
  #Observer for updating leaderboard dropdown
  observeEvent(field_events(), {
    ev <- field_events()
    req(ev)
    
    checkpoints <- ev |>
      distinct(checkpoint_index, checkpoint_label) |>
      arrange(checkpoint_index)
    
    choices <- setNames(checkpoints$checkpoint_index, checkpoints$checkpoint_label)
    
    updateSelectInput(
      session,
      "checkpoint_view",
      choices = choices,
      selected = max(checkpoints$checkpoint_index)
    )
  })
  
  #Observer for leaderboard
  observe({
    ev <- field_events()
    req(ev, input$checkpoint_view)
    
    t <- sim_time()
    k <- as.integer(input$checkpoint_view)
    
    ev2 <- ev |> mutate(segment_seconds = as.numeric(segment_seconds))
    
    cumulativeTime <- ev2 |>
      filter(checkpoint_type %in% c("LAP", "SHOOT"), checkpoint_index <= k, t_end <= t) |>
      group_by(fullName, nation, start_offset) |>
      summarise(
        cum_seconds = sum(segment_seconds, na.rm = TRUE),
        completed_k = any(checkpoint_index == k),
        .groups = "drop"
      ) |>
      filter(completed_k) |>
      select(-completed_k)
    
    split <- ev2 |>
      filter(checkpoint_type %in% c("LAP", "SHOOT"), checkpoint_index == k, t_end <= t) |>
      group_by(fullName, nation) |>
      slice_min(order_by = t_end, n = 1, with_ties = FALSE) |>
      ungroup() |>
      transmute(
        fullName,
        nation,
        checkpoint_label,
        split_seconds = segment_seconds,
        misses_cp = replace_na(misses, 0L)
      )
    
    #If no athletes have reached the checkpoint yet
    if (nrow(cumulativeTime) == 0 || nrow(split) == 0) {
      lb_out <- tibble(
        rank = "—",
        fullName = "No athletes yet",
        nation = "—",
        checkpoint_label = "—",
        split = "—",
        cumulative = "—",
        gap = "—",
        misses_cp = "—",
        misses_total = "—",
        highlight = FALSE
      )
      
      DT::replaceData(leaderboard_proxy, lb_out, resetPaging = FALSE, rownames = FALSE)
      return()
    }
    
    misses_total <- ev2 |>
      filter(checkpoint_type == "SHOOT", checkpoint_index <= k, t_end <= t) |>
      group_by(fullName) |>
      summarise(misses_total = sum(replace_na(misses, 0L)), .groups = "drop")
    
    lb <- split |>
      inner_join(cumulativeTime, by = c("fullName", "nation")) |>
      left_join(misses_total, by = "fullName") |>
      mutate(misses_total = replace_na(misses_total, 0L))

    is_pursuit <- identical(race_phase(), "PURSUIT")
    
    lb <- lb |>
      mutate(
        time_for_rank = if (is_pursuit) start_offset + cum_seconds else cum_seconds
      ) |>
      arrange(time_for_rank) |>
      mutate(rank_now = row_number())
    
    # compute previous checkpoint ranks (k-1), except for Lap 1 (k == 1)
    rank_arrow <- rep("", nrow(lb))
    
    if (k > 1) {
      prev_k <- k - 1
      
      prev_cum <- ev2 |>
        filter(checkpoint_type %in% c("LAP", "SHOOT"), checkpoint_index <= prev_k, t_end <= t) |>
        group_by(fullName, nation, start_offset) |>
        summarise(
          cum_seconds = sum(segment_seconds, na.rm = TRUE),
          completed_prev = any(checkpoint_index == prev_k),
          .groups = "drop"
        ) |>
        filter(completed_prev) |>
        select(-completed_prev) |>
        mutate(
          time_for_rank_prev = if (is_pursuit) start_offset + cum_seconds else cum_seconds
        ) |>
        arrange(time_for_rank_prev) |>
        mutate(rank_prev = row_number()) |>
        select(fullName, nation, rank_prev)
      
      lb <- lb |>
        left_join(prev_cum, by = c("fullName", "nation"))
      
      delta <- lb$rank_prev - lb$rank_now
      magnitude <- abs(delta)
      
      rank_arrow <- ifelse(
        is.na(delta) | delta == 0,
        "<span style='color:#777;'>\u2192 0</span>", #Gray
        ifelse(
          delta > 0,
          paste0("<span style='color:#1a8f2a;'>\u25B2 ", magnitude, "</span>"), #Green
          paste0("<span style='color:#c62828;'>\u25BC ", magnitude, "</span>")  #Red
        )
      )
    }
    
    lb <- lb |>
      mutate(
        rank = paste0(
          "<span style='display:inline-flex; align-items:center; gap:4px; min-width:70px; white-space:nowrap;'>",
          "<span>", rank_now, "</span>",
          rank_arrow,
          "</span>"
        )  # inline arrow
      )
    
    leader_time <- min(lb$time_for_rank, na.rm = TRUE)
    sel <- input$fav_nation %||% ""
    
    lb_out <- lb |>
      mutate(
        gap = ifelse(rank == 1, "—", paste0("+", formatMS(time_for_rank - leader_time))),
        split = formatHMS(split_seconds),
        cumulative = formatHMS(time_for_rank),
        nation_code = nation,
        nation = flag_img(nation, height = 14),
        highlight = (sel != "" & nation_code == sel)
      ) |>
      select(rank, fullName, nation, checkpoint_label, split, cumulative, gap, misses_cp, misses_total, highlight)
    
    DT::replaceData(leaderboard_proxy, lb_out, resetPaging = FALSE, rownames = FALSE)
  })
  
  # ----------------------------
  # Range Feed
  # ----------------------------
  output$range_feed <- renderUI({
    ev <- field_events()
    req(ev)
    
    t <- sim_time()
    
    time_leaving_range <- 5
    freeze_after_finish <- 8
    
    active <- ev |>
      filter(checkpoint_type == "SHOOT") |>
      arrange(fullName, checkpoint_index) |>
      group_by(fullName) |>
      mutate(shoot_stage = row_number()) |>
      ungroup() |>
      mutate(
        shoot_end = t_start + map_dbl(shot_times, sum) + time_leaving_range,
        display_end = shoot_end + freeze_after_finish
      ) |>
      filter(t_start <= t, t <= display_end) |>
      arrange(t_start)
    
    if (nrow(active) == 0) {
      return(tags$div(style = "padding:10px; color:#666;", "No athletes currently on the range"))
    }
    
    rows <- lapply(seq_len(nrow(active)), function(i) {
      a <- active[i, ]
      
      stimes <- a$shot_times[[1]]
      shits  <- a$shot_hits[[1]]
      
      shot_end_times <- a$t_start + cumsum(stimes)
      finished_shooting <- t >= (a$shoot_end)
      
      shot_states <- lapply(seq_len(5), function(j) {
        if (finished_shooting || t >= shot_end_times[j]) {
          isTRUE(shits[j])
        } else {
          "pending"
        }
      })
      
      sel <- input$fav_nation %||% ""
      
      make_range_row(
        a$fullName,
        a$nation,
        shot_states,
        shoot_stage = a$shoot_stage,
        highlight = (sel != "" && a$nation == sel)
      )
    })
    
    tags$div(rows)
  })
  
  # ----------------------------
  # Playback controls
  # ----------------------------
  observeEvent(input$start_pause, {
    running(!running())
    updateActionButton(session, "start_pause", label = if (running()) "Pause" else "Start")
  })
  
  observeEvent(input$reset, {
    sim_time(0)
    running(FALSE)
    updateActionButton(session, "start_pause", label = "Start")
  })
  
  #Runs an update every half a second
  observe({
    invalidateLater(500, session)
    req(field_events())
    
    if (running()) {
      sim_time(isolate(sim_time()) + 0.5 * input$speed)
    }
  })
  
  # ----------------------------
  # Sprint & Pursuit
  # ----------------------------
  #Observer for next race button
  observeEvent(input$next_race, {
    req(race_phase() == "SPRINT")
    req(!is.null(sprint_results()))
    
    sr <- sprint_results() |> arrange(rank) |> slice_head(n = 60)
    if (nrow(sr) == 0) return()
    
    # build offsets from sprint gaps
    leader_time <- sr$race_seconds[1]
    offsets <- pmax(0, sr$race_seconds - leader_time)
    
    race_df <- apply_venue_to_field(field_df(), input$venue_id)
    
    ev_pu <- simulateFieldEventsWithOffsets(
      race_df,
      race_type = "PU",
      names = sr$fullName,
      start_offsets_sec = offsets
    )
    
    # update state for pursuit
    field_events(ev_pu)
    sim_time(0)
    running(FALSE)
    results_shown(FALSE)
    race_phase("PURSUIT")
    
    # update startlist_roster to match pursuit starters
    roster_pu <- field_df() |>
      filter(fullName %in% sr$fullName) |>
      right_join(sr |> select(fullName), by = "fullName") |>
      mutate(order = row_number()) |>
      select(fullName, nation, gender, order)
    
    startlist_roster(roster_pu)
    
    removeModal()
    updateActionButton(session, "start_pause", label = "Start")
  })
  
  
  # ----------------------------
  # Final results + modal on completion
  # ----------------------------
  final_results <- reactive({
    ev <- field_events()
    req(ev)
    
    is_pursuit <- identical(race_phase(), "PURSUIT")
    
    finishers <- ev |>
      group_by(fullName, nation, start_offset) |>
      summarise(finish_time_abs = max(t_end), .groups = "drop") |>
      mutate(
        race_seconds = if (is_pursuit) finish_time_abs else (finish_time_abs - start_offset)
      )
    
    shoot_misses <- ev |>
      filter(checkpoint_type == "SHOOT") |>
      arrange(fullName, checkpoint_index) |>
      group_by(fullName) |>
      summarise(
        misses_vec = list(replace_na(misses, 0L)),
        total_misses = sum(replace_na(misses, 0L)),
        .groups = "drop"
      )
    
    out <- finishers |>
      left_join(shoot_misses, by = "fullName") |>
      mutate(
        misses_vec = map(misses_vec, ~ .x %||% integer(0)),
        shooting = map_chr(misses_vec, ~ paste(.x, collapse = "+"))
      ) |>
      arrange(race_seconds)
    
    leader_time <- min(out$race_seconds, na.rm = TRUE)
    
    out |>
      mutate(
        rank = row_number(),
        gap_seconds = race_seconds - leader_time,
        gap = ifelse(rank == 1, "—", paste0("+", formatMS(gap_seconds))),
        country = flag_img(nation, height = 16),
        total_misses = replace_na(total_misses, 0L)
      ) |>
      select(rank, country, nation, fullName, shooting, total_misses, gap, race_seconds)
  })
  
  output$results_table <- DT::renderDT({
    df <- final_results()
    sel <- input$fav_nation %||% ""
    
    df_out <- df |>
      mutate(
        nation_code = nation,
        highlight = (sel != "" & nation_code == sel)
      ) |>
      transmute(
        rank = rank,
        country = country,
        name = fullName,
        shooting = shooting,
        total_misses = total_misses,
        gap = gap,
        highlight = highlight
      )
    
    DT::datatable(
      df_out,
      rownames = FALSE,
      escape = FALSE,
      colnames = c("Rank", "Country", "Name", "Shooting", "Total Misses", "Gap", "highlight"),
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(list(targets = 6, visible = FALSE)),
        rowCallback = JS(
          "function(row, data) {",
          "  if (data[6] === true) {",
          "    $(row).addClass('highlight-row');",
          "  }",
          "}"
        )
      )
    )
  })
  
  #Observer for when race is finished
  observe({
    req(field_events())
    if (results_shown()) return()
    
    st <- state()
    if (nrow(st) == 0) return()
    
    if (all(st$status == "Finished")) {
      results_shown(TRUE)
      running(FALSE)
      updateActionButton(session, "start_pause", label = "Start")
      
      show_next <- identical(input$race_type, "SPPU") && race_phase() == "SPRINT"
      
      if (show_next) {
        sprint_results(final_results())
      }
      
      show_results_modal(show_next = show_next)
    }
  })
  
  output$startlist_title <- renderUI({
    rt <- input$race_type
    phase <- race_phase()
    
    race_label <- if (identical(rt, "IN")) {
      "Individual"
    } else if (identical(rt, "SI")) {
      "Short Individual"
    } else if (identical(rt, "SP")) {
      "Sprint"
    } else if (identical(rt, "MS")) {
      "Mass Start"
    } else if (identical(rt, "M6")) {
      "Mass Start 60"
    } else if (identical(rt, "RL")) {
      "Relay"
    } else if (identical(rt, "SPPU")) {
      if (identical(phase, "PURSUIT")) "Pursuit" else "Sprint"
    } else {
      if (is.null(rt)) "" else as.character(rt)
    }
    
    distance_km <- NA_real_

    if (identical(input$race_type, "SPPU")) {
      if (identical(race_phase(), "PURSUIT")) {
        distance_race_type <- "PU"
      } else {
        distance_race_type <- "SP"
      }
    } else {
      distance_race_type <- input$race_type
    }
    
    details <- getRaceDetails(distance_race_type, input$gender)
    distance_km <- details$ski_length * details$ski_laps
    distance_km <- round(distance_km, 1)
    
    # Venue lookup
    venue_name <- input$venue_id %||% ""
    venue_country <- ""
    
    if (exists("venue_details", inherits = TRUE) &&
        is.data.frame(venue_details) &&
        nrow(venue_details) > 0 &&
        !is.null(input$venue_id) && nzchar(input$venue_id)) {
      
      v <- venue_details |> filter(venue_id == input$venue_id) |> slice(1)
      
      if (nrow(v) == 1) {
        venue_name <- v$name[[1]] %||% venue_name
        venue_country <- v$country[[1]] %||% ""
      }
    }
    
    # Flag image for the venue's country
    flag <- if (nzchar(venue_country)) HTML(flag_img(venue_country, height = 14)) else NULL
    
    # Render: Startlist - [flag] Venue Name - Race Type
    h4(
      tags$span(
        style = "display:flex; align-items:center; gap:8px; flex-wrap:wrap;",
        tags$span("Startlist -"),
        flag,
        tags$span(venue_name),
        tags$span("-"),
        tags$span(paste0(race_label, if (!is.na(distance_km)) paste0(" ", distance_km, "km") else "")
        )
      )
    )
  })

}  


