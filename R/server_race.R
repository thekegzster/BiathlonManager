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
  
  # Holds the most recent displayed DT data
  startlist_view_data   <- reactiveVal(NULL)
  leaderboard_view_data <- reactiveVal(NULL)
  
  # Who is shown in the in-race "Biathlete Viewer"
  viewer_biathlete <- reactiveVal("")
  
  # Which "screen" inside race are we on?
  # values: "race" | "results"
  race_view <- reactiveVal("race")
  
  # expose to UI conditionalPanel via output binding
  output$race_view <- reactive({ race_view() })
  outputOptions(output, "race_view", suspendWhenHidden = FALSE)
  
  # --- Ensure career races always start on Setup + in-race view ---
  last_mode <- reactiveVal(NULL)
  
  observe({
    cur_mode <- if (is.function(session$userData$get_mode)) session$userData$get_mode() else NULL
    
    if (!identical(cur_mode, last_mode())) {
      last_mode(cur_mode)
      
      if (identical(cur_mode, "career_race")) {
        # Always reset to the in-race view (not results) when entering career race mode
        race_view("race")
        results_shown(FALSE)
        running(FALSE)
        
        # Force tabs to start on Setup for every career race entry
        updateTabsetPanel(session, "career_race_tabs", selected = "Setup")
      }
    }
  })
  
  #For double clicking to go to biathlete page
  go_biathlete <- function(name) {
    if (is.null(name) || !nzchar(name)) return()
    current_biathlete(name)
    
    # update the search box (if it exists in UI)
    updateSelectizeInput(session, "bio_search", selected = name)
    
    # navigate to biathlete page
    tab_id <- "new_game_tabs"
    if (is.function(session$userData$get_mode) && identical(session$userData$get_mode(), "career_race")) {
      tab_id <- "career_race_tabs"
    }
    updateTabsetPanel(session, tab_id, selected = "Biathlete")
    
  }

