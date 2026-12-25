# Career hub: sidebar, week progression, saving, HQ dashboard and athlete profiles.
server_career <- function(input, output, session, career_state, race) {

  # ---------------------------------------------------------------
  # Sidebar navigation state
  # ---------------------------------------------------------------
  career_nav_tab     <- reactiveVal("HQ")
  selected_biathlete <- reactiveVal(NULL)
  previous_tab       <- reactiveVal(NULL)  # where the Back button on a profile leads

  # Open a profile, or the teams of the countries (NULL)
  show_biathlete <- function(name) {
    selected_biathlete(name)
    updateSelectizeInput(session, "biathlete_search", selected = name %||% "")
  }

  # Used by the sidebar buttons and by other modules (e.g. after a race)
  go_career_tab <- function(tab) career_nav_tab(tab)
  session$userData$go_career_tab <- go_career_tab
  observeEvent(input$career_nav, {
    previous_tab(NULL)
    show_biathlete(NULL)
    go_career_tab(input$career_nav)
  })

  # Highlight the current tab, once the sidebar has been drawn
  observe({
    req(session$userData$get_mode() == "career")
    tab <- career_nav_tab()
    session$onFlushed(function() session$sendCustomMessage("set_career_nav_active", tab))
  })

  output$scouting_dot <- renderUI(if (scouting_waits(req(career_state()))) span(class = "nav-dot", role = "img", `aria-label` = "Scouts are waiting"))
  outputOptions(output, "scouting_dot", suspendWhenHidden = FALSE)

  # Navigate to Biathlete profile from any other tab/module
  session$userData$go_biathlete <- function(name) {
    show_biathlete(name)
    previous_tab(isolate(career_nav_tab()))
    go_career_tab("Biathletes")
  }

  output$biathlete_back_ui <- renderUI({
    req(selected_biathlete())
    actionButton("biathlete_back", paste("\u2190", previous_tab() %||% "Teams"), class = "bm-btn bm-btn--sm")
  })
  observeEvent(input$biathlete_back, {
    tab <- previous_tab()
    if (is.null(tab)) return(show_biathlete(NULL))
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

  # The teams of the other countries
  country <- reactiveVal(NULL)
  observeEvent(career_state()$roster$nation, country(norm_code(career_state()$roster$nation)))
  output$country_list <- renderUI({
    nations <- filter(nation_pool(req(career_state())), wc_spots > 0 | spots > 0)$nat
    nation_buttons(intersect(unique(athlete_pool(career_state())$nation), nations), "country_pick", isolate(country()))
  })
  observeEvent(input$country_pick, country(input$country_pick))
  output$country_teams <- renderUI(country_teams_ui(career_state(), country_teams(req(career_state()), req(country())), country()))
  observeEvent(input$country_athlete, {
    req(input$country_athlete %in% athlete_pool(career_state())$fullName)
    show_biathlete(input$country_athlete)
  })
  # The flag on a profile leads to the team
  observeEvent(input$country_open, {
    country(input$country_open)
    previous_tab(NULL)
    show_biathlete(NULL)
    session$sendCustomMessage("country_selected", input$country_open)
  })

  preseason <- reactiveVal(FALSE)
  observe(preseason(in_preseason(career_state())), priority = 10)

  # Main tab content switcher
  output$career_tab_content <- renderUI({
    switch(career_nav_tab(),
      "HQ"         = uiOutput("hq"),
      "My Team"    = {
        session$userData$redraw_my_team()
        career_myteam_ui()
      },
      "Training"   = career_training_ui(),
      "Scouting"   = career_scouting_ui(),
      "Calendar"   = career_calendar_ui(isolate(input$calendar_series)),
      "Standings"  = isolate(career_standings_ui(input$standings_series, input$standings_gender_wc, input$standings_gender_ibu, input$standings_gender_junior)),
      "Results"    = isolate(career_results_ui(session$userData$opened_series() %||% input$results_series)),
      "Biathletes" = career_biathletes_ui(),
      "Career"     = career_page_ui(),
      uiOutput("hq")
    )
  })

  output$career_content_title <- renderUI({
    titles <- list(
      "HQ"         = if (preseason()) "Preseason" else "Headquarters",
      "My Team"    = "My Team",
      "Training"   = "Training",
      "Scouting"   = "Scouting",
      "Calendar"   = "Season Calendar",
      "Standings"  = "Season Standings",
      "Results"    = "Race Results",
      "Biathletes" = "Biathletes",
      "Career"     = "Career"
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
    if (preseason()) return("Preseason")
    tagList(div(class = "career-sidebar__week-label", "Week"), st$time$week, " / ", st$time$max_week)
  })

  output$sidebar_play <- renderUI({
    side_button <- \(...) actionButton(..., width = "100%")
    if (preseason()) return(side_button("career_advance_week_btn", "Start Season \u2192", class = "bm-btn bm-btn--primary bm-btn--sm"))
    # HQ has a big button of its own for this
    tagList(if (career_nav_tab() != "HQ") side_button("career_advance_week_btn", "Advance \u2192", class = "bm-btn bm-btn--primary bm-btn--sm"),
            side_button("career_simulate_week_btn", "Simulate Week", class = "bm-btn bm-btn--sm"))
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
    withProgress(message = "", value = 0, {
      simulate_week(st, function(share, info) {
        setProgress(share, message = race_title(info$race_type, info$gender), detail = series_title(info$series, current_season(st)))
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
    if (in_preseason(st)) {
      if (!is.null(st$offseason$coach_offer)) {
        go_career_tab("HQ")
        return(showNotification("Your coach is waiting for an answer.", type = "warning", duration = 4))
      }
      st <- start_season(st)
    }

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

    # Weeks without a race of their own pass by themselves when a coach runs the training
    move_on(st, stop_at = \(st) !runs_job(st, "training") || !is.null(next_own_race(st)) || scouting_waits(st))
  })

  # With the coaches in charge: race and train until something needs the player
  observeEvent(input$hq_skip, {
    st <- run_races(req(career_state()))
    req(can_skip(st), !in_preseason(st))
    career_state(st)
    if (st$time$week >= season_weeks(st)) {
      request_save()
      return(session$userData$set_mode("career_season"))
    }
    move_on(st, stop_at = \(st) FALSE)
  })

  # To the next week, and on until the player is needed or `stop_at` says so
  move_on <- function(st, stop_at) {
    before <- st
    repeat {
      st <- next_week(st)
      if (needs_player(st) || st$time$week >= season_weeks(st) || stop_at(st)) break
      st <- run_races(st)
    }
    rested <- st$team_life$cheered
    news   <- st$team_life$news
    st$team_life$cheered <- st$team_life$news <- NULL

    st$ui <- st$ui %||% list()
    cal <- st$calendar$race_calendar
    r   <- cal$round[match(st$time$week, cal$week)]
    st$ui$calendar_wc_round  <- r
    st$ui$calendar_ibu_round <- r

    career_state(st)
    request_save()
    for (goal in keep(rested, \(g) !g$from %in% cheered())) showNotification(goal_line(goal, "goal--news"), duration = 10, type = "message")
    cheered(character())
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
    changes <- if (runs_job(st, "squads")) compact(map(squad_changes(before, st), \(x) if (length(x)) x))
    if (length(changes) > 0) {
      showNotification(tagList(tags$b(job_coach(st, "squads")$name), unname(imap(changes, \(who, what) {
        div(if (what == "up") "World Cup: " else "Resting: ", paste(who, collapse = ", "))
      }))), type = "message", duration = 8)
    }
  }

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
  cheered    <- reactiveVal(character())  # unhappy athletes who reached their goal this week
  observeEvent(list(career_state()$meta$save_name, career_state()$progress$season, NROW(career_state()$history$races)), {
    st     <- career_state()
    done   <- keep(goals_status(st), \(g) g$done && g$kind == "finishes")
    career <- paste(st$meta$save_name, st$progress$season)
    before <- goals_done()
    met    <- keep(given_objectives(st), \(g) g$level == "challenge")
    records <- length(st$records)
    goals_done(list(career = career, records = records, labels = map_chr(done, "label"), met = map_chr(met, \(g) paste(g$from, g$label))))
    happy  <- keep(comeback_status(st), "done")
    known  <- cheered()
    cheered(map_chr(happy, "from"))
    if (!identical(before$career, career)) return()
    for (r in tail(st$records, records - before$records)) showNotification(record_news(r), duration = 10, type = "message")
    for (goal in discard(done, \(g) g$label %in% before$labels)) {
      showNotification(goal_line(goal, "goal--news"), duration = 10, type = "message")
    }
    for (goal in discard(met, \(g) paste(g$from, g$label) %in% before$met)) {
      showNotification(objective_line(c(goal, list(now = "", done = TRUE)), who = TRUE), duration = 10, type = "message")
    }
    for (goal in discard(happy, \(g) g$from %in% known)) showNotification(goal_line(goal, "goal--news"), duration = 10, type = "message")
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

  output$trophy_room   <- renderUI(trophy_room_ui(req(career_state())))
  output$book_scope_ui <- renderUI(radioButtons("book_scope", NULL, setNames(c("all", "own"), c("World", norm_code(career_state()$roster$nation))), inline = TRUE))
  output$record_book   <- renderUI({
    st <- req(career_state())
    record_book_ui(st, req(input$book_gender), if (identical(input$book_scope, "own")) norm_code(st$roster$nation))
  })
  output$hall_of_fame  <- renderUI(hall_of_fame_ui(req(career_state())))
  output$squads_job <- renderUI(job_switch(req(career_state()), "squads", label = TRUE))
  observeEvent(input$coach_job, {
    st   <- req(career_state())
    duty <- input$coach_job$duty
    req(duty %in% names(COACH_DUTIES), is.null(st$offseason$team))
    career_state(set_job(st, duty, isTRUE(input$coach_job$on)))
    request_save()
  })
  observeEvent(input$hq_job, go_career_tab("Career"))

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
    name <- selected_biathlete()
    if (is.null(name)) return(div(class = "no-profile"))

    st  <- career_state()
    ath <- filter(athlete_pool(st), fullName == name)
    if (nrow(ath) == 0) return(div(class = "bm-biathletes__empty",
      div(class = "bm-biathletes__empty-text", "Athlete not found in database.")))

    dev <- get_dev(st, name)

    gender_str   <- toupper(as.character(ath$gender %||% "M"))
    gender_key   <- if (gender_str == "M") "m" else "w"
    nation_code  <- toupper(trimws(as.character(ath$nation %||% "")))

    # Energy and training are only known for athletes on the player's own team
    my_nation  <- toupper(trimws(st$roster$nation %||% ""))
    is_my_team <- nzchar(my_nation) && nzchar(nation_code) && (nation_code == my_nation)

    # Current-week assignment label
    # Player's team: their squad; others: static level field
    level_label <- if (is_my_team) {
      key <- detect(names(SQUADS), \(k) name %in% st$roster$assignments[[gender_str]][[k]])
      if (is.null(key)) "\u2014" else SQUADS[[key]]
    } else {
      mine <- filter(country_teams(st, nation_code), fullName == name)$squad
      if (length(mine)) SQUADS[[mine[1]]] else ""
    }

    training_label <- TRAINING_PLANS[[get_plan(st, name)]]$label
    energy         <- round(dev$energy)
    energy_cls     <- if (energy >= TIRED_BELOW) "good" else if (energy >= TIRED_BELOW / 2) "warn" else "bad"

    ath <- current_athletes(ath, st)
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

    stat_tile <- function(value, label) {
      div(class = "sp-medal", div(class = "sp-medal__n", value), div(class = "sp-medal__lbl", label))
    }

    # Their place in a cup; NULL without a start
    season_line <- function(series, srow) {
      if (NROW(srow) == 0) return(NULL)
      count <- function(n, what) paste(n, if (n == 1) what else paste0(what, "s"))
      div(class = "ath-cup", span(class = "ath-cup__name", series),
          span(class = "ath-cup__note", paste(count(srow$starts[1], "start"), count(srow$wins[1], "win"), sep = " \u00b7 ")),
          span(class = "ath-cup__note", paste(srow$points[1], "pts")), tags$b(ordinal(srow$rank[1])))
    }
    cups <- compact(list(season_line("World Cup", wc_row), season_line("IBU Cup", ibu_row)))

    # Race results section
    results_section <- if (nrow(race_hist) > 0) {
      result_rows <- lapply(seq_len(nrow(race_hist)), function(i) {
        r       <- race_hist[i, ]
        pos_cls <- if (!is.na(r$rank) && r$rank == 1L)  "bm-ath-result__pos--gold"
                   else if (!is.na(r$rank) && r$rank == 2L)  "bm-ath-result__pos--silver"
                   else if (!is.na(r$rank) && r$rank == 3L)  "bm-ath-result__pos--bronze"
                   else ""
        div(class = "bm-ath-result__row",
          div(class = "bm-ath-result__week",   r$week),
          div(class = "bm-ath-result__series", r$series),
          div(class = "bm-ath-result__type",   race_label(r$race_type)),
          div(class = paste0("bm-ath-result__pos ", pos_cls), rank_text(r$rank)),
          div(class = "bm-ath-result__miss",   r$total_misses),
          div(class = "bm-ath-result__gap",    r$gap)
        )
      })
      div(class = "bm-ath-results",
        div(class = "bm-ath-results__header",
          div(class = "bm-ath-results__title", "Races This Season")
        ),
        div(class = "bm-ath-result__table",
          div(class = "bm-ath-result__head",
            div(class = "bm-ath-result__week",   "Week"),
            div(class = "bm-ath-result__series", "Series"),
            div(class = "bm-ath-result__type",   "Race"),
            div(class = "bm-ath-result__pos",    "Place"),
            div(class = "bm-ath-result__miss",   "Misses"),
            div(class = "bm-ath-result__gap",    "Gap")
          ),
          result_rows
        )
      )
    } else {
      div(class = "bm-ath-results",
        div(class = "bm-ath-results__header",
          div(class = "bm-ath-results__title", "Races This Season")
        ),
        div(class = "bm-ath-results__none",
          "No races yet")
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
        tags$button(type = "button", class = "bm-ath-header__flag", `aria-label` = paste("Teams of", nation_code), `data-nation` = nation_code,
                    onclick = "Shiny.setInputValue('country_open', this.dataset.nation, {priority: 'event'})",
          HTML(flag_img(nation_code, height = 52))
        ),
        div(class = "bm-ath-header__info",
          div(class = "bm-ath-header__name", name),
          div(class = "bm-ath-header__sub",
            span(class = "bm-ath-header__nat", nation_code),
            if (name %in% names(st$roots)) HTML(flag_img(st$roots[[name]], height = 14)),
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
          if (is_my_team) div(class = "bm-ath-header__potential", span("Potential"), potential_badge(st, ath)),
          div(class = "bm-ath-header__ovr", overall_badge(st, name, ath$overall_rating))
        )
      ),

      if (is_my_team && ath$mood < UNHAPPY) unhappy_ui(st, name),
      if (is_my_team) objectives_ui(st, name),

      # Attributes + Season (two columns)
      div(class = "bm-ath-body",
        div(class = "bm-ath-attrs",
          div(class = "bm-ath-attrs__title", "Ratings"),
          skill_ratings(ath, arrows = TRUE, known = !is_unseen(st, name)),
          div(class = "sp-medals ath-stats",
            stat_tile(rank_text(season$ski_percentile), "Ski Percentile"),
            stat_tile(percent_text(season$prone), "Prone Shooting"),
            stat_tile(percent_text(season$stand), "Standing Shooting")
          )
        ),
        div(class = "bm-ath-season",
          div(class = "bm-ath-season__title", "This Season"),
          if (length(cups)) cups else div(class = "bm-ath-season__none", "No races yet"),
          if (nrow(medals) > 0) {
            tagList(div(class = "bm-ath-season__title", "Medals"), medal_lines(medals, names = FALSE))
          }
        )
      ),

      history_ui(st, name),

      # Race results
      results_section
    )
  })
}
