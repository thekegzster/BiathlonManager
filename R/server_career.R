# Career hub: sidebar, week progression, saving, HQ dashboard and athlete profiles.
server_career <- function(input, output, session, career_state, race) {

  # ---------------------------------------------------------------
  # Sidebar navigation state
  # ---------------------------------------------------------------
  career_nav_tab     <- reactiveVal("HQ")
  selected_biathlete <- reactiveVal(NULL)
  previous_tab       <- reactiveVal(NULL)  # where the Back button on a profile leads

  # Used by the sidebar buttons and by other modules (e.g. after a race)
  go_career_tab <- function(tab) career_nav_tab(tab)
  session$userData$go_career_tab <- go_career_tab
  observeEvent(input$career_nav, {
    previous_tab(NULL)
    go_career_tab(input$career_nav)
  })

  # Highlight the current tab, once the sidebar has been drawn
  observe({
    req(session$userData$get_mode() == "career")
    tab <- career_nav_tab()
    session$onFlushed(function() session$sendCustomMessage("set_career_nav_active", tab))
  })

  # Navigate to Biathlete profile from any other tab/module
  session$userData$go_biathlete <- function(name) {
    selected_biathlete(name)
    previous_tab(isolate(career_nav_tab()))
    go_career_tab("Biathletes")
  }

  output$biathlete_back_ui <- renderUI({
    req(previous_tab())
    actionButton("biathlete_back", paste("\u2190", previous_tab()), class = "bm-btn bm-btn--sm")
  })
  observeEvent(input$biathlete_back, {
    tab <- req(previous_tab())
    previous_tab(NULL)
    go_career_tab(tab)
    session$onFlushed(function() session$sendCustomMessage("restore_scroll", tab))
  })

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
      "HQ"         = uiOutput("hq"),
      "My Team"    = {
        session$userData$redraw_my_team()
        career_myteam_ui()
      },
      "Training"   = career_training_ui(),
      "Calendar"   = career_calendar_ui(),
      "Standings"  = isolate(career_standings_ui(input$standings_series, input$standings_gender_wc, input$standings_gender_ibu)),
      "Results"    = isolate(career_results_ui(session$userData$opened_series() %||% input$results_series)),
      "Biathletes" = career_biathletes_ui(),
      uiOutput("hq")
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
    tagList(HTML(flag_img(norm_code(st$roster$nation), height = 13)), tags$span(st$meta$player_name %||% "Manager"))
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

    st$time$max_week <- season_weeks(st)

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

  run_races <- function(st, until = NULL) {
    if (if (is.null(until)) is.null(find_next_pending_race(st)) else identical(race_info(pending_races(st, until$series, st$time$week)[1, ]), until)) return(st)
    withProgress(message = "Simulating", value = 0, {
      simulate_week(st, function(share, info) {
        setProgress(share, detail = paste(series_title(info$series, current_season(st)), race_title(info$race_type, info$gender)))
      }, until)
    })
  }

  # Pick a team for a race; earlier ones without the player's athletes are run first
  start_own_race <- function(info) {
    career_state(run_races(career_state(), until = info))
    session$userData$launch_career_race(info)
  }

  observeEvent(input$career_advance_week_btn, {
    st <- career_state()
    req(st)
    st <- ensure_time_in_state(st)

    # Races still to run this week come first
    next_race <- next_own_race(st)
    if (!is.null(next_race)) return(start_own_race(next_race))

    # The rest of the week goes on without the player's athletes
    st <- run_races(st)
    career_state(st)

    # All races done: next week, or the end of the season
    if (st$time$week >= st$time$max_week) {
      session$userData$set_mode("career_season")
      return()
    }

    before <- st
    st <- apply_training_week(st)
    st$time$week <- as.integer(st$time$week + 1L)
    st <- next_moment(weekly_moods(st))
    news <- st$team_life$news
    st$team_life$news <- NULL

    st$ui <- st$ui %||% list()
    cal <- st$calendar$race_calendar
    r   <- cal$round[match(st$time$week, cal$week)]
    st$ui$calendar_wc_round  <- r
    st$ui$calendar_ibu_round <- r

    career_state(st)
    request_save()
    showNotification(paste0("Advanced to Week ", st$time$week, "."),
                     type = "message", duration = 2)
    for (n in news) showNotification(tagList(tags$b(n$name), paste0(" \u201c", n$text, "\u201d")), type = "warning", duration = 10)
    if (!is.null(st$team_life$moment)) go_career_tab("HQ")
    if (isTRUE(weeks_to_champs(st) == 0L)) showModal(champs_modal(st))
    if (isTRUE(weeks_to_champs(st) == -2L)) showModal(champs_modal(st, closing = TRUE))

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
    career_state(run_races(st))
    request_save()
    go_career_tab("HQ")
  })

  # ---------------------------------------------------------------
  # Goals reached by the latest races. Places in the standings can still change, so
  # those are only settled at the end of the season.
  # ---------------------------------------------------------------
  goals_done <- reactiveVal(NULL)
  observeEvent(list(career_state()$meta$save_name, career_state()$progress$season, NROW(career_state()$history$races)), {
    st     <- career_state()
    done   <- keep(goals_status(st), \(g) g$done && g$kind == "finishes")
    career <- paste(st$meta$save_name, st$progress$season)
    before <- goals_done()
    goals_done(list(career = career, labels = map_chr(done, "label")))
    if (!identical(before$career, career)) return()
    for (goal in discard(done, \(g) g$label %in% before$labels)) {
      showNotification(goal_line(goal, "goal--news"), duration = 10, type = "message")
    }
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
  # HQ (R/ui/ui_hq.R)
  # ---------------------------------------------------------------
  output$hq <- renderUI({
    st <- career_state()
    req(st$time$week, st$calendar$race_calendar)
    hq_ui(st)
  })

  observeEvent(input$upcoming_race_go, {
    start_own_race(req(next_own_race(career_state(), input$upcoming_race_go)))
  })
  observeEvent(input$moment_answer, {
    career_state(answer_moment(req(career_state()), input$moment_answer))
    request_save()
  })
  observeEvent(input$hq_athlete, {
    req(input$hq_athlete %in% athlete_pool(career_state())$fullName)
    session$userData$go_biathlete(input$hq_athlete)
  })
  observeEvent(input$hq_race, {
    req(input$hq_race %in% career_state()$history$races$key)
    session$userData$open_race(input$hq_race)
    go_career_tab("Results")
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
      else if (name %in% st$roster$assignments[[gender_str]]$rest) "Resting"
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
        transmute(week, series = series_title(!!series, current_season(st)), race_type, rank, total_misses, gap)
    }) |> bind_rows()

    medals   <- filter(all_medals(st), fullName == name)
    headshot <- headshot_src(name)
    season   <- season_stats(st, filter(athlete_pool(st), fullName == name))

    # Helper: rating tier class — matches race biathlete page medal system
    rating_col <- function(v) {
      if (v >= 90) "platinum"
      else if (v >= 80) "gold"
      else if (v >= 70) "silver"
      else if (v >= 60) "bronze"
      else "gray"
    }

    stat_tile <- function(value, label) {
      div(class = "sp-medal", div(class = "sp-medal__n", value), div(class = "sp-medal__lbl", label))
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
              ),
              div(class = "bm-ath-status__item",
                span(class = "bm-ath-status__label", "Mood"),
                span(class = "bm-ath-status__val", mood_face(ath$mood))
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
          },
          div(class = "sp-medals ath-stats",
            stat_tile(rank_text(season$ski_percentile), "Ski Percentile"),
            stat_tile(percent_text(season$prone), "Prone Shooting"),
            stat_tile(percent_text(season$stand), "Standing Shooting")
          )
        ),
        div(class = "bm-ath-season",
          div(class = "bm-ath-season__title", "This Season"),
          season_block("World Cup", wc_row),
          season_block("IBU Cup",   ibu_row),
          if (nrow(medals) > 0) {
            tagList(div(class = "bm-ath-season__title", "Medals"), medal_lines(medals, names = FALSE))
          }
        )
      ),

      # Race results
      results_section
    )
  })
}
