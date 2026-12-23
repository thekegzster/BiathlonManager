# Career hub: sidebar, week progression, saving, HQ dashboard and athlete profiles.
server_career <- function(input, output, session, career_state, race) {

  # ---------------------------------------------------------------
  # Sidebar navigation state
  # ---------------------------------------------------------------
  career_nav_tab     <- reactiveVal("HQ")
  selected_biathlete <- reactiveVal(NULL)

  # Used by the sidebar buttons and by other modules (e.g. after a race)
  go_career_tab <- function(tab) career_nav_tab(tab)
  session$userData$go_career_tab <- go_career_tab
  observeEvent(input$career_nav, go_career_tab(input$career_nav))

  # Highlight the current tab, once the sidebar has been drawn
  observe({
    req(session$userData$get_mode() == "career")
    tab <- career_nav_tab()
    session$onFlushed(function() session$sendCustomMessage("set_career_nav_active", tab))
  })

  # Navigate to Biathlete profile from any other tab/module
  session$userData$go_biathlete <- function(name) {
    selected_biathlete(name)
    go_career_tab("Biathletes")
  }

  # Fill the search box when the tab opens. Choices and selection go in one call;
  # splitting them makes the box briefly reset and the profile jump.
  observeEvent(career_nav_tab(), {
    req(career_nav_tab() == "Biathletes")
    updateSelectizeInput(session, "biathlete_search",
                         choices  = sort(athlete_pool(career_state())$fullName),
                         selected = selected_biathlete() %||% character(0))
  })

  observeEvent(input$biathlete_search, {
    if (nzchar(input$biathlete_search)) selected_biathlete(input$biathlete_search)
  })

  # Main tab content switcher
  output$career_tab_content <- renderUI({
    switch(career_nav_tab(),
      "HQ"         = career_hq_ui(),
      "My Team"    = career_myteam_ui(),
      "Training"   = career_training_ui(),
      "Calendar"   = career_calendar_ui(),
      "Standings"  = career_standings_ui(),
      "Results"    = career_results_ui(),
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
      "Results"    = "Race Results",
      "Biathletes" = "Biathletes"
    )
    tags$span(titles[[career_nav_tab()]] %||% career_nav_tab())
  })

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

    st$time$max_week <- 10L  # one round of races per week

    st$time$week <- max(0L, min(st$time$week, st$time$max_week))
    st
  }

  observe({
    st <- career_state()
    req(st)
    st2 <- ensure_time_in_state(st)
    if (!identical(st, st2)) career_state(st2)
  })

  # ---------------------------------------------------------------
  # Advance — go to next pending race this week, or advance week
  # ---------------------------------------------------------------

  observeEvent(input$career_advance_week_btn, {
    st <- career_state()
    req(st)
    st <- ensure_time_in_state(st)

    # Races still to run this week come first
    next_race <- find_next_pending_race(st)
    if (!is.null(next_race)) {
      session$userData$launch_career_race(next_race)
      return()
    }

    # All races done: next week, or the end of the season
    if (st$time$week >= st$time$max_week) {
      session$userData$set_mode("career_season")
      return()
    }

    before <- st
    st <- apply_training_week(st)
    st$time$week <- as.integer(st$time$week + 1L)

    st$ui <- st$ui %||% list()
    r <- if (st$time$week >= 1L && st$time$week <= 10L) st$time$week else 1L
    st$ui$calendar_wc_round  <- r
    st$ui$calendar_ibu_round <- r

    career_state(st)
    request_save()
    showNotification(paste0("Advanced to Week ", st$time$week, "."),
                     type = "message", duration = 2)

    setbacks <- new_setbacks(before, st)
    # Rivals only make the news when a big name is out
    stars     <- current_athletes(athlete_pool(st), st) |> filter(overall_rating >= 93, !fullName %in% squad_names(st))
    newly_out <- filter(stars, out, !map_lgl(fullName, \(n) is_out(get_dev(before, n))))
    if (nrow(newly_out) > 0) {
      showNotification(tagList(pmap(select(newly_out, fullName, nation, setback), function(fullName, nation, setback) {
        div(HTML(flag_img(nation, height = 12)), fullName, setback_chip(setback))
      })), duration = 8)
    }
    if (length(setbacks) > 0) {
      showNotification(tagList(imap(setbacks, \(who, what) div(tags$b(what), " ", paste(who, collapse = ", "))) |> unname()),
                       type = "warning", duration = 8)
    }
  })

  # Let the rest of this week's races run without watching them
  observeEvent(input$career_simulate_week_btn, {
    st <- ensure_time_in_state(req(career_state()))
    if (is.null(find_next_pending_race(st))) {
      showNotification("No races left this week.", type = "message", duration = 2)
      return()
    }
    withProgress(message = "Simulating", value = 0, {
      st <- simulate_week(st, function(share, info) {
        setProgress(share, detail = paste(info$series, race_title(info$race_type, info$gender)))
      })
    })
    career_state(st)
    request_save()
    go_career_tab("HQ")
  })

  # ---------------------------------------------------------------
  # Save
  # ---------------------------------------------------------------
  # Autosave requests made in the same moment are combined into one write
  save_pending <- reactiveVal(FALSE)
  request_save <- function() save_pending(TRUE)
  session$userData$request_career_save <- request_save

  observe({
    req(save_pending())
    save_pending(FALSE)
    st <- isolate(career_state())
    req(st)
    tryCatch(save_career_state(st), error = function(e) {
      showNotification(paste("Autosave failed:", conditionMessage(e)), type = "error")
    })
  })

  observeEvent(input$career_save_btn, {
    st <- career_state()
    req(st)
    ok <- tryCatch({ save_career_state(st); TRUE }, error = function(e) {
      showNotification(paste("Save failed:", e$message), type = "error")
      FALSE
    })
    if (ok) showNotification("Saved.", type = "message", duration = 2)
  }, ignoreInit = TRUE)

  # ---------------------------------------------------------------
  # Exit race
  # ---------------------------------------------------------------
  observeEvent(input$career_exit_race_btn, {
    showModal(modalDialog(
      title = "Exit Race?",
      "Are you sure you want to leave this race and return to HQ?",
      footer = tagList(
        modalButton("Cancel"),
        actionButton("career_exit_race_confirm", "Leave", class = "bm-btn bm-btn--primary")
      ),
      easyClose = TRUE, class = "bm-modal"
    ))
  }, ignoreInit = TRUE)

  observeEvent(input$career_exit_race_confirm, {
    removeModal()
    session$userData$set_mode("career")
    go_career_tab("HQ")
    reset_race(race)
  })

  # ---------------------------------------------------------------
  # HQ Dashboard outputs
  # ---------------------------------------------------------------

  output$hq_team_nation_label <- renderUI({
    st <- career_state()
    nat <- toupper(trimws(st$roster$nation %||% ""))
    if (nzchar(nat)) {
      HTML(paste0(flag_img(nat, height = 13), "&nbsp;", nat))
    } else tags$span("")
  })

  output$hq_upcoming_races <- renderUI({
    st <- career_state()
    req(st, st$calendar$race_calendar)

    # Always show both series: up to 3 World Cup races, then 2 IBU Cup races
    collect_series_pending <- function(series_name, max_items) {
      rows <- lapply(1:10, function(r) pending_races(st, series_name, r))
      head(do.call(rbind, rows), max_items)
    }
    pending_wc  <- collect_series_pending("World Cup", 3L)
    pending_ibu <- collect_series_pending("IBU Cup",   2L)
    pending     <- rbind(pending_wc, pending_ibu)

    if (nrow(pending) == 0) {
      return(div(style = "color:var(--text-dim); font-size:13px;", "Season complete!"))
    }

    # The first race of each series is up next
    next_rows <- c(if (nrow(pending_wc)) 1L, if (nrow(pending_ibu)) nrow(pending_wc) + 1L)

    items <- lapply(seq_len(nrow(pending)), function(i) {
      u       <- pending[i, ]
      is_next <- i %in% next_rows

      div(class = paste0("upcoming-race__item", if (is_next) " upcoming-race__item--next"),
        div(class = "upcoming-race__left",
          div(class = "upcoming-race__flag", HTML(flag_img(u$country, height = 14))),
          div(
            div(class = "upcoming-race__venue", u$venue),
            div(class = "upcoming-race__detail",
              paste0(u$series, " R", u$round, "  \u2022  ", race_title(u$race_type, u$gender))
            )
          )
        ),
        if (is_next && u$round == st$time$week) {
          tags$button(
            class = "upcoming-race__go-btn", "Race \u2192",
            onclick = sprintf("Shiny.setInputValue('upcoming_race_go', '%s', {priority: 'event'})", u$series)
          )
        }
      )
    })
    div(class = "upcoming-race", items)
  })

  observeEvent(input$upcoming_race_go, {
    st    <- career_state()
    races <- pending_races(st, input$upcoming_race_go, st$time$week)
    req(nrow(races) > 0)
    session$userData$launch_career_race(race_info(races[1, ]))
  })

  output$hq_season_progress <- renderUI({
    st <- career_state()
    req(st, st$time, st$calendar$race_calendar)

    week     <- st$time$week
    max_week <- st$time$max_week
    pct      <- round(week / max_week * 100)

    # Completed / total races per series, not counting relays
    count_races <- function(series_name) {
      solo   <- function(df) sum(!df$race_type %in% c("RL", "MX", "SMX"))
      cal    <- st$calendar$race_calendar
      total  <- solo(cal[cal$series == series_name, ])
      left   <- sum(vapply(1:10, function(r) solo(pending_races(st, series_name, r)), numeric(1)))
      list(done = total - left, total = total)
    }

    wc_r  <- count_races("World Cup")
    ibu_r <- count_races("IBU Cup")

    wc_pct  <- if (wc_r$total  > 0) round(wc_r$done  / wc_r$total  * 100) else 0L
    ibu_pct <- if (ibu_r$total > 0) round(ibu_r$done / ibu_r$total * 100) else 0L

    # Every finish by one of the player's athletes, best first
    m_names <- squad_names(st, "M")
    w_names <- squad_names(st, "W")
    finishes <- imap(st$history$results, function(df, key) {
      if (!"fullName" %in% names(df)) return(NULL)   # relays are scored by nation
      df |>
        filter(fullName %in% c(m_names, w_names)) |>
        transmute(rank, fullName, key = key)
    }) |> bind_rows()

    my_pos   <- as.integer(finishes[["rank"]])
    best_pos <- NULL
    if (length(my_pos) > 0) {
      best     <- finishes[which.min(my_pos), ]
      best_pos <- as.integer(best$rank)
      best_nm  <- best$fullName
      parts    <- strsplit(best$key, "|", fixed = TRUE)[[1]]
      best_lbl <- paste0(race_title(parts[3], parts[4]), " \u00b7 R", parts[2])
    }

    golds   <- sum(my_pos == 1L)
    silvers <- sum(my_pos == 2L)
    bronzes <- sum(my_pos == 3L)
    top10s  <- sum(my_pos <= 10L)

    # Best-ranked squad member in the World Cup standings
    find_my_best <- function(standings, squad) {
      mine <- standings[standings$fullName %in% squad, ]
      if (NROW(mine) == 0) return(NULL)
      best <- mine[which.min(mine$rank), ]
      list(rank = best$rank, name = best$fullName, pts = best$points)
    }

    my_ldr_m <- find_my_best(st$standings$world_cup_m, m_names)
    my_ldr_w <- find_my_best(st$standings$world_cup_w, w_names)

    fmt_ldr <- function(ldr) {
      if (is.null(ldr)) return(div(class = "sp-leader__name sp-dim", "\u2014 not ranked"))
      tagList(
        div(class = "sp-leader__rank", paste0("#", ldr$rank)),
        div(class = "sp-leader__name", ldr$name),
        div(class = "sp-leader__pts",  paste0(ldr$pts, " pts"))
      )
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
      div(style = "height:12px;"),

      # --- Federation goals ---
      lapply(st$goals, \(g) goal_line(goal_status(g, st))),
      div(style = "height:12px;"),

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
              tags$span(class = "sp-best__athlete", paste0(" \u2013 ", best_nm)),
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

    men_names <- squad_names(st, "M")
    wom_names <- squad_names(st, "W")

    if (length(men_names) == 0 && length(wom_names) == 0) {
      return(div(style = "color:var(--text-dim); font-size:13px;",
        "No athletes assigned yet. Go to My Team to build your squad."))
    }

    team <- current_athletes(filter(own_athletes(st), fullName %in% c(men_names, wom_names)), st)
    make_card <- function(nm) {
      a      <- team[match(nm, team$fullName), ]
      energy <- round(a$energy)
      color  <- energy_color(energy)
      div(class = "athlete-health-card",
        div(class = "athlete-health-name", span(nm), form_arrow(a$form), setback_chip(a$setback[[1]])),
        div(class = "form-bar-wrap",
          div(class = "form-bar",
            div(class = "form-bar-fill", style = paste0("width:", energy, "%; background:", color, ";"))
          ),
          div(style = paste0("font-size:11px; font-weight:700; color:", color, ";"), energy)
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
      if (NROW(df) == 0) {
        return(div(class = "hq-std-col",
          div(class = "hq-std-col__hdr", gender_lbl),
          div(class = "hq-std-empty", "No results yet")
        ))
      }
      top8 <- head(df, 8L)
      rows <- lapply(seq_len(nrow(top8)), function(i) {
        r      <- top8[i, ]
        is_you <- nzchar(nat) && toupper(trimws(as.character(r$nation %||% ""))) == nat
        pos_cl <- medal_class(i, "hq-std-pos--")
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

    rows <- lapply(seq_len(nrow(top5)), function(i) {
      r      <- top5[i, ]
      rnk    <- as.integer(r$rank)
      is_you <- nzchar(nat) && toupper(trimws(as.character(r$nation %||% ""))) == nat
      pos_cl <- medal_class(rnk, "rr-pos--")
      div(class = paste("rr-row", if (is_you) "rr-row--you" else ""),
        div(class = paste("rr-pos", pos_cl), rnk),
        div(class = "rr-flag", HTML(flag_img(as.character(r$nation %||% ""), height = 12))),
        div(class = "rr-name", if ("fullName" %in% names(r)) r$fullName else r$nation),
        div(class = "rr-gap", r$gap)
      )
    })

    div(
      div(class = "rr-header",
        div(class = "rr-header__series", paste0(recent$series, " R", recent$round)),
        div(class = "rr-header__race",   race_title(recent$race_type, recent$gender))
      ),
      div(class = "rr-list", rows)
    )
  })

  # ---------------------------------------------------------------
  # Biathlete profile
  # ---------------------------------------------------------------
  output$biathlete_profile_ui <- renderUI({
    # The search box is briefly empty while the tab loads, so fall back to the
    # last selected athlete.
    search_val <- input$biathlete_search %||% ""
    name <- if (nzchar(search_val)) search_val else selected_biathlete()

    if (is.null(name) || !nzchar(name)) {
      return(div(class = "bm-biathletes__empty",
        div(class = "bm-biathletes__empty-icon", "\U0001F3BF"),
        div(class = "bm-biathletes__empty-text",
          "Search for an athlete above, or click any name in Standings or My Team.")
      ))
    }

    st  <- career_state()
    ath <- filter(athlete_pool(st), fullName == name)
    if (nrow(ath) == 0) return(div(class = "bm-biathletes__empty",
      div(class = "bm-biathletes__empty-text", "Athlete not found in database.")))

    dev <- get_dev(st, name)

    gender_str   <- toupper(as.character(ath$gender %||% "M"))
    gender_name  <- if (gender_str == "M") "Men" else "Women"
    gender_key   <- if (gender_str == "M") "m" else "w"
    nation_code  <- toupper(trimws(as.character(ath$nation %||% "")))

    # Energy and training are only known for athletes on the player's own team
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

    training_label <- TRAINING_PLANS[[get_plan(st, name)]]$label
    energy         <- round(dev$energy)
    energy_cls     <- if (energy >= TIRED_BELOW) "good" else if (energy >= TIRED_BELOW / 2) "warn" else "bad"

    ath <- current_athletes(ath, st)
    ski_rat <- round(ath$ski_rating)
    prone_rat <- round(ath$prone_rating)
    stand_rat <- round(ath$stand_rating)
    spd_rat <- round(ath$shoot_speed_rating)
    ovr_rat <- round(ath$overall_rating)

    standing_row <- function(series) {
      s <- st$standings[[paste0(series, "_", gender_key)]]
      s[s$fullName == name, ]
    }
    wc_row  <- standing_row("world_cup")
    ibu_row <- standing_row("ibu_cup")

    # This athlete's race history (relays have no per-athlete result)
    race_hist <- pmap(st$history$races, function(key, week, series, race_type, ...) {
      res <- st$history$results[[key]]
      if (!"fullName" %in% names(res)) return(NULL)
      res |>
        filter(fullName == name) |>
        transmute(week, series, race_type, rank, total_misses, gap)
    }) |> bind_rows()

    headshot <- headshot_src(name)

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
    prone_col <- rating_col(prone_rat)
    stand_col <- rating_col(stand_rat)
    spd_col <- rating_col(spd_rat)

    # Season standing blocks
    season_block <- function(series_label, srow) {
      if (NROW(srow) > 0) {
        div(class = "bm-ath-season__series",
          div(class = "bm-ath-season__series-title",
            paste0(series_label, " \u2014 ", gender_name)),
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
            paste0(series_label, " \u2014 ", gender_name)),
          div(class = "bm-ath-season__none", "No results yet")
        )
      }
    }

    # Race results section
    results_section <- if (nrow(race_hist) > 0) {
      result_rows <- lapply(seq_len(nrow(race_hist)), function(i) {
        r       <- race_hist[i, ]
        pos_cls <- if (!is.na(r$rank) && r$rank == 1L)  "bm-ath-result__pos--gold"
                   else if (!is.na(r$rank) && r$rank <= 3L)  "bm-ath-result__pos--silver"
                   else if (!is.na(r$rank) && r$rank <= 10L) "bm-ath-result__pos--bronze"
                   else ""
        div(class = "bm-ath-result__row",
          div(class = "bm-ath-result__week",   paste0("Wk ", r$week)),
          div(class = "bm-ath-result__series", r$series),
          div(class = "bm-ath-result__type",   race_label(r$race_type)),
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
        if (!is.null(headshot)) {
          div(class = "bm-ath-header__headshot",
            tags$img(src = headshot, class = "bm-ath-headshot", alt = name)
          )
        },
        div(class = "bm-ath-header__flag",
          HTML(flag_img(nation_code, height = 52))
        ),
        div(class = "bm-ath-header__info",
          div(class = "bm-ath-header__name", name),
          div(class = "bm-ath-header__sub",
            span(class = "bm-ath-header__nat", nation_code),
            if (!is.na(ath$age)) span(paste("Age", ath$age)),
            span(
              class = paste0("bm-ath-header__level", if (is_my_team) switch(level_label,
                "World Cup" = " bm-ath-header__level--wc",
                "IBU Cup"   = " bm-ath-header__level--ibu",
                " bm-ath-header__level--none"
              )),
              level_label
            ),
            setback_chip(dev$setback),
            lapply(past_globes(st, name), \(g) span(class = "globe-chip", g))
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
                span(class = "bm-ath-status__label", "Energy"),
                span(class = paste0("bm-ath-status__val bm-ath-status__val--", energy_cls), energy)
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
          attr_bar("Skiing",      tagList(ski_rat, form_arrow(ath$ski_form %||% 0)), ski_rat, ski_col),
          attr_bar("Prone",       tagList(prone_rat, form_arrow(ath$prone_form %||% 0)), prone_rat, prone_col),
          attr_bar("Standing",    tagList(stand_rat, form_arrow(ath$stand_form %||% 0)), stand_rat, stand_col),
          attr_bar("Shoot Speed", spd_rat, spd_rat, spd_col),
          if (is_my_team) {
            tagList(
              div(class = "bm-ath-attrs__divider"),
              attr_bar("Energy", energy, energy, energy_cls)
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
