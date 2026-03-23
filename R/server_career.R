server_career <- function(input, output, session, career_state) {

  # ---------------------------------------------------------------
  # Sidebar navigation state
  # ---------------------------------------------------------------
  career_nav_tab     <- reactiveVal("HQ")
  selected_biathlete <- reactiveVal(NULL)

  # Listen for sidebar nav clicks (JS sets input$career_nav)
  observeEvent(input$career_nav, {
    career_nav_tab(input$career_nav)
    session$sendCustomMessage("set_career_nav_active", input$career_nav)
  }, ignoreInit = TRUE)

  # Server-side navigation (e.g. after finishing a race)
  session$userData$go_career_tab <- function(tab) {
    career_nav_tab(tab)
    session$sendCustomMessage("set_career_nav_active", tab)
  }

  # Navigate to Biathlete profile from any other tab/module
  session$userData$go_biathlete <- function(name) {
    selected_biathlete(name)
    career_nav_tab("Biathletes")
    session$sendCustomMessage("set_career_nav_active", "Biathletes")
    # The observeEvent(career_nav_tab()) below will repopulate choices + set selected
  }

  # Populate biathlete search when tab opens — single atomic call (server=FALSE)
  # to avoid the two-step reset+select race condition that caused snapping.
  observeEvent(career_nav_tab(), {
    if (!identical(career_nav_tab(), "Biathletes")) return()
    all_names <- sort(unique(combined_df$fullName))
    cur <- isolate(selected_biathlete())
    updateSelectizeInput(session, "biathlete_search",
      choices  = all_names,
      server   = FALSE,
      selected = if (!is.null(cur) && nzchar(cur)) cur else character(0))
  }, ignoreInit = FALSE)

  # Sync search box → selected_biathlete (manual user searches only)
  # NOTE: biathlete_profile_ui reads input$biathlete_search directly, so this
  # observer only needs to keep selected_biathlete() in sync for go_biathlete()
  # callers that navigate away and back.
  observeEvent(input$biathlete_search, {
    val <- input$biathlete_search %||% ""
    if (nzchar(val)) selected_biathlete(val)
  }, ignoreNULL = TRUE, ignoreInit = TRUE)

  # Main tab content switcher
  output$career_tab_content <- renderUI({
    switch(career_nav_tab(),
      "HQ"         = career_hq_ui(),
      "My Team"    = career_myteam_ui(),
      "Training"   = career_training_ui(),
      "Calendar"   = career_calendar_ui(),
      "Standings"  = career_standings_ui(),
      "Biathletes" = career_biathletes_ui(),
      career_hq_ui()
    )
  })

  output$career_content_title <- renderUI({
    titles <- list(
      "HQ"         = "Headquarters",
      "My Team"    = "My Team",
      "Training"   = "Training",
      "Calendar"   = "Season Calendar",
      "Standings"  = "Season Standings",
      "Biathletes" = "Biathletes"
    )
    tags$span(titles[[career_nav_tab()]] %||% career_nav_tab())
  })

  output$career_content_topbar_right <- renderUI({ NULL })

  # ---------------------------------------------------------------
  # Sidebar info outputs
  # ---------------------------------------------------------------
  output$sidebar_save_name <- renderUI({
    st <- career_state()
    tags$span(st$meta$player_name %||% "Manager")
  })

  output$sidebar_season_label <- renderUI({
    st <- career_state()
    season <- st$progress$season %||% 2026
    tags$span(paste0("Season ", season))
  })

  output$sidebar_week_val <- renderUI({
    st <- career_state()
    st <- ensure_time_in_state(st)
    tags$span(paste0(st$time$week, " / ", st$time$max_week))
  })

  # ---------------------------------------------------------------
  # Week progression helpers
  # ---------------------------------------------------------------
  ensure_time_in_state <- function(st) {
    st <- st %||% list()
    st$time <- st$time %||% list()

    if (is.null(st$time$week) || is.na(st$time$week)) st$time$week <- 0L
    st$time$week <- as.integer(st$time$week)

    if (is.null(st$time$max_week) || is.na(st$time$max_week)) st$time$max_week <- 11L
    st$time$max_week <- as.integer(st$time$max_week)

    st$time$week <- max(0L, min(st$time$week, st$time$max_week))
    st
  }

  ensure_standings_in_state <- function(st) {
    st <- st %||% list()
    st$standings <- st$standings %||% list()

    st$standings$points_table <- st$standings$points_table %||% data.frame(
      place  = 1:60,
      points = pmax(0, 60 - (1:60)),
      stringsAsFactors = FALSE
    )

    empty_tbl <- data.frame(
      rank      = integer(),
      nation    = character(),
      fullName  = character(),
      points    = numeric(),
      starts    = integer(),
      wins      = integer(),
      podiums   = integer(),
      stringsAsFactors = FALSE
    )

    st$standings$world_cup <- st$standings$world_cup %||% empty_tbl
    st$standings$ibu_cup   <- st$standings$ibu_cup   %||% empty_tbl
    st
  }

  observe({
    st <- career_state()
    req(st)
    st2 <- ensure_time_in_state(st)
    st2 <- ensure_standings_in_state(st2)
    if (!identical(st, st2)) career_state(st2)
  })

  # ---------------------------------------------------------------
  # Advance — go to next pending race this week, or advance week
  # ---------------------------------------------------------------

  # Helper: find the next unfinished race in the current week across WC + IBU
  find_next_pending_race_in_week <- function(st, cal) {
    round <- as.integer(st$time$week)
    if (is.na(round) || round < 1L) return(NULL)
    prog <- st$calendar$progress %||% list()

    for (series in c("World Cup", "IBU Cup")) {
      df_sr <- cal |> dplyr::filter(.data$series == series, .data$round == round)
      if (nrow(df_sr) == 0) next

      min_no <- suppressWarnings(min(df_sr$race_no, na.rm = TRUE))
      max_no <- suppressWarnings(max(df_sr$race_no, na.rm = TRUE))
      if (!is.finite(min_no)) next

      series_bucket <- prog[[series]]
      next_no <- if (is.list(series_bucket)) {
        val <- series_bucket[[as.character(round)]]
        if (is.null(val)) as.integer(min_no)   # round not started yet
        else if (is.na(val)) NA_integer_         # round fully complete
        else as.integer(val)
      } else {
        as.integer(min_no)
      }

      if (!is.na(next_no) && is.finite(next_no) && next_no <= max_no) {
        race_row <- df_sr |> dplyr::filter(.data$race_no == next_no) |> dplyr::slice(1)
        if (nrow(race_row) == 0) next
        return(list(
          series    = series,
          round     = as.integer(round),
          venue_id  = as.character(race_row$venue_id),
          race_type = as.character(race_row$race_type),
          gender    = as.character(race_row$gender)
        ))
      }
    }
    return(NULL)
  }

  observeEvent(input$career_advance_week_btn, {
    st <- career_state()
    req(st)
    st <- ensure_time_in_state(st)

    cal <- st$calendar$race_calendar

    # If there are pending races this week, go to the next one
    if (!is.null(cal) && is.data.frame(cal) && nrow(cal) > 0 && st$time$week >= 1L) {
      next_race <- find_next_pending_race_in_week(st, cal)

      if (!is.null(next_race)) {
        # Store current_race context then launch team select
        st$calendar$current_race <- next_race
        career_state(st)
        if (is.function(session$userData$launch_career_race_from_info)) {
          session$userData$launch_career_race_from_info(next_race)
        }
        return()
      }
    }

    # All races done (or no calendar yet) — advance the week
    if (st$time$week >= st$time$max_week) {
      showNotification("Already at the final week of the season.", type = "message", duration = 2)
      return()
    }

    st <- apply_training_week(st)
    st$time$week <- as.integer(st$time$week + 1L)

    st$ui <- st$ui %||% list()
    r <- if (st$time$week >= 1L && st$time$week <= 10L) st$time$week else 1L
    st$ui$calendar_wc_round  <- r
    st$ui$calendar_ibu_round <- r

    career_state(st)
    request_save()
    showNotification(paste0("Advanced to Week ", st$time$week, ". Training effects applied."),
                     type = "message", duration = 2)
  }, ignoreInit = TRUE)

  # ---------------------------------------------------------------
  # Save
  # ---------------------------------------------------------------
  save_pending <- reactiveVal(FALSE)
  request_save <- function() save_pending(TRUE)
  session$userData$request_career_save <- request_save

  observeEvent(input$career_save_btn, {
    st <- career_state()
    req(st)
    ok <- tryCatch({ save_career_state(st); TRUE }, error = function(e) {
      showNotification(paste("Save failed:", e$message), type = "error")
      FALSE
    })
    if (ok) showNotification("Saved.", type = "message", duration = 2)
  }, ignoreInit = TRUE)

  observe({
    if (!isTRUE(save_pending())) return()
    invalidateLater(800, session)
    if (!isTRUE(save_pending())) return()
    save_pending(FALSE)
    st <- career_state()
    req(st)
    tryCatch(save_career_state(st),
      error = function(e) showNotification(paste("Autosave failed:", e$message), type = "error"))
  })

  # ---------------------------------------------------------------
  # Exit race
  # ---------------------------------------------------------------
  observeEvent(input$career_exit_race_btn, {
    showModal(modalDialog(
      title = "Exit Race?",
      "Are you sure you want to leave this race and return to HQ?",
      footer = tagList(
        modalButton("Cancel"),
        actionButton("career_exit_race_confirm", "Leave", class = "btn-primary")
      ),
      easyClose = TRUE, class = "bm-modal"
    ))
  }, ignoreInit = TRUE)

  observeEvent(input$career_exit_race_confirm, {
    removeModal()
    if (is.function(session$userData$set_mode)) session$userData$set_mode("career")
    career_nav_tab("HQ")
  }, ignoreInit = TRUE)

  # ---------------------------------------------------------------
  # HQ Dashboard outputs
  # ---------------------------------------------------------------

  # Career race label (shown in topbar of race mode)
  output$career_race_label <- renderUI({
    tags$div(class = "bm-topbar__title", "Career Race")
  })

  output$hq_team_nation_label <- renderUI({
    st <- career_state()
    nat <- toupper(trimws(st$roster$nation %||% ""))
    if (nzchar(nat)) {
      HTML(paste0(flag_img(nat, height = 13), "&nbsp;", nat))
    } else tags$span("")
  })

  output$hq_upcoming_races <- renderUI({
    st <- career_state()
    req(st)
    cal      <- st$calendar %||% list()
    race_cal <- cal$race_calendar
    progress <- cal$progress %||% list()

    if (is.null(race_cal) || nrow(race_cal) == 0) {
      return(div(style = "color:var(--text-dim); font-size:13px;",
        "No races scheduled yet. Go to Calendar to set up your season."))
    }

    race_label_short <- function(rt, g) {
      rn <- switch(rt,
        SP = "Sprint", PU = "Pursuit", IN = "Individual", SI = "Short Individual",
        RL = "Relay", MS = "Mass Start", M6 = "Mass Start 60",
        MX = "Mixed Relay", SMX = "Single Mixed", rt
      )
      gn <- switch(g, M = "Men's", W = "Women's", X = "Mixed", "")
      paste0(gn, " ", rn)
    }

    # Collect up to `max_items` pending races from one series
    collect_series_pending <- function(series_name, max_items) {
      result      <- list()
      prog_series <- progress[[series_name]] %||% list()
      df_series   <- race_cal |>
        dplyr::filter(.data$series == series_name) |>
        dplyr::arrange(.data$round, .data$race_no)

      for (rnd in sort(unique(df_series$round))) {
        if (length(result) >= max_items) break
        df_rnd <- df_series |> dplyr::filter(.data$round == rnd)
        min_no <- suppressWarnings(min(df_rnd$race_no, na.rm = TRUE))
        max_no <- suppressWarnings(max(df_rnd$race_no, na.rm = TRUE))
        if (!is.finite(min_no)) next

        nv      <- prog_series[[as.character(rnd)]]
        next_no <- if (is.null(nv)) as.integer(min_no)
                   else if (is.na(nv)) NA_integer_
                   else as.integer(nv)

        if (!is.na(next_no) && is.finite(next_no) && next_no <= max_no) {
          pending_rows <- df_rnd |> dplyr::filter(.data$race_no >= next_no)
          for (j in seq_len(nrow(pending_rows))) {
            if (length(result) >= max_items) break
            r_row <- pending_rows[j, ]
            result[[length(result) + 1]] <- list(
              series   = series_name,
              round    = rnd,
              venue_id = as.character(r_row$venue_id),
              venue    = as.character(r_row$venue %||% r_row$venue_id),
              country  = as.character(r_row$country %||% ""),
              rt       = as.character(r_row$race_type),
              gender   = as.character(r_row$gender),
              label    = race_label_short(r_row$race_type, r_row$gender)
            )
          }
        }
      }
      result
    }

    # Collect separately so both series are always represented
    pending_wc  <- collect_series_pending("World Cup", 3L)
    pending_ibu <- collect_series_pending("IBU Cup",   2L)
    # World Cup next race goes first; IBU Cup races follow
    pending <- c(pending_wc, pending_ibu)

    if (length(pending) == 0) {
      return(div(style = "color:var(--text-dim); font-size:13px;", "Season complete!"))
    }

    items <- lapply(seq_along(pending), function(i) {
      u         <- pending[[i]]
      is_next   <- (i == 1)
      cls       <- paste0("upcoming-race__item",
                          if (is_next) " upcoming-race__item--next" else "")
      flag_html <- if (nzchar(u$country)) HTML(flag_img(u$country, height = 14)) else NULL

      js_payload <- sprintf(
        "Shiny.setInputValue('upcoming_race_go', {series:'%s',round:%d,venue_id:'%s',race_type:'%s',gender:'%s'}, {priority:'event'})",
        gsub("'", "\\'", u$series,   fixed = TRUE),
        as.integer(u$round),
        gsub("'", "\\'", u$venue_id, fixed = TRUE),
        gsub("'", "\\'", u$rt,       fixed = TRUE),
        gsub("'", "\\'", u$gender,   fixed = TRUE)
      )

      div(class = cls,
        div(class = "upcoming-race__left",
          div(class = "upcoming-race__flag", flag_html),
          div(
            div(class = "upcoming-race__venue", u$venue),
            div(class = "upcoming-race__detail",
              paste0(u$series, " R", u$round, "  \u2022  ", u$label)
            )
          )
        ),
        # Only the very next race gets the Race button
        if (is_next) {
          tags$button(class = "upcoming-race__go-btn", onclick = js_payload, "Race \u2192")
        }
      )
    })
    div(class = "upcoming-race", items)
  })

  # ---------------------------------------------------------------
  # HQ upcoming race "Race →" / "Go →" button handler
  # ---------------------------------------------------------------
  observeEvent(input$upcoming_race_go, {
    info <- input$upcoming_race_go
    req(is.list(info), nzchar(info$venue_id %||% ""))

    race_info <- list(
      series    = as.character(info$series),
      round     = as.integer(info$round),
      venue_id  = as.character(info$venue_id),
      race_type = as.character(info$race_type),
      gender    = as.character(info$gender)
    )

    st <- career_state() %||% list()
    st$calendar <- st$calendar %||% list()
    st$calendar$current_race <- race_info
    career_state(st)

    if (is.function(session$userData$launch_career_race_from_info)) {
      session$userData$launch_career_race_from_info(race_info)
    }
  }, ignoreInit = TRUE)

  output$hq_season_progress <- renderUI({
    st <- career_state()
    req(st)
    st <- ensure_time_in_state(st)

    week     <- st$time$week     %||% 1L
    max_week <- st$time$max_week %||% 26L
    pct      <- round(week / max(max_week, 1L) * 100)

    cal <- st$calendar %||% list()
    rc  <- cal$race_calendar
    prog <- cal$progress %||% list()

    # Count completed races per series (individual/sprint/pursuit etc, skip mixed/relay)
    count_races <- function(series_name) {
      if (!is.data.frame(rc)) return(list(done = 0L, total = 0L))
      df    <- dplyr::filter(rc, .data$series == series_name,
                             !(.data$race_type %in% c("RL","MX","SMX")))
      total <- nrow(df)
      p     <- prog[[series_name]] %||% list()
      done  <- 0L
      for (rnd_chr in names(p)) {
        rnd_rows <- dplyr::filter(df, .data$round == as.integer(rnd_chr))
        v <- p[[rnd_chr]]
        if (is.na(v)) {
          done <- done + nrow(rnd_rows)
        } else if (!is.null(v) && is.finite(v)) {
          mn <- suppressWarnings(min(rnd_rows$race_no, na.rm = TRUE))
          if (is.finite(mn)) done <- done + max(0L, as.integer(v) - as.integer(mn))
        }
      }
      list(done = done, total = total)
    }

    wc_r  <- count_races("World Cup")
    ibu_r <- count_races("IBU Cup")

    wc_pct  <- if (wc_r$total  > 0) round(wc_r$done  / wc_r$total  * 100) else 0L
    ibu_pct <- if (ibu_r$total > 0) round(ibu_r$done / ibu_r$total * 100) else 0L

    # My team results from history
    nat      <- toupper(trimws(st$roster$nation %||% ""))
    hist_res <- st$history$results %||% list()
    asg      <- st$roster$assignments %||% list()
    my_names <- unique(c(
      asg[["M"]]$wc %||% character(), asg[["M"]]$ibu %||% character(),
      asg[["W"]]$wc %||% character(), asg[["W"]]$ibu %||% character()
    ))
    my_names <- my_names[nzchar(my_names)]

    my_pos <- integer(0); best_pos <- NULL; best_lbl <- NULL; best_nm <- NULL
    if (length(my_names) > 0 && length(hist_res) > 0) {
      for (key in names(hist_res)) {
        df <- hist_res[[key]]
        if (!is.data.frame(df) || !"rank" %in% names(df)) next
        for (nm in my_names) {
          r_row <- df[df$fullName == nm & !is.na(df$rank), , drop = FALSE]
          if (nrow(r_row) == 0L) next
          pos <- as.integer(r_row$rank[[1L]])
          my_pos <- c(my_pos, pos)
          if (is.null(best_pos) || pos < best_pos) {
            best_pos <- pos
            best_nm  <- nm
            pts <- strsplit(key, "\\|")[[1L]]
            if (length(pts) >= 4L) {
              rt <- switch(pts[3L], SP="Sprint", PU="Pursuit", IN="Individual",
                           MS="Mass Start", SI="Short Ind.", pts[3L])
              gn <- switch(pts[4L], M="Men's", W="Women's", "")
              best_lbl <- paste0(gn, " ", rt, " \u00b7 R", pts[2L])
            }
          }
        }
      }
    }

    golds   <- sum(my_pos == 1L)
    silvers <- sum(my_pos == 2L)
    bronzes <- sum(my_pos == 3L)
    top10s  <- sum(my_pos <= 10L)

    # WC standings — find best-ranked athlete from MY team
    stand   <- st$standings %||% list()
    wc_m_df <- stand$world_cup_m
    wc_w_df <- stand$world_cup_w

    m_names <- unique(c(asg[["M"]]$wc %||% character(), asg[["M"]]$ibu %||% character()))
    m_names <- m_names[nzchar(m_names)]
    w_names <- unique(c(asg[["W"]]$wc %||% character(), asg[["W"]]$ibu %||% character()))
    w_names <- w_names[nzchar(w_names)]

    find_my_best <- function(std_df, name_pool) {
      if (!is.data.frame(std_df) || nrow(std_df) == 0 || length(name_pool) == 0)
        return(NULL)
      my_rows <- std_df[std_df$fullName %in% name_pool, , drop = FALSE]
      if (nrow(my_rows) == 0L) return(NULL)
      my_rows <- my_rows[order(my_rows$rank), ]
      list(rank = my_rows$rank[1L], name = my_rows$fullName[1L], pts = my_rows$points[1L])
    }

    my_ldr_m <- find_my_best(wc_m_df, m_names)
    my_ldr_w <- find_my_best(wc_w_df, w_names)

    fmt_ldr <- function(ldr) {
      if (is.null(ldr)) return(div(class = "sp-leader__name sp-dim", "\u2014 not ranked"))
      tagList(
        div(class = "sp-leader__rank", paste0("#", ldr$rank)),
        div(class = "sp-leader__name", ldr$name),
        div(class = "sp-leader__pts",  paste0(ldr$pts, " pts"))
      )
    }

    ordinal <- function(n) {
      if (is.null(n)) return("\u2014")
      sfx <- c("th","st","nd","rd","th","th","th","th","th","th")
      paste0(n, sfx[(n %% 10L) + 1L])
    }

    div(
      # --- Season bar ---
      div(class = "sp-bar-label",
        tags$span(class = "sp-week-num", paste0("Week ", week)),
        tags$span(class = "sp-week-of",  paste0(" of ", max_week))
      ),
      div(class = "sp-bar",
        div(class = "sp-bar__fill", style = paste0("width:", pct, "%")),
        div(class = "sp-bar__text", paste0(pct, "%"))
      ),
      div(style = "height:16px;"),

      # --- Series progress ---
      div(class = "sp-series",
        div(class = "sp-series__row",
          div(class = "sp-series__badge sp-series__badge--wc", "WC"),
          div(class = "sp-series__info",
            div(class = "sp-series__mini-bar",
              div(class = "sp-series__mini-fill sp-series__mini-fill--wc",
                  style = paste0("width:", wc_pct, "%"))
            ),
            div(class = "sp-series__count",
              tags$b(wc_r$done), tags$span(class = "sp-dim", paste0(" / ", wc_r$total, " races"))
            )
          )
        ),
        div(class = "sp-series__row",
          div(class = "sp-series__badge sp-series__badge--ibu", "IBU"),
          div(class = "sp-series__info",
            div(class = "sp-series__mini-bar",
              div(class = "sp-series__mini-fill sp-series__mini-fill--ibu",
                  style = paste0("width:", ibu_pct, "%"))
            ),
            div(class = "sp-series__count",
              tags$b(ibu_r$done), tags$span(class = "sp-dim", paste0(" / ", ibu_r$total, " races"))
            )
          )
        )
      ),
      div(style = "height:16px;"),

      # --- My Team medals ---
      div(class = "sp-section-lbl", "YOUR TEAM"),
      if (length(my_pos) > 0) {
        tagList(
          div(class = "sp-medals",
            div(class = "sp-medal sp-medal--gold",
              div(class = "sp-medal__n", golds),
              div(class = "sp-medal__lbl", "Gold")
            ),
            div(class = "sp-medal sp-medal--silver",
              div(class = "sp-medal__n", silvers),
              div(class = "sp-medal__lbl", "Silver")
            ),
            div(class = "sp-medal sp-medal--bronze",
              div(class = "sp-medal__n", bronzes),
              div(class = "sp-medal__lbl", "Bronze")
            ),
            div(class = "sp-medal sp-medal--top10",
              div(class = "sp-medal__n", top10s),
              div(class = "sp-medal__lbl", "Top 10")
            )
          ),
          if (!is.null(best_pos)) {
            div(class = "sp-best",
              tags$span(class = "sp-best__pos", ordinal(best_pos)),
              if (!is.null(best_nm))
                tags$span(class = "sp-best__athlete", paste0(" \u2013 ", best_nm)),
              if (!is.null(best_lbl))
                tags$span(class = "sp-best__race", paste0(" (", best_lbl, ")"))
            )
          }
        )
      } else {
        div(class = "sp-no-results", "Race to track your results")
      },
      div(style = "height:16px;"),

      # --- Your Team in WC Standings ---
      div(class = "sp-section-lbl", "YOUR TEAM IN WC"),
      div(class = "sp-leaders",
        div(class = "sp-leader",
          div(class = "sp-leader__g", "M"),
          fmt_ldr(my_ldr_m)
        ),
        div(class = "sp-leader",
          div(class = "sp-leader__g", "W"),
          fmt_ldr(my_ldr_w)
        )
      )
    )
  })

  output$hq_team_form <- renderUI({
    st <- career_state()
    req(st)

    nat <- toupper(trimws(st$roster$nation %||% ""))
    if (!nzchar(nat)) return(div(style = "color:var(--text-dim);", "Select a nation first"))

    asg  <- st$roster$assignments %||% list()
    devs <- st$athlete_development %||% list()

    men_names <- unique(c(asg[["M"]]$wc %||% character(), asg[["M"]]$ibu %||% character()))
    men_names <- men_names[nzchar(men_names)]
    wom_names <- unique(c(asg[["W"]]$wc %||% character(), asg[["W"]]$ibu %||% character()))
    wom_names <- wom_names[nzchar(wom_names)]

    if (length(men_names) == 0 && length(wom_names) == 0) {
      return(div(style = "color:var(--text-dim); font-size:13px;",
        "No athletes assigned yet. Go to My Team to build your squad."))
    }

    make_card <- function(nm) {
      dev         <- devs[[nm]] %||% list(form = 1.0, fatigue = 0.0)
      form_pct    <- round((dev$form    %||% 1.0) * 100)
      fc <- if (form_pct >= 105) "var(--green)" else if (form_pct >= 95) "var(--yellow)" else "var(--red)"
      div(class = "athlete-health-card",
        div(class = "athlete-health-name", nm),
        div(class = "form-bar-wrap",
          div(class = "form-bar-label", "Form"),
          div(class = "form-bar",
            div(class = "form-bar-fill",
              style = paste0("width:", min(100, max(0, form_pct - 80) * 5), "%;",
                             " background:", fc, ";"))
          ),
          div(style = paste0("font-size:11px; font-weight:700; color:", fc, ";"),
            paste0(form_pct, "%"))
        )
      )
    }

    make_group <- function(names, label) {
      if (length(names) == 0) return(NULL)
      div(class = "tf-group",
        div(class = "tf-group__label", label),
        div(class = "team-health-row",
          lapply(names, make_card)
        )
      )
    }

    div(class = "tf-wrap",
      make_group(men_names, "Men"),
      make_group(wom_names, "Women")
    )
  })

  output$hq_standings_snapshot <- renderUI({
    st  <- career_state()
    req(st)
    nat <- toupper(trimws(st$roster$nation %||% ""))
    std <- st$standings %||% list()

    render_hq_col <- function(df, gender_lbl) {
      if (!is.data.frame(df) || nrow(df) == 0) {
        return(div(class = "hq-std-col",
          div(class = "hq-std-col__hdr", gender_lbl),
          div(class = "hq-std-empty", "No results yet")
        ))
      }
      top8 <- head(df, 8L)
      rows <- lapply(seq_len(nrow(top8)), function(i) {
        r      <- top8[i, ]
        is_you <- nzchar(nat) && toupper(trimws(as.character(r$nation %||% ""))) == nat
        pos_cl <- switch(as.character(i), "1"="hq-std-pos--gold",
                         "2"="hq-std-pos--silver", "3"="hq-std-pos--bronze", "")
        div(class = paste("hq-std-row", if (is_you) "hq-std-row--you" else ""),
          div(class = paste("hq-std-pos", pos_cl), i),
          div(class = "hq-std-flag", HTML(flag_img(as.character(r$nation %||% ""), height = 12))),
          div(class = "hq-std-name", as.character(r$fullName)),
          div(class = "hq-std-pts",  as.integer(r$points))
        )
      })
      div(class = "hq-std-col",
        div(class = "hq-std-col__hdr", gender_lbl),
        div(rows)
      )
    }

    div(class = "hq-std-grid",
      render_hq_col(std$world_cup_m, "Men"),
      render_hq_col(std$world_cup_w, "Women")
    )
  })

  # ---------------------------------------------------------------
  # HQ — Last Race Top 5
  # ---------------------------------------------------------------
  output$hq_recent_results <- renderUI({
    st <- career_state()
    req(st)

    hist_idx <- st$history$races
    if (!is.data.frame(hist_idx) || nrow(hist_idx) == 0L) {
      return(div(class = "rr-empty", "No races completed yet."))
    }

    # Most recent race (last row when ordered by week then round then key)
    recent <- dplyr::arrange(hist_idx, .data$week, .data$round) |> tail(1L)
    key    <- recent$key[[1L]]
    res    <- st$history$results[[key]]

    if (!is.data.frame(res) || nrow(res) == 0L) {
      return(div(class = "rr-empty", "No result data found."))
    }

    nat  <- toupper(trimws(st$roster$nation %||% ""))
    top5 <- head(res[order(res$rank, na.last = TRUE), ], 5L)

    # Race label from key: series|round|race_type|gender
    pts <- strsplit(key, "\\|")[[1L]]
    rt_lbl  <- if (length(pts) >= 3L) switch(pts[3L], SP="Sprint", PU="Pursuit",
      IN="Individual", MS="Mass Start", SI="Short Ind.", RL="Relay", pts[3L]) else ""
    gn_lbl  <- if (length(pts) >= 4L) switch(pts[4L], M="Men's", W="Women's", "") else ""
    ser_lbl <- if (length(pts) >= 1L) pts[1L] else ""
    rnd_lbl <- if (length(pts) >= 2L) paste0("R", pts[2L]) else ""

    rows <- lapply(seq_len(nrow(top5)), function(i) {
      r      <- top5[i, ]
      rnk    <- as.integer(r$rank)
      is_you <- nzchar(nat) && toupper(trimws(as.character(r$nation %||% ""))) == nat
      pos_cl <- switch(as.character(rnk), "1"="rr-pos--gold", "2"="rr-pos--silver",
                       "3"="rr-pos--bronze", "")
      gap_str <- if ("gap" %in% names(r) && !is.na(r$gap)) as.character(r$gap) else ""
      div(class = paste("rr-row", if (is_you) "rr-row--you" else ""),
        div(class = paste("rr-pos", pos_cl), rnk),
        div(class = "rr-flag", HTML(flag_img(as.character(r$nation %||% ""), height = 12))),
        div(class = "rr-name", as.character(r$fullName)),
        div(class = "rr-gap", gap_str)
      )
    })

    div(
      div(class = "rr-header",
        div(class = "rr-header__series", paste(ser_lbl, rnd_lbl)),
        div(class = "rr-header__race",   paste(gn_lbl, rt_lbl))
      ),
      div(class = "rr-list", rows)
    )
  })

  # ---------------------------------------------------------------
  # Career race topbar label
  # ---------------------------------------------------------------
  output$career_week_banner <- renderUI({
    st <- career_state()
    req(st)
    st <- ensure_time_in_state(st)
    div(class = "bm-week-banner", paste0("Week ", st$time$week, " / ", st$time$max_week))
  })

  # ---------------------------------------------------------------
  # Biathlete profile
  # ---------------------------------------------------------------
  output$biathlete_profile_ui <- renderUI({
    # Prefer the live widget value; fall back to the programmatic selection
    # (selected_biathlete). This avoids the snap: when the selectize is reset
    # during tab navigation, input$biathlete_search briefly becomes "" so we
    # fall back to selected_biathlete() which still holds the correct name.
    search_val <- input$biathlete_search %||% ""
    name <- if (nzchar(search_val)) search_val else selected_biathlete()

    if (is.null(name) || !nzchar(name)) {
      return(div(class = "bm-biathletes__empty",
        div(class = "bm-biathletes__empty-icon", "\U0001F3BF"),
        div(class = "bm-biathletes__empty-text",
          "Search for an athlete above, or click any name in Standings or My Team.")
      ))
    }

    ath <- combined_df |> dplyr::filter(.data$fullName == name) |> dplyr::slice(1)
    if (nrow(ath) == 0) return(div(class = "bm-biathletes__empty",
      div(class = "bm-biathletes__empty-text", "Athlete not found in database.")))

    st  <- career_state()
    dev <- if (!is.null(st)) st$athlete_development[[name]] %||% list() else list()

    gender_str   <- toupper(as.character(ath$gender %||% "M"))
    gender_label <- if (gender_str == "M") "Men" else "Women"
    gender_key   <- if (gender_str == "M") "m" else "w"
    nation_code  <- toupper(trimws(as.character(ath$nation %||% "")))

    # Only expose form/fatigue/training for athletes on the player's own team
    my_nation  <- toupper(trimws(st$roster$nation %||% ""))
    is_my_team <- nzchar(my_nation) && nzchar(nation_code) && (nation_code == my_nation)

    # Current-week assignment label
    # Player's team: reflect live WC/IBU assignment; others: static level field
    level_label <- if (is_my_team) {
      wc_ids  <- (st$roster$assignments[[gender_str]] %||% list())$wc  %||% character()
      ibu_ids <- (st$roster$assignments[[gender_str]] %||% list())$ibu %||% character()
      if (name %in% wc_ids)       "World Cup"
      else if (name %in% ibu_ids) "IBU Cup"
      else                        "\u2014"
    } else {
      as.character(ath$level %||% "")
    }

    training_raw   <- if (is_my_team && !is.null(st)) st$training$assignments[[name]] %||% "none" else "none"
    training_label <- switch(training_raw,
      ski = "Skiing", prone = "Prone Shooting", stand = "Standing Shooting",
      recovery = "Recovery", prep = "Race Prep", "\u2014")

    form    <- as.numeric(dev$form    %||% 1.0)
    fatigue <- as.numeric(dev$fatigue %||% 0.0)

    ski_rat <- pmin(99L, as.integer(ath$ski_rating)             + as.integer(dev$ski_bonus   %||% 0))
    acc_rat <- pmin(99L, as.integer(ath$shoot_accuracy_rating)  + as.integer(dev$prone_bonus %||% 0))
    spd_rat <- pmin(99L, as.integer(ath$shoot_speed_rating)     + as.integer(dev$stand_bonus %||% 0))
    ovr_rat <- as.integer(ath$overall_rating)

    wc_stand  <- if (!is.null(st)) st$standings[[paste0("world_cup_", gender_key)]]  %||% data.frame() else data.frame()
    ibu_stand <- if (!is.null(st)) st$standings[[paste0("ibu_cup_",   gender_key)]]  %||% data.frame() else data.frame()
    wc_row    <- if (is.data.frame(wc_stand)  && nrow(wc_stand)  > 0) dplyr::filter(wc_stand,  .data$fullName == name) else data.frame()
    ibu_row   <- if (is.data.frame(ibu_stand) && nrow(ibu_stand) > 0) dplyr::filter(ibu_stand, .data$fullName == name) else data.frame()

    # Race history for this athlete
    race_hist <- NULL
    if (!is.null(st) && is.list(st$history$results) && length(st$history$results) > 0) {
      hist_idx <- st$history$races
      if (is.data.frame(hist_idx) && nrow(hist_idx) > 0) {
        rows_list <- lapply(seq_len(nrow(hist_idx)), function(i) {
          ri     <- hist_idx[i, ]
          res_df <- st$history$results[[ri$key]]
          if (is.null(res_df) || !is.data.frame(res_df)) return(NULL)
          ath_r  <- dplyr::filter(res_df, .data$fullName == name)
          if (nrow(ath_r) == 0) return(NULL)
          data.frame(
            week         = as.integer(ri$week),
            series       = as.character(ri$series),
            round        = as.integer(ri$round),
            venue_id     = as.character(ri$venue_id),
            race_type    = as.character(ri$race_type),
            gender       = as.character(ri$gender),
            rank         = as.integer(ath_r$rank[[1]]),
            total_misses = as.integer(ath_r$total_misses[[1]]),
            gap          = as.character(ath_r$gap[[1]]),
            stringsAsFactors = FALSE
          )
        })
        rows_list <- Filter(Negate(is.null), rows_list)
        if (length(rows_list) > 0)
          race_hist <- dplyr::bind_rows(rows_list) |> dplyr::arrange(.data$week, .data$round)
      }
    }

    # Headshot
    headshot_file <- paste0(tolower(gsub(" ", "_", name)), ".png")
    headshot_src  <- paste0("headshots/", headshot_file)
    has_headshot  <- file.exists(file.path("www", "headshots", headshot_file))

    # Helper: rating tier class — matches race biathlete page medal system
    rating_col <- function(v) {
      if (v >= 90) "platinum"
      else if (v >= 80) "gold"
      else if (v >= 70) "silver"
      else if (v >= 60) "bronze"
      else "gray"
    }

    # Helper: attribute bar row
    attr_bar <- function(label, val_display, fill_pct, color_class) {
      div(class = "bm-attr-row",
        div(class = "bm-attr-row__label", label),
        div(class = "bm-attr-row__bar",
          div(class = paste0("bm-attr-row__fill bm-attr-row__fill--", color_class),
              style = paste0("width:", pmin(100, pmax(0, fill_pct)), "%;"))
        ),
        div(class = "bm-attr-row__val", val_display)
      )
    }

    ovr_col <- rating_col(ovr_rat)
    ski_col <- rating_col(ski_rat)
    acc_col <- rating_col(acc_rat)
    spd_col <- rating_col(spd_rat)

    form_pct  <- round((form - 1) * 100)
    form_disp <- if (form_pct >= 0) paste0("+", form_pct, "%") else paste0(form_pct, "%")
    form_cls  <- if (form >= 1.05) "good" else if (form < 0.92) "bad" else "warn"
    form_fill <- round(pmin(100, pmax(0, (form - 0.8) / 0.4 * 100)))

    fat_pct   <- round(fatigue * 100)
    fat_cls   <- if (fat_pct > 65) "bad" else if (fat_pct > 35) "warn" else "good"

    # Season standing blocks
    season_block <- function(series_label, srow) {
      if (nrow(srow) > 0) {
        div(class = "bm-ath-season__series",
          div(class = "bm-ath-season__series-title",
            paste0(series_label, " \u2014 ", gender_label)),
          div(class = "bm-ath-season__rank",  paste0("#", srow$rank[1])),
          div(class = "bm-ath-season__points", paste0(as.integer(srow$points[1]), " pts")),
          div(class = "bm-ath-season__stats",
            span(class = "bm-ath-season__stat",   paste0(srow$starts[1], " starts")),
            span(class = "bm-ath-season__sep",    " \u2022 "),
            span(class = "bm-ath-season__stat",   paste0(srow$wins[1], " wins"))
          )
        )
      } else {
        div(class = "bm-ath-season__series",
          div(class = "bm-ath-season__series-title",
            paste0(series_label, " \u2014 ", gender_label)),
          div(class = "bm-ath-season__none", "No results yet")
        )
      }
    }

    # Race type label
    race_type_lbl <- function(rt) switch(rt,
      SP = "Sprint", PU = "Pursuit", IN = "Individual", MS = "Mass Start",
      RL = "Relay", MX = "Mixed Relay", SMX = "Single Mixed", rt)

    # Race results section
    results_section <- if (!is.null(race_hist) && nrow(race_hist) > 0) {
      result_rows <- lapply(seq_len(nrow(race_hist)), function(i) {
        r       <- race_hist[i, ]
        pos_cls <- if (!is.na(r$rank) && r$rank == 1L)  "bm-ath-result__pos--gold"
                   else if (!is.na(r$rank) && r$rank <= 3L)  "bm-ath-result__pos--silver"
                   else if (!is.na(r$rank) && r$rank <= 10L) "bm-ath-result__pos--bronze"
                   else ""
        div(class = "bm-ath-result__row",
          div(class = "bm-ath-result__week",   paste0("Wk ", r$week)),
          div(class = "bm-ath-result__series", r$series),
          div(class = "bm-ath-result__type",   race_type_lbl(r$race_type)),
          div(class = paste0("bm-ath-result__pos ", pos_cls), paste0("#", r$rank)),
          div(class = "bm-ath-result__miss",   paste0(r$total_misses, "M")),
          div(class = "bm-ath-result__gap",    r$gap)
        )
      })
      div(class = "bm-ath-results",
        div(class = "bm-ath-results__header",
          div(class = "bm-ath-results__title", "Race Results This Season")
        ),
        div(class = "bm-ath-result__table",
          div(class = "bm-ath-result__head",
            div(class = "bm-ath-result__week",   "Wk"),
            div(class = "bm-ath-result__series", "Series"),
            div(class = "bm-ath-result__type",   "Race"),
            div(class = "bm-ath-result__pos",    "Pos"),
            div(class = "bm-ath-result__miss",   "Miss"),
            div(class = "bm-ath-result__gap",    "Gap")
          ),
          result_rows
        )
      )
    } else {
      div(class = "bm-ath-results",
        div(class = "bm-ath-results__header",
          div(class = "bm-ath-results__title", "Race Results This Season")
        ),
        div(class = "bm-ath-results__none",
          "No race results recorded yet. Results populate after each completed or simulated race.")
      )
    }

    # ---- Assemble the full profile ----
    div(class = "bm-ath-profile",

      # Header card
      div(class = "bm-ath-header",
        # Portrait headshot
        if (has_headshot) {
          div(class = "bm-ath-header__headshot",
            tags$img(src = headshot_src, class = "bm-ath-headshot", alt = name)
          )
        },
        div(class = "bm-ath-header__flag",
          HTML(flag_img(nation_code, height = 52))
        ),
        div(class = "bm-ath-header__info",
          div(class = "bm-ath-header__name", name),
          div(class = "bm-ath-header__sub",
            span(class = "bm-ath-header__nat", nation_code),
            if (TRUE) {
              lvl_mod <- if (!is_my_team) ""
                         else if (level_label == "World Cup") "--wc"
                         else if (level_label == "IBU Cup")   "--ibu"
                         else "--none"
              span(class = paste0("bm-ath-header__level", if (nzchar(lvl_mod)) paste0(" bm-ath-header__level", lvl_mod) else ""),
                   level_label)
            }
          )
        ),
        div(class = "bm-ath-header__status",
          if (is_my_team) {
            div(class = "bm-ath-status",
              div(class = "bm-ath-status__item",
                span(class = "bm-ath-status__label", "Training"),
                span(class = "bm-ath-status__val",   training_label)
              ),
              div(class = "bm-ath-status__item",
                span(class = "bm-ath-status__label", "Form"),
                span(class = paste0("bm-ath-status__val bm-ath-status__val--", form_cls), form_disp)
              ),
              div(class = "bm-ath-status__item",
                span(class = "bm-ath-status__label", "Fatigue"),
                span(class = paste0("bm-ath-status__val bm-ath-status__val--", fat_cls),
                     paste0(fat_pct, "%"))
              )
            )
          },
          div(class = paste0("bm-ath-header__ovr bm-ath-header__ovr--", ovr_col), ovr_rat)
        )
      ),

      # Attributes + Season (two columns)
      div(class = "bm-ath-body",
        div(class = "bm-ath-attrs",
          div(class = "bm-ath-attrs__title", "Attributes"),
          attr_bar("Skiing",         ski_rat, ski_rat, ski_col),
          attr_bar("Shoot Accuracy", acc_rat, acc_rat, acc_col),
          attr_bar("Shoot Speed",    spd_rat, spd_rat, spd_col),
          if (is_my_team) {
            tagList(
              div(class = "bm-ath-attrs__divider"),
              attr_bar("Form",    form_disp, form_fill, if (form >= 1.0) "good" else "warn"),
              attr_bar("Fatigue", paste0(fat_pct, "%"), fat_pct, fat_cls)
            )
          }
        ),
        div(class = "bm-ath-season",
          div(class = "bm-ath-season__title", "This Season"),
          season_block("World Cup", wc_row),
          season_block("IBU Cup",   ibu_row)
        )
      ),

      # Race results
      results_section
    )
  })
}