observeEvent(input$startlist_dbl,         go_biathlete(input$startlist_dbl))
  observeEvent(input$leaderboard_dbl,       go_biathlete(input$leaderboard_dbl))
  observeEvent(input$startlist_editor_dbl,  go_biathlete(input$startlist_editor_dbl))
  
  #Show Results
  observeEvent(input$show_results, {
    # If currently on race screen → go to results
    if (race_view() == "race") {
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
      
      race_view("results")
    } else {
      # If already on results screen → go back to race
      race_view("race")
    }
  }, ignoreInit = TRUE)
  
  output$show_results_btn <- renderUI({
    label <- if (race_view() == "race") "Show results" else "Back to race"
    actionButton("show_results", label)
  })
  
  observeEvent(input$back_to_race, {
    race_view("race")
  }, ignoreInit = TRUE)
  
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
  
  #Observer for rows selected in startlist
  observeEvent(input$startlist_rows_selected, {
    idx <- input$startlist_rows_selected[1]
    dat <- startlist_view_data()
    if (is.null(dat) || length(idx) == 0) return()
    
    nm <- dat$fullName_raw[idx] %||% ""
    if (nzchar(nm)) viewer_biathlete(nm)
  }, ignoreInit = TRUE)
  
  #Observer for rows selected in leaderboard
  observeEvent(input$leaderboard_rows_selected, {
    idx <- input$leaderboard_rows_selected[1]
    dat <- leaderboard_view_data()
    if (is.null(dat) || length(idx) == 0) return()
    
    nm <- dat$fullName_raw[idx] %||% ""
    if (nzchar(nm)) viewer_biathlete(nm)
  }, ignoreInit = TRUE)
  
  #Biathlete Viewer
  output$biathlete_viewer <- renderUI({
    nm <- viewer_biathlete()
    
    if (is.null(nm) || !nzchar(nm)) {
      return(
        tags$div(
          class = "bm-bio bm-bio--compact",
          tags$div(
            class = "bio-wrap",
            tags$div(class = "bio-empty", "Click a biathlete in the Startlist or Leaderboard to view ratings.")
          )
        )
      )
    }
    
    df <- field_df()
    req(df)
    
    df1 <- df |>
      filter(fullName == nm) |>
      slice(1)
    
    if (nrow(df1) == 0) {
      return(
        tags$div(
          class = "bm-bio bm-bio--compact",
          tags$div(
            class = "bio-wrap",
            tags$div(class = "bio-error", "Biathlete not found in the current field.")
          )
        )
      )
    }
    
    safe_chr <- function(x) { if (is.null(x)) "" else as.character(x)[1] }
    num1 <- function(x) { if (is.null(x) || length(x) == 0) return(NA_real_); suppressWarnings(as.numeric(x[[1]])) }
    clamp <- function(x, lo = 0, hi = 99) { if (is.na(x)) return(NA_real_); max(lo, min(hi, x)) }
    
    rating_tier <- function(r) {
      if (is.na(r)) return(list(name="N/A", bg="linear-gradient(135deg, #f3f4f6, #e5e7eb)", border="#d1d5db", fg="#6b7280", glow="0 0 0 0 rgba(0,0,0,0)"))
      if (r >= 90) return(list(name="Platinum", bg="linear-gradient(135deg, #B8E6FF, #68C5EA)", border="#8BBBD4", fg="#0f172a", glow="0 8px 24px rgba(148,163,184,0.35)"))
      if (r >= 80) return(list(name="Gold",     bg="linear-gradient(135deg, #fff7cc, #D1A32E)", border="#D1A32E", fg="#3b2f00", glow="0 8px 24px rgba(244,196,48,0.35)"))
      if (r >= 70) return(list(name="Silver",   bg="linear-gradient(135deg, #FFFFFF, #A2A6A5)", border="#D9DEDD", fg="#111827", glow="0 8px 24px rgba(148,163,184,0.28)"))
      if (r >= 60) return(list(name="Bronze",   bg="linear-gradient(135deg, #f2d2b6, #A55613)", border="#A55613", fg="#1f130a", glow="0 8px 24px rgba(139,90,43,0.25)"))
      return(list(name="Gray", bg="linear-gradient(135deg, #9DA3B3, #9DA3B3)", border="#9DA3B3", fg="#111827", glow="0 8px 24px rgba(156,163,175,0.25)"))
    }
    
    medal_circle <- function(label, value) {
      r <- clamp(value, 0, 99)
      t <- rating_tier(r)
      display_val <- if (is.na(r)) "—" else sprintf("%d", as.integer(round(r)))
      
      tags$div(
        class = "bio-card",
        tags$div(
          class = "bio-card-top",
          tags$div(
            class = "bio-medal",
            style = paste0(
              "background:", t$bg, ";",
              "border-color:", t$border, ";",
              "color:", t$fg, ";",
              "box-shadow:", t$glow, ";"
            ),
            tags$div(class = "bio-medal-value", display_val),
            tags$div(class = "bio-medal-tier", t$name)
          ),
          tags$div(
            class = "bio-card-meta",
            tags$div(class = "bio-card-label", label)
          )
        )
      )
    }
    
    nation <- safe_chr(df1$nation)
    gender <- safe_chr(df1$gender)
    
    ski_rating         <- num1(df1[["ski_rating"]])
    shoot_acc_rating   <- num1(df1[["shoot_accuracy_rating"]])
    shoot_speed_rating <- num1(df1[["shoot_speed_rating"]])
    overall_rating     <- num1(df1[["overall_rating"]])
    
    tags$div(
      class = "bm-bio bm-bio--compact",
      tags$div(
        class = "bio-wrap",
        tags$div(
          class = "bio-header",
          if (nzchar(nation)) tags$img(src = paste0("CountryFlags/", nation, ".png"), height = 24, class = "bio-flag"),
          tags$div(
            tags$div(class = "bio-name", nm),
            tags$div(class = "bio-sub", paste0(nation, if (nzchar(gender)) paste0(" • ", gender) else ""))
          )
        ),
        tags$div(class = "bio-hr"),
        tags$div(
          class = "bio-grid",
          medal_circle("Ski Rating",          ski_rating),
          medal_circle("Shooting Accuracy",   shoot_acc_rating),
          medal_circle("Shooting Speed",      shoot_speed_rating),
          medal_circle("Overall Rating",      overall_rating)
        )
      )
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
      highlight = logical(),
      fullName_raw = character()
    )
    
    DT::datatable(
      empty,
      rownames = FALSE,
      escape = FALSE,
      colnames = c("", "Name", "Status", "highlight", "fullName_raw"),
      selection = "single",
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(
          list(targets = 3, visible = FALSE), # hide highlight
          list(targets = 4, visible = FALSE)  # hide fullName_raw
        ),
        rowCallback = JS(
          "function(row, data) {",
          "  if (data[3] === true) {",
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
    rt  <- input$race_type %||% ""
    
    st_state <- state() |>
      select(nation, fullName, status)
    
    # -----------------------
    # Relay startlist display
    # -----------------------
    if (identical(rt, "RL")) {
      roster <- startlist_roster()
      req(roster)
      
      # Ensure legs exist; if not, fall back to flat state display
      if (!all(c("nation", "fullName", "leg") %in% names(roster))) {
        st <- st_state |>
          mutate(
            nation_code = nation,
            nation = flag_img(nation, height = 14),
            highlight = (sel != "" & nation_code == sel),
            fullName_raw = fullName
          ) |>
          select(nation, fullName, status, highlight, fullName_raw)
        
        startlist_view_data(st)
        
        DT::replaceData(startlist_proxy, st, resetPaging = FALSE, rownames = FALSE)
        return()
      }
      
      # Join roster ordering/legs onto the live state status/checkpoint
      joined <- roster |>
        select(nation, fullName, leg) |>
        left_join(st_state, by = c("nation", "fullName")) |>
        arrange(nation, leg)
      
      # Build display with team header rows + indented athlete rows
      st <- joined |>
        group_by(nation) |>
        summarise(rows = list({
          nat <- first(nation)
          
          # Header row (team row)
          header <- tibble(
            nation = flag_img(nat, height = 14),
            fullName = paste0("<span style='font-weight:800;'>", nat, "</span>"),
            status = "",
            nation_code = nat,
            fullName_raw = ""
          )
          
          # Athlete rows (indented, with leg label)
          athletes <- tibble(
            nation = "",
            fullName = paste0(
              "<span style='padding-left:18px; display:inline-block;'>",
              "<span class='pill pill-bib'>L", leg, "</span> ",
              fullName,
              "</span>"
            ),
            status = status %||% "",
            nation_code = nat,
            fullName_raw = fullName
          )
          
          bind_rows(header, athletes)
        }), .groups = "drop") |>
        pull(rows) |>
        bind_rows() |>
        mutate(
          highlight = (sel != "" & nation_code == sel)
        ) |>
        select(nation, fullName, status, highlight, fullName_raw)
      
      startlist_view_data(st)
      
      DT::replaceData(startlist_proxy, st, resetPaging = FALSE, rownames = FALSE)
      return()
    }
    
    # -----------------------
    # Default (non-relay)
    # -----------------------
    st <- st_state |>
      mutate(
        nation_code = nation,
        nation = flag_img(nation, height = 14),
        highlight = (sel != "" & nation_code == sel),
        fullName_raw = fullName
      ) |>
      select(nation, fullName, status, highlight, fullName_raw)
    
    startlist_view_data(st)
    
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
      split = character(),
      cumulative = character(),
      gap = character(),
      misses_cp = character(),
      misses_total = character(),
      highlight = logical(),
      fullName_raw = character()
    )
    
    DT::datatable(
      empty,
      rownames = FALSE,
      escape = FALSE,
      colnames = c("Rank", "Name", "Country", "Split", "Cumulative Time", 
                   "Gap", "Misses", "Total Misses", "highlight", "fullName_raw"),
      selection = "single",
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(
          list(targets = 8, visible = FALSE), #hide highlight row
          list(targets = 9, visible = FALSE) #hide fullName_raw
        ),
        rowCallback = JS(
          "function(row, data) {",
          "  if (data[8] === true) {",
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
    
    t  <- sim_time()
    k  <- as.integer(input$checkpoint_view)
    rt <- input$race_type %||% ""
    
    ev2 <- ev |> mutate(segment_seconds = as.numeric(segment_seconds))
    
    # ============================================================
    # RELAY: rank by TEAM cumulative time (not fastest leg athlete)
    # ============================================================
    if (identical(rt, "RL")) {
      
      # Team has "reached checkpoint k" if any event exists at k (by time t).
      # Team time at checkpoint view is the latest t_end achieved up to k.
      team_progress <- ev2 |>
        filter(checkpoint_type %in% c("LAP", "SHOOT"),
               checkpoint_index <= k,
               t_end <= t) |>
        group_by(nation) |>
        summarise(
          time_for_rank = max(t_end, na.rm = TRUE),
          completed_k   = any(checkpoint_index == k),
          .groups = "drop"
        ) |>
        filter(completed_k) |>
        select(-completed_k)
      
      # The row we display for a team at checkpoint k:
      # pick the earliest t_end at checkpoint k (should be that team's active leg athlete)
      team_split <- ev2 |>
        filter(checkpoint_type %in% c("LAP", "SHOOT"),
               checkpoint_index == k,
               t_end <= t) |>
        group_by(nation) |>
        slice_min(order_by = t_end, n = 1, with_ties = FALSE) |>
        ungroup() |>
        transmute(
          nation,
          fullName,
          split_seconds = segment_seconds,
          misses_cp = replace_na(misses, 0L)
        )
      
      # Team total misses up to k (sum of shooting misses across legs)
      misses_total <- ev2 |>
        filter(checkpoint_type == "SHOOT",
               checkpoint_index <= k,
               t_end <= t) |>
        group_by(nation) |>
        summarise(misses_total = sum(replace_na(misses, 0L)), .groups = "drop")
      
      # If no teams have reached the checkpoint yet
      if (nrow(team_progress) == 0 || nrow(team_split) == 0) {
        lb_out <- tibble(
          rank = "—",
          fullName = "No teams yet",
          nation = "—",
          split = "—",
          cumulative = "—",
          gap = "—",
          misses_cp = "—",
          misses_total = "—",
          highlight = FALSE,
          fullName_raw = ""
        )
        
        leaderboard_view_data(lb_out)
        DT::replaceData(leaderboard_proxy, lb_out, resetPaging = FALSE, rownames = FALSE)
        return()
      }
      
      lb <- team_split |>
        inner_join(team_progress, by = "nation") |>
        left_join(misses_total, by = "nation") |>
        mutate(misses_total = replace_na(misses_total, 0L)) |>
        arrange(time_for_rank) |>
        mutate(rank_now = row_number())
      
      # compute previous checkpoint ranks (k-1), except for Lap 1 (k == 1)
      rank_arrow <- rep("", nrow(lb))
      
      if (k > 1) {
        prev_k <- k - 1
        
        prev_rank <- ev2 |>
          filter(checkpoint_type %in% c("LAP", "SHOOT"),
                 checkpoint_index <= prev_k,
                 t_end <= t) |>
          group_by(nation) |>
          summarise(
            time_for_rank_prev = max(t_end, na.rm = TRUE),
            completed_prev = any(checkpoint_index == prev_k),
            .groups = "drop"
          ) |>
          filter(completed_prev) |>
          arrange(time_for_rank_prev) |>
          mutate(rank_prev = row_number()) |>
          select(nation, rank_prev)
        
        lb <- lb |>
          left_join(prev_rank, by = "nation")
        
        delta <- lb$rank_prev - lb$rank_now
        magnitude <- abs(delta)
        
        rank_arrow <- ifelse(
          is.na(delta) | delta == 0,
          "<span style='color:#777;'>\u2192 0</span>",
          ifelse(
            delta > 0,
            paste0("<span style='color:#1a8f2a;'>\u25B2 ", magnitude, "</span>"),
            paste0("<span style='color:#c62828;'>\u25BC ", magnitude, "</span>")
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
          )
        )
      
      # ----- Format output -----
      leader_time <- min(lb$time_for_rank, na.rm = TRUE)
      sel <- input$fav_nation %||% ""
      
      lb_out <- lb |>
        mutate(
          fullName_raw = fullName,
          gap = ifelse(rank_now == 1, "—", paste0("+", formatMS(time_for_rank - leader_time))),
          split = formatHMS(split_seconds),
          cumulative = formatHMS(time_for_rank),
          nation_code = nation,
          nation = flag_img(nation, height = 14),
          highlight = (sel != "" & nation_code == sel)
        ) |>
        select(rank, fullName, nation, split, cumulative, gap, misses_cp, misses_total, highlight, fullName_raw)
      
      DT::replaceData(leaderboard_proxy, lb_out, resetPaging = FALSE, rownames = FALSE)
      return()
    }
    
    # ============================================================
    # NON-RELAY: your existing per-athlete logic (unchanged)
    # ============================================================
    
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
        split_seconds = segment_seconds,
        misses_cp = replace_na(misses, 0L)
      )
    
    #If no athletes have reached the checkpoint yet
    if (nrow(cumulativeTime) == 0 || nrow(split) == 0) {
      lb_out <- tibble(
        rank = "—",
        fullName = "No athletes yet",
        nation = "—",
        split = "—",
        cumulative = "—",
        gap = "—",
        misses_cp = "—",
        misses_total = "—",
        highlight = FALSE,
        fullName_raw = ""
      )
      
      leaderboard_view_data(lb_out)
      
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
        select(-completed_prev)
      
      prev_lb <- split |>
        inner_join(prev_cum, by = c("fullName", "nation")) |>
        mutate(
          time_for_rank = if (is_pursuit) start_offset + cum_seconds else cum_seconds
        ) |>
        arrange(time_for_rank) |>
        mutate(rank_prev = row_number()) |>
        select(fullName, rank_prev)
      
      lb <- lb |>
        left_join(prev_lb, by = "fullName")
      
      delta <- lb$rank_prev - lb$rank_now
      magnitude <- abs(delta)
      
      rank_arrow <- ifelse(
        is.na(delta) | delta == 0,
        "<span style='color:#777;'>\u2192 0</span>",
        ifelse(
          delta > 0,
          paste0("<span style='color:#1a8f2a;'>\u25B2 ", magnitude, "</span>"),
          paste0("<span style='color:#c62828;'>\u25BC ", magnitude, "</span>")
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
        )
      )
    
    leader_time <- min(lb$time_for_rank, na.rm = TRUE)
    sel <- input$fav_nation %||% ""
    
    lb_out <- lb |>
      mutate(
        fullName_raw = fullName,
        gap = ifelse(rank_now == 1, "—", paste0("+", formatMS(time_for_rank - leader_time))),
        split = formatHMS(split_seconds),
        cumulative = formatHMS(time_for_rank),
        nation_code = nation,
        nation = flag_img(nation, height = 14),
        highlight = (sel != "" & nation_code == sel)
      ) |>
      select(rank, fullName, nation, split, cumulative, gap, misses_cp, misses_total, highlight, fullName_raw)
    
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
      
      # Always render 5 targets
      n_targets <- 5L
      n_shots   <- length(stimes)
      
      # How many shots have actually "completed" by time t?
      shots_done <- sum(t >= shot_end_times)
      
      # Initial 5-shot outcomes (known only once each shot completes)
      first5_known <- pmin(shots_done, 5L)
      first5_hits  <- rep(NA, 5L)
      if (first5_known > 0) {
        first5_hits[1:first5_known] <- as.logical(shits[1:first5_known])
      }
      
      # Which targets were missed in the first 5
      missed_targets <- which(!is.na(first5_hits) & first5_hits == FALSE)
      
      # Extra shots completed so far
      extra_done <- max(0L, shots_done - 5L)
      extra_hits <- logical(0)
      if (extra_done > 0 && n_shots > 5) {
        extra_hits <- as.logical(shits[6:min(5 + extra_done, n_shots)])
      }
      
      # Each TRUE extra hit clears ONE missed target (in order)
      cleared_n <- sum(extra_hits, na.rm = TRUE)
      cleared_targets <- missed_targets[seq_len(min(length(missed_targets), cleared_n))]
      
      # Determine per-target display state:
      shot_states <- vector("list", n_targets)
      
      for (j in seq_len(n_targets)) {
        
        # not yet shot
        if (j > first5_known) {
          shot_states[[j]] <- "pending"
          next
        }
        
        # initial hit
        if (isTRUE(first5_hits[j])) {
          shot_states[[j]] <- TRUE
          next
        }
        
        # initial miss: maybe cleared by extra shots
        if (j %in% cleared_targets) {
          shot_states[[j]] <- TRUE
        } else {
          # if shooting still ongoing -> recoverable miss / if finished -> penalty loop
          shot_states[[j]] <- if (!finished_shooting) "spare" else FALSE
        }
      }
      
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
    
    rt <- input$race_type
    is_pursuit <- identical(race_phase(), "PURSUIT")
    
    # ----------------------------
    # RELAY: TEAM results
    # ----------------------------
    if (identical(rt, "RL")) {
      
      teams <- ev |>
        group_by(nation) |>
        summarise(
          finish_time_abs = max(t_end, na.rm = TRUE),
          .groups = "drop"
        ) |>
        arrange(finish_time_abs)
      
      shoot_totals <- ev |>
        filter(checkpoint_type == "SHOOT") |>
        mutate(
          penalty_loops = replace_na(misses, 0L),
          shots_taken   = purrr::map_int(shot_times, length),
          extra_rounds  = pmax(0L, shots_taken - 5L)
        ) |>
        group_by(nation) |>
        summarise(
          penalty_loops = sum(penalty_loops, na.rm = TRUE),
          extra_rounds  = sum(extra_rounds,  na.rm = TRUE),
          .groups = "drop"
        )
      
      out <- teams |>
        left_join(shoot_totals, by = "nation") |>
        mutate(
          penalty_loops = replace_na(penalty_loops, 0L),
          extra_rounds  = replace_na(extra_rounds,  0L),
          shooting      = paste0(penalty_loops, "+", extra_rounds)
        ) |>
        arrange(finish_time_abs)
      
      leader_time <- out$finish_time_abs[1]
      
      out |>
        mutate(
          rank = row_number(),
          gap_seconds = finish_time_abs - leader_time,
          gap = ifelse(rank == 1, "—", paste0("+", formatMS(gap_seconds))),
          country = flag_img(nation, height = 16)
        ) |>
        select(rank, country, nation, shooting, penalty_loops, extra_rounds, gap, finish_time_abs)
    }
    
    # ----------------------------
    # NON-RELAY: your existing logic
    # ----------------------------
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
    rt  <- input$race_type %||% ""
    
    if (identical(rt, "RL")) {
      
      df_out <- df |>
        mutate(
          nation_code = nation,
          highlight = (sel != "" & nation_code == sel)
        ) |>
        transmute(
          rank = rank,
          country = country,
          team = nation,
          shooting = shooting,
          gap = gap,
          highlight = highlight
        )
      
      return(DT::datatable(
        df_out,
        rownames = FALSE,
        escape = FALSE,
        colnames = c("Rank", "Country", "Team", "PL+ER", "Gap", "highlight"),
        options = list(
          dom = "t",
          paging = FALSE,
          ordering = FALSE,
          columnDefs = list(list(targets = 5, visible = FALSE)),
          rowCallback = JS(
            "function(row, data) {",
            "  if (data[5] === true) {",
            "    $(row).addClass('highlight-row');",
            "  }",
            "}"
          )
        )
      ))
    }
    
    # Non-relay (your existing table structure)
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
      
      # NEW: go to results "mode"
      race_view("results")
    }
  })
  
  observeEvent(input$finish_race, {
    # Only relevant in career race mode
    if (!is.function(session$userData$get_mode) || !identical(session$userData$get_mode(), "career_race")) {
      # Non-career: just go back to race view
      race_view("race")
      return()
    }
    
    # 1a) Ensure standings are applied
    { if (is.function(session$userData$apply_standings_update)) session$userData$apply_standings_update(final_results()) }
    
    # 1b) If this was a Career Sprint, persist top-60 for the upcoming Pursuit
    if (identical(input$race_type %||% "", "SP")) {
      info <- session$userData$career_last_race_info %||% NULL
      
      if (is.list(info) && nzchar(info$series %||% "") && nzchar(info$venue_id %||% "") && nzchar(info$gender %||% "")) {
        
        # Key ties sprint/pursuit within the same stop and gender
        key <- paste0(info$series, "|", as.character(info$round %||% ""), "|", info$venue_id, "|", info$gender)
        
        fr <- final_results()
        
        # final_results() in your code path is what you already use for SPPU next-race
        # and should include rank + race_seconds. :contentReference[oaicite:2]{index=2}
        sr60 <- fr |>
          dplyr::arrange(.data$rank) |>
          dplyr::slice_head(n = 60) |>
          dplyr::transmute(
            fullName     = as.character(.data$fullName),
            rank         = as.integer(.data$rank),
            race_seconds = as.numeric(.data$race_seconds)
          )
        
        if (nrow(sr60) > 0) {
          st <- session$userData$career_state()
          st <- st %||% list()
          st$links <- st$links %||% list()
          st$links$sprint_to_pursuit <- st$links$sprint_to_pursuit %||% list()
          
          st$links$sprint_to_pursuit[[key]] <- list(
            created_at = as.character(Sys.time()),
            sprint_info = info,
            top60 = sr60
          )
          
          session$userData$career_state(st)
        }
      }
    }
    
    # 2) Force an immediate save to disk (bypasses debounced autosave)
    if (is.function(session$userData$career_state)) {
      st <- session$userData$career_state()
      tryCatch(
        {
          save_career_state(st)
          showNotification("Results saved.", type = "message", duration = 2)
        },
        error = function(e) {
          showNotification(paste("Save failed:", e$message), type = "error")
        }
      )
    }
    
    # 3) Reset race UI state so next race cannot reopen on results
    race_view("race")
    results_shown(FALSE)
    running(FALSE)
    sim_time(0)
    updateActionButton(session, "start_pause", label = "Start")
    
    # 4) Exit to Career HQ
    if (is.function(session$userData$set_mode)) session$userData$set_mode("career")
    updateTabsetPanel(session, "career_tabs", selected = "HQ")
  }, ignoreInit = TRUE)
  
  output$startlist_title <- renderUI({
    rt <- input$race_type
    phase <- race_phase()
    
    race_label <- if (identical(rt, "IN")) {
      "Individual"
    } else if (identical(rt, "SI")) {
      "Short Individual"
    } else if (identical(rt, "SP")) {
      "Sprint"
    } else if (identical(rt, "PU")) {
      "Pursuit"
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


