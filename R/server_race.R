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

  # Speed factor for playback (replaces input$speed slider)
  speed_factor <- reactiveVal(15)

  # Track which (fullName+checkpoint_index) pairs we've already auto-paused at
  seen_autopause_keys <- reactiveVal(character())
  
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
  
  # Reactive that is TRUE only after the last athlete crosses the line
  race_finished <- reactive({
    fe <- field_events()
    if (is.null(fe) || nrow(fe) == 0) return(FALSE)
    sim_time() >= max(fe$t_end, na.rm = TRUE)
  })

  output$show_results_btn <- renderUI({
    is_results <- identical(race_view(), "results")
    label      <- if (is_results) "\u2190 Back to race" else "Show Results"

    fe        <- field_events()
    race_done <- isTRUE(race_finished())

    if (!is_results && !race_done) {
      # Greyed-out, non-interactive placeholder until all athletes finish
      tags$button(
        id    = "show_results",
        class = "bm-btn action-button",
        type  = "button",
        disabled = "disabled",
        style = "opacity:0.32; cursor:not-allowed; pointer-events:none;",
        label
      )
    } else {
      actionButton("show_results", label,
                   class = if (is_results) "bm-btn" else "bm-btn bm-btn--primary")
    }
  })
  
  observeEvent(input$back_to_race, {
    race_view("race")
  }, ignoreInit = TRUE)
  
  # Shared state at sim_time (used for startlist + end-of-race detection)
  state <- reactive({
    req(field_events())
    deriveState(field_events(), sim_time())
  })
  
  # Clock — poll every 200ms, isolate sim_time to avoid cascading re-renders
  output$clock_ui <- renderUI({
    invalidateLater(200, session)
    t_str    <- isolate(formatHMS(sim_time()))
    is_run   <- isTRUE(running())   # running() is fine as reactive dep (changes rarely)
    tags$div(
      class = paste("race-clock", if (is_run) "is-running" else "is-paused"),
      tags$div(class = "race-clock__label", "RACE TIME"),
      tags$div(class = "race-clock__time", t_str)
    )
  })
  
  # Scroll the left column body to show the biathlete viewer when an athlete is selected
  scroll_to_biathlete <- function() {
    session$sendCustomMessage("scrollLeftCol", list())
  }

  #Observer for rows selected in startlist
  observeEvent(input$startlist_rows_selected, {
    idx <- input$startlist_rows_selected[1]
    dat <- startlist_view_data()
    if (is.null(dat) || length(idx) == 0) return()
    nm <- dat$fullName_raw[idx] %||% ""
    if (nzchar(nm)) { viewer_biathlete(nm); scroll_to_biathlete() }
  }, ignoreInit = TRUE)

  #Observer for rows selected in leaderboard
  observeEvent(input$leaderboard_rows_selected, {
    idx <- input$leaderboard_rows_selected[1]
    dat <- leaderboard_view_data()
    if (is.null(dat) || length(idx) == 0) return()
    nm <- dat$fullName_raw[idx] %||% ""
    if (nzchar(nm)) { viewer_biathlete(nm); scroll_to_biathlete() }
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
        scrollY = "calc(100vh - 290px)",
        scrollCollapse = TRUE,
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
        scrollY = "calc(100vh - 155px)",
        scrollCollapse = TRUE,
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
  
  # Keep outputs alive even when their CSS tab panel is hidden
  outputOptions(output, "startlist",       suspendWhenHidden = FALSE)
  outputOptions(output, "leaderboard",     suspendWhenHidden = FALSE)
  outputOptions(output, "biathlete_viewer",suspendWhenHidden = FALSE)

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
      selected = min(checkpoints$checkpoint_index)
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
        filter(checkpoint_type %in% c("LAP", "SHOOT", "SPLIT"),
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
        filter(checkpoint_type %in% c("LAP", "SHOOT", "SPLIT"),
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
          filter(checkpoint_type %in% c("LAP", "SHOOT", "SPLIT"),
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
      
      leaderboard_view_data(lb_out)
      DT::replaceData(leaderboard_proxy, lb_out, resetPaging = FALSE, rownames = FALSE)
      return()
    }

    # ============================================================
    # NON-RELAY: your existing per-athlete logic (unchanged)
    # ============================================================
    
    cumulativeTime <- ev2 |>
      filter(checkpoint_type %in% c("LAP", "SHOOT", "SPLIT"), checkpoint_index <= k, t_end <= t) |>
      group_by(fullName, nation, start_offset) |>
      summarise(
        cum_seconds = sum(segment_seconds, na.rm = TRUE),
        completed_k = any(checkpoint_index == k),
        .groups = "drop"
      ) |>
      filter(completed_k) |>
      select(-completed_k)
    
    split <- ev2 |>
      filter(checkpoint_type %in% c("LAP", "SHOOT", "SPLIT"), checkpoint_index == k, t_end <= t) |>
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
        filter(checkpoint_type %in% c("LAP", "SHOOT", "SPLIT"), checkpoint_index <= prev_k, t_end <= t) |>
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
    
    leaderboard_view_data(lb_out)
    DT::replaceData(leaderboard_proxy, lb_out, resetPaging = FALSE, rownames = FALSE)
  })

  # ----------------------------
  # Range Feed
  # ----------------------------
  output$range_feed <- renderUI({
    # Poll every 400ms — do NOT depend on sim_time() directly.
    # Direct dependency causes full DOM replacement on every tick → visible flash.
    invalidateLater(400, session)

    ev <- field_events()
    req(ev)

    t                   <- isolate(sim_time())
    sel_nat             <- isolate(toupper(trimws(input$fav_nation %||% "")))
    time_leaving_range  <- 5
    freeze_after_finish <- 8

    active <- ev |>
      filter(checkpoint_type == "SHOOT") |>
      arrange(fullName, checkpoint_index) |>
      group_by(fullName) |>
      mutate(shoot_stage = row_number()) |>
      ungroup() |>
      mutate(
        shoot_end   = t_start + map_dbl(shot_times, sum) + time_leaving_range,
        display_end = shoot_end + freeze_after_finish,
        is_user_nat = nzchar(sel_nat) & toupper(nation) == sel_nat
      ) |>
      filter(t_start <= t, t <= display_end) |>
      arrange(desc(is_user_nat), t_start)  # user's athletes always on top
    
    if (nrow(active) == 0) {
      return(tags$div(class = "range-feed-empty", "No athletes on the range"))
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
      
      sel <- sel_nat   # already isolated above

      # Extract shoot type from checkpoint label ("Shoot 1 (prone)" etc.)
      cp_label    <- a$checkpoint_label[[1]] %||% ""
      shoot_type  <- if (grepl("prone", tolower(cp_label))) "prone" else
                     if (grepl("stand", tolower(cp_label))) "stand" else ""

      make_range_row(
        a$fullName,
        a$nation,
        shot_states,
        shoot_stage = a$shoot_stage,
        highlight   = (sel != "" && toupper(a$nation) == toupper(sel)),
        shoot_type  = shoot_type
      )
    })
    
    tags$div(rows)
  })
  
  # Auto-pause toggle state (starts DISABLED — user can turn it on)
  auto_pause_on <- reactiveVal(FALSE)

  observeEvent(input$auto_pause_toggle, {
    new_val <- !auto_pause_on()
    auto_pause_on(new_val)
    session$sendCustomMessage("set_auto_pause_active", new_val)
  }, ignoreInit = TRUE)

  # ----------------------------
  # Playback controls
  # ----------------------------
  # ---------------------------------------------------------------
  # Live Commentary feed — top-5 at every checkpoint + top-10 finish
  # Messages expire after 20 real seconds.
  # ---------------------------------------------------------------

  # Each entry: list(msg = "<span>...</span>", ts = numeric, key = "...")
  commentary_log       <- reactiveVal(list())
  commentary_seen_keys <- reactiveVal(character())

  observeEvent(field_events(), {
    commentary_log(list())
    commentary_seen_keys(character())
  })

  observe({
    fe  <- field_events()
    req(fe)

    t          <- sim_time()
    sel        <- input$fav_nation %||% ""
    rt         <- input$race_type  %||% ""
    is_pursuit <- identical(race_phase(), "PURSUIT")

    # All checkpoints completed so far by any athlete
    completed <- fe |>
      dplyr::filter(
        .data$checkpoint_type %in% c("LAP", "SHOOT", "SPLIT"),
        .data$t_end <= t
      ) |>
      dplyr::distinct(checkpoint_index, checkpoint_label) |>
      dplyr::arrange(checkpoint_index)

    if (nrow(completed) == 0) return()

    # Top-10 finishers ranked by race time
    finishers <- fe |>
      dplyr::filter(isTRUE(.data$is_finish), .data$t_end <= t) |>
      dplyr::group_by(fullName, nation, start_offset) |>
      dplyr::summarise(finish_time_abs = max(.data$t_end), .groups = "drop") |>
      dplyr::mutate(
        race_seconds = if (is_pursuit) finish_time_abs else (finish_time_abs - start_offset)
      ) |>
      dplyr::arrange(race_seconds) |>
      dplyr::mutate(finish_rank = dplyr::row_number()) |>
      dplyr::filter(finish_rank <= 10)

    seen        <- commentary_seen_keys()
    now_ts      <- as.numeric(Sys.time())
    new_entries <- list()

    # ---- Top-10 finishers (each athlete fires exactly once) -----------
    if (!identical(rt, "RL")) {
      for (i in seq_len(nrow(finishers))) {
        nm  <- finishers$fullName[i]
        rk  <- finishers$finish_rank[i]
        key <- paste0("finish_", nm)
        if (!(key %in% seen)) {
          is_user  <- nzchar(sel) && toupper(finishers$nation[i]) == toupper(sel)
          pos_cls  <- switch(as.character(rk),
            "1" = "race-commentary__event--leader",
            "2" = "race-commentary__event--silver",
            "3" = "race-commentary__event--bronze",
            "race-commentary__event--finish")
          cls <- if (is_user) paste(pos_cls, "race-commentary__event--finish race-commentary__event--user")
                 else paste(pos_cls, "race-commentary__event--finish")
          time_str <- formatHMS(finishers$race_seconds[i])
          html <- sprintf(
            '<span class="race-commentary__event %s">P%d FINISH \u2014 %s \u2014 %s</span>',
            cls, rk, nm, time_str
          )
          new_entries <- c(new_entries, list(list(msg = html, ts = now_ts, key = key)))
          seen <- c(seen, key)
        }
      }
    }

    # ---- Top-5 at EVERY completed checkpoint --------------------------
    # We scan every completed checkpoint on every tick so we catch athletes
    # who cross in staggered order (key = "top5_NAME_k" prevents duplicates).
    if (!identical(rt, "RL")) {
      for (ci in seq_len(nrow(completed))) {
        k       <- completed$checkpoint_index[ci]
        k_label <- completed$checkpoint_label[ci]

        # Cumulative time through checkpoint k for athletes who have reached it
        cum_at_k <- fe |>
          dplyr::filter(
            .data$checkpoint_type %in% c("LAP", "SHOOT", "SPLIT"),
            .data$checkpoint_index <= k,
            .data$t_end <= t
          ) |>
          dplyr::group_by(fullName, nation, start_offset) |>
          dplyr::summarise(
            cum_seconds = sum(as.numeric(.data$segment_seconds), na.rm = TRUE),
            completed_k = any(.data$checkpoint_index == k),
            .groups     = "drop"
          ) |>
          dplyr::filter(completed_k) |>
          dplyr::mutate(
            time_for_rank = if (is_pursuit) start_offset + cum_seconds else cum_seconds
          ) |>
          dplyr::arrange(time_for_rank) |>
          dplyr::mutate(rank_now = dplyr::row_number()) |>
          dplyr::filter(rank_now <= 5)

        for (i in seq_len(nrow(cum_at_k))) {
          nm  <- cum_at_k$fullName[i]
          rk  <- cum_at_k$rank_now[i]
          key <- paste0("top5_", nm, "_", k)
          if (!(key %in% seen)) {
            is_user <- nzchar(sel) && toupper(cum_at_k$nation[i]) == toupper(sel)
            pos_cls <- switch(as.character(rk),
              "1" = "race-commentary__event--leader",
              "2" = "race-commentary__event--silver",
              "3" = "race-commentary__event--bronze",
              "")
            cls <- if (is_user) paste(pos_cls, "race-commentary__event--user") else pos_cls
            pos_str <- if (rk == 1) "P1 LEADS" else paste0("P", rk)
            html <- sprintf(
              '<span class="race-commentary__event %s">%s \u2014 %s \u2014 %s</span>',
              cls, pos_str, nm, k_label
            )
            new_entries <- c(new_entries, list(list(msg = html, ts = now_ts, key = key)))
            seen <- c(seen, key)
          }
        }
      }
    }

    if (length(new_entries) > 0) {
      existing <- commentary_log()
      updated  <- c(new_entries, existing)
      if (length(updated) > 40) updated <- updated[seq_len(40)]
      commentary_log(updated)
      commentary_seen_keys(seen)
    }
  })

  output$race_commentary <- renderUI({
    invalidateLater(1000, session)

    entries <- commentary_log()
    now_ts  <- as.numeric(Sys.time())
    active  <- Filter(function(e) (now_ts - e$ts) < 20, entries)

    if (length(active) == 0) {
      return(tags$div(
        class = "race-commentary",
        tags$div(class = "race-commentary__label", "LIVE"),
        tags$div(class = "race-commentary__feed",
          tags$span(style = "color:var(--text-dim); font-size:11px;",
            "Waiting for notable moments..."
          )
        )
      ))
    }

    # Build items with pipe separators between them (horizontal layout)
    item_tags <- list()
    for (i in seq_along(active)) {
      if (i > 1) {
        item_tags <- c(item_tags,
          list(tags$span(class = "race-commentary__sep", "|"))
        )
      }
      item_tags <- c(item_tags, list(HTML(active[[i]]$msg)))
    }

    tags$div(
      class = "race-commentary",
      tags$div(class = "race-commentary__label", "LIVE"),
      tags$div(
        class = "race-commentary__feed",
        tags$div(class = "race-commentary__events", item_tags)
      )
    )
  })

  # --- Playback controls -------------------------------------------
  observeEvent(input$start_pause, {
    running(!running())
    new_label <- if (running()) "Pause" else "Start"
    updateActionButton(session, "start_pause", label = new_label)
  })

  observeEvent(input$reset, {
    sim_time(0)
    running(FALSE)
    seen_autopause_keys(character())
    commentary_log(list())
    commentary_seen_keys(character())
    updateActionButton(session, "start_pause", label = "Start")
  })

  # Speed preset buttons
  observeEvent(input$speed_1x,  { speed_factor(1);  session$sendCustomMessage("set_speed_active", "1x") })
  observeEvent(input$speed_5x,  { speed_factor(5);  session$sendCustomMessage("set_speed_active", "5x") })
  observeEvent(input$speed_15x, { speed_factor(15); session$sendCustomMessage("set_speed_active", "15x") })

  # Jump to next checkpoint
  observeEvent(input$next_checkpoint, {
    fe <- field_events()
    req(fe)
    cur <- sim_time()
    nxt <- fe |> dplyr::filter(.data$t_end > cur + 0.1) |> dplyr::pull(.data$t_end) |> min(na.rm = TRUE)
    if (is.finite(nxt)) {
      sim_time(nxt)
      running(FALSE)
      updateActionButton(session, "start_pause", label = "Start")
    }
  }, ignoreInit = TRUE)

  # Skip to finish (jump to last checkpoint time)
  observeEvent(input$skip_to_finish, {
    fe <- field_events()
    req(fe)
    end_t <- max(fe$t_end, na.rm = TRUE)
    if (is.finite(end_t)) {
      sim_time(end_t)
      running(FALSE)
      updateActionButton(session, "start_pause", label = "Start")
    }
  }, ignoreInit = TRUE)

  # Auto-pause at shooting range for user's athletes
  observe({
    req(isTRUE(auto_pause_on()))
    req(running())
    fe <- field_events()
    req(fe)

    user_nat <- ""
    if (is.function(session$userData$get_mode) && identical(session$userData$get_mode(), "career_race")) {
      cs <- session$userData$career_state
      if (is.function(cs)) {
        st <- cs()
        user_nat <- toupper(trimws(st$roster$nation %||% ""))
      }
    } else {
      user_nat <- toupper(trimws(input$fav_nation %||% ""))
    }

    if (!nzchar(user_nat)) return()

    t <- sim_time()

    # Find SHOOT checkpoints where user's athletes are currently on the range
    on_range <- fe |>
      dplyr::filter(
        toupper(.data$nation) == user_nat,
        .data$checkpoint_type == "SHOOT",
        .data$t_start <= t,
        .data$t_end   >  t
      )

    if (nrow(on_range) == 0) return()

    keys <- paste0(on_range$fullName, "|", on_range$checkpoint_index)
    already <- seen_autopause_keys()
    new_keys <- keys[!keys %in% already]

    if (length(new_keys) > 0) {
      running(FALSE)
      updateActionButton(session, "start_pause", label = "Start")
      seen_autopause_keys(c(already, new_keys))

    }
  })

  # Timer tick — uses speed_factor() instead of input$speed slider
  observe({
    invalidateLater(500, session)
    req(field_events())
    if (running()) {
      sim_time(isolate(sim_time()) + 0.5 * speed_factor())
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
        
        # Store under two key variants so find_sprint_top60 always finds it
        key_v  <- paste0(info$series, "|", as.character(info$round %||% ""), "|",
                         info$venue_id, "|", info$gender)
        key_nv <- paste0(info$series, "|", as.character(info$round %||% ""), "|",
                         info$gender)

        fr <- final_results()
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
          entry <- list(created_at = as.character(Sys.time()), sprint_info = info, top60 = sr60)
          st$links$sprint_to_pursuit[[key_v]]  <- entry
          st$links$sprint_to_pursuit[[key_nv]] <- entry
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
    if (is.function(session$userData$go_career_tab)) session$userData$go_career_tab("HQ")
  }, ignoreInit = TRUE)
  
  # ---------------------------------------------------------------
  # Your Athletes panel (left column of race body)
  # ---------------------------------------------------------------
  output$your_team_col_title <- renderUI({
    user_nat <- ""
    if (is.function(session$userData$get_mode) && identical(session$userData$get_mode(), "career_race")) {
      cs <- session$userData$career_state
      if (is.function(cs)) user_nat <- toupper(trimws(cs()$roster$nation %||% ""))
    } else {
      user_nat <- toupper(trimws(input$fav_nation %||% ""))
    }
    if (nzchar(user_nat)) {
      HTML(paste0(flag_img(user_nat, height = 13), "&nbsp;<strong>", user_nat, "</strong> Athletes"))
    } else {
      tags$span("Your Athletes")
    }
  })

  output$your_athletes_panel <- renderUI({
    # Poll every 500ms — isolate sim_time so ticks don't rebuild the DOM directly.
    # input$checkpoint_view and input$fav_nation remain reactive (instant response).
    invalidateLater(500, session)

    fe <- field_events()
    if (is.null(fe) || nrow(fe) == 0) {
      return(tags$div(
        style = "padding:10px; color:var(--text-dim); font-size:12px;",
        "Waiting for race..."
      ))
    }

    user_nat <- ""
    if (is.function(session$userData$get_mode) && identical(session$userData$get_mode(), "career_race")) {
      cs <- session$userData$career_state
      if (is.function(cs)) user_nat <- toupper(trimws(cs()$roster$nation %||% ""))
    } else {
      user_nat <- toupper(trimws(input$fav_nation %||% ""))
    }

    if (!nzchar(user_nat)) return(NULL)

    st      <- isolate(state())
    user_st <- st |> dplyr::filter(toupper(.data$nation) == user_nat)
    if (nrow(user_st) == 0) return(NULL)

    t_now          <- isolate(sim_time())
    is_pursuit_now <- isolate(identical(race_phase(), "PURSUIT"))

    # Rank at the SAME checkpoint the leaderboard is showing (input$checkpoint_view)
    # This keeps the # badges in sync with the leaderboard
    k_raw <- suppressWarnings(as.integer(input$checkpoint_view %||% "0"))
    k     <- if (!is.na(k_raw) && k_raw > 0) k_raw else 0L

    checkpoint_ranks <- if (k > 0L) {
      fe |>
        dplyr::filter(
          .data$checkpoint_type %in% c("LAP", "SHOOT", "SPLIT"),
          .data$checkpoint_index <= k,
          .data$t_end <= t_now
        ) |>
        dplyr::group_by(fullName, start_offset) |>
        dplyr::summarise(
          cum_seconds = sum(as.numeric(.data$segment_seconds), na.rm = TRUE),
          completed_k = any(.data$checkpoint_index == k),
          .groups     = "drop"
        ) |>
        dplyr::filter(completed_k) |>
        dplyr::mutate(
          time_for_rank = if (is_pursuit_now) start_offset + cum_seconds else cum_seconds
        ) |>
        dplyr::arrange(time_for_rank) |>
        dplyr::mutate(pos = dplyr::row_number())
    } else {
      dplyr::tibble(fullName = character(), start_offset = numeric(),
                    cum_seconds = numeric(), completed_k = logical(),
                    time_for_rank = numeric(), pos = integer())
    }

    user_ranked <- st |>
      dplyr::filter(toupper(.data$nation) == user_nat) |>
      dplyr::left_join(dplyr::select(checkpoint_ranks, fullName, pos), by = "fullName")

    # Check if anyone is at the range right now
    on_range_names <- fe |>
      dplyr::filter(
        toupper(.data$nation) == user_nat,
        .data$checkpoint_type == "SHOOT",
        .data$t_start <= t_now,
        .data$t_end   >  t_now
      ) |>
      dplyr::pull(.data$fullName)

    rows <- lapply(seq_len(nrow(user_ranked)), function(i) {
      row <- user_ranked[i, ]
      at_range  <- row$fullName %in% on_range_names
      is_finish <- row$status == "Finished"

      row_class <- paste0(
        "your-athlete-row",
        if (at_range)  " at-range"  else "",
        if (is_finish) " finished"  else ""
      )

      status_txt <- dplyr::case_when(
        at_range           ~ "At Range",
        is_finish          ~ "Finished",
        row$status == "On course" ~ paste0(row$checkpoint_label),
        TRUE               ~ row$status
      )

      pos_label <- if (!is.na(row$pos)) paste0("#", row$pos) else "—"

      tags$div(
        class = row_class,
        tags$div(class = "your-athlete-name", row$fullName),
        tags$div(class = "your-athlete-status", status_txt),
        tags$div(class = "your-athlete-pos", pos_label)
      )
    })

    tags$div(class = "your-athletes-panel", rows)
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


