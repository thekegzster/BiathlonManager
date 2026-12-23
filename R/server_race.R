# Live race screen: playback, leaderboard, range feed, commentary and results.

TICK_MS <- 500

# Standings at checkpoint `k` at race time `t`. `events` needs an `id` (athlete,
# or nation in relays) and `race_time` (the time that decides the ranking).
leaderboard_at <- function(events, k, t) {
  done <- events[events$t_end <= t, ]
  at_k <- arrange(done[done$checkpoint_index == k, ], race_time)
  if (nrow(at_k) == 0) return(NULL)

  shots  <- done[done$checkpoint_type == "SHOOT" & done$checkpoint_index <= k, ]
  totals <- tapply(shots$misses, factor(shots$id, at_k$id), sum, default = 0L)

  # Places gained or lost since the previous checkpoint
  prev  <- done[done$checkpoint_index == k - 1, ]
  moved <- rank(prev$race_time[match(at_k$id, prev$id)], ties.method = "first") - seq_len(nrow(at_k))
  arrow <- if (k == 1) "" else case_when(
    moved > 0 ~ paste0("<span style='color:#1a8f2a;'>\u25B2 ", moved, "</span>"),
    moved < 0 ~ paste0("<span style='color:#c62828;'>\u25BC ", -moved, "</span>"),
    TRUE      ~ "<span style='color:#777;'>\u2192 0</span>"
  )

  at_k |>
    mutate(
      rank_now = row_number(),
      rank = paste0(
        "<span style='display:inline-flex; align-items:center; gap:4px; min-width:70px; white-space:nowrap;'>",
        "<span>", rank_now, "</span>", arrow, "</span>"
      ),
      split        = formatHMS(segment_seconds),
      cumulative   = formatHMS(race_time),
      gap          = format_gap(rank_now, race_time - race_time[1]),
      misses_cp    = coalesce(misses, 0L),
      misses_total = as.integer(totals)
    )
}

# What the five targets look like at time `t`: "pending" (not shot yet), TRUE
# (hit), "spare" (missed, may still be cleared with a spare) or FALSE (penalty).
target_states <- function(times, hits, t_start, t_end_shooting, t) {
  fired  <- sum(t >= t_start + cumsum(times))
  first5 <- hits[1:5]
  missed <- which(!first5 & seq_len(5) <= fired)
  spares_hit <- if (fired > 5) sum(hits[6:fired]) else 0L

  states <- as.list(first5)
  states[seq_len(5) > fired] <- "pending"
  states[missed] <- if (t < t_end_shooting) "spare" else FALSE
  states[head(missed, spares_hit)] <- TRUE
  states
}

server_race <- function(input, output, session, race, race_ctx) {

  race_view    <- reactiveVal("race")   # "race" | "results"
  speed_factor <- reactiveVal(15)
  auto_pause   <- reactiveVal(FALSE)
  viewer_name  <- reactiveVal("")       # athlete shown next to the startlist

  output$race_view <- reactive(race_view())
  outputOptions(output, "race_view", suspendWhenHidden = FALSE)

  in_career  <- function() identical(session$userData$get_mode(), "career_race")
  is_team    <- reactive(is_team_race(race_ctx()$race_type))
  is_pursuit <- reactive(race_ctx()$race_type == "PU" && !is.null(race$sprint_seed()))

  # Events of the loaded race, plus what the leaderboard needs. Runs once per race.
  events <- reactive({
    req(race$events()) |>
      mutate(
        id        = if (isolate(is_team())) nation else fullName,
        race_time = if (isolate(is_team() || is_pursuit())) t_end else t_end - start_offset
      )
  })
  end_time <- reactive(max(events()$t_end))
  shoots   <- reactive({
    events() |>
      filter(checkpoint_type == "SHOOT") |>
      group_by(fullName) |>
      mutate(
        stage     = row_number(),
        shoot_end = t_start + vapply(shot_times, sum, numeric(1)) + RANGE_EXIT_SEC
      ) |>
      ungroup()
  })
  status <- reactive(deriveState(events(), race$sim_time()))

  # A new race always opens on the live view
  observeEvent(race$events(), {
    race_view("race")
    viewer_name("")
    commentary_time <<- -1
    commentary(NULL)
  }, ignoreNULL = FALSE)

  # ---------------------------------------------------------------
  # Playback
  # ---------------------------------------------------------------
  observe({
    req(race$running())
    invalidateLater(TICK_MS, session)
    isolate({
      now  <- race$sim_time()
      then <- min(end_time(), now + TICK_MS / 1000 * speed_factor())

      # Stop when one of the player's athletes reaches the range
      if (auto_pause()) {
        arrivals <- shoots()$t_start[shoots()$nation == race_ctx()$nation]
        arrivals <- arrivals[arrivals > now & arrivals <= then]
        if (length(arrivals)) {
          then <- min(arrivals)
          race$running(FALSE)
        }
      }
      race$sim_time(then)
    })
  })

  observeEvent(input$start_pause, {
    req(race$events(), race$sim_time() < end_time())
    race$running(!race$running())
  })
  observeEvent(race$running(), {
    updateActionButton(session, "start_pause", label = if (race$running()) "Pause" else "Start")
  })

  observeEvent(input$reset, {
    race$running(FALSE)
    race$sim_time(0)
    commentary_time <<- -1
    commentary(NULL)
  })

  for (s in c(1, 5, 15)) local({
    s <- s
    observeEvent(input[[paste0("speed_", s, "x")]], {
      speed_factor(s)
      session$sendCustomMessage("set_speed_active", paste0(s, "x"))
    })
  })

  observeEvent(input$auto_pause_toggle, {
    auto_pause(!auto_pause())
    session$sendCustomMessage("set_auto_pause_active", auto_pause())
  })

  jump_to <- function(t) {
    race$running(FALSE)
    race$sim_time(t)
  }
  observeEvent(input$next_checkpoint, {
    upcoming <- events()$t_end[events()$t_end > race$sim_time() + 0.1]
    if (length(upcoming)) jump_to(min(upcoming))
  })
  observeEvent(input$skip_to_finish, jump_to(end_time()))

  output$clock_ui <- renderUI({
    tags$div(
      class = paste("race-clock", if (race$running()) "is-running" else "is-paused"),
      tags$div(class = "race-clock__label", "RACE TIME"),
      tags$div(class = "race-clock__time", formatHMS(race$sim_time()))
    )
  })

  # Flips once per race, when the last athlete crosses the line
  finished <- reactiveVal(FALSE)
  observe(finished(!is.null(race$events()) && race$sim_time() >= end_time()))
  observeEvent(finished(), {
    if (!finished()) return()
    race$running(FALSE)
    race_view("results")
  })

  # ---------------------------------------------------------------
  # Startlist and leaderboard tables. Rendered once; afterwards only their data
  # is replaced, and only when it changed.
  # ---------------------------------------------------------------
  live_table <- function(id, columns, data, scroll_y) {
    n     <- length(columns)
    proxy <- DT::dataTableProxy(id)
    shown <- reactiveVal(NULL)

    output[[id]] <- DT::renderDT({
      DT::datatable(
        as_tibble(setNames(rep(list(character()), n + 2), c(names(columns), "highlight", "name"))),
        rownames = FALSE, escape = FALSE, selection = "single",
        colnames = c(unname(columns), "highlight", "name"),
        options  = highlight_options(n, hidden = c(n, n + 1), scrollY = scroll_y, scrollCollapse = TRUE),
        callback = DT::JS(sprintf(
          "table.on('dblclick', 'tbody tr', function() {
             var d = table.row(this).data();
             if (d && d[%d]) Shiny.setInputValue('open_biathlete', d[%d], {priority: 'event'});
           });", n + 1, n + 1))
      )
    })
    # Stay live while another tab is in front
    outputOptions(output, id, suspendWhenHidden = FALSE)

    observe({
      d <- select(data(), all_of(names(columns)), highlight, name)
      if (identical(d, isolate(shown()))) return()
      shown(d)
      DT::replaceData(proxy, d, resetPaging = FALSE, rownames = FALSE)
    })

    observeEvent(input[[paste0(id, "_rows_selected")]], {
      name <- shown()$name[input[[paste0(id, "_rows_selected")]]]
      if (length(name) && nzchar(name)) {
        viewer_name(name)
        session$sendCustomMessage("showAthleteTab", list())
      }
    })
  }

  startlist_data <- reactive({
    st     <- status()
    nation <- race_ctx()$nation
    rows   <- st |>
      transmute(nation_code = nation, nation = flag_img(nation, height = 14),
                athlete = fullName, status, name = fullName)

    if (is_team()) {
      # A header row per nation followed by its legs
      legs <- mutate(rows, nation = "", leg = ave(seq_along(name), nation_code, FUN = seq_along))
      legs$athlete <- paste0(
        "<span style='padding-left:18px; display:inline-block;'>",
        "<span class='pill pill-bib'>L", legs$leg, "</span> ", legs$name, "</span>"
      )
      headers <- distinct(legs, nation_code) |>
        mutate(nation = flag_img(nation_code, height = 14), status = "", name = "", leg = 0,
               athlete = paste0("<span style='font-weight:800;'>", nation_code, "</span>"))
      rows <- arrange(bind_rows(headers, legs), nation_code, leg)
    }
    mutate(rows, highlight = nation_code == !!nation)
  })
  live_table("startlist", c(nation = "", athlete = "Name", status = "Status"),
             startlist_data, "calc(100vh - 290px)")

  leaderboard_data <- reactive({
    lb <- leaderboard_at(events(), as.integer(req(input$checkpoint_view)), race$sim_time())
    if (is.null(lb)) {
      dash <- "\u2014"
      return(tibble(rank = dash, fullName = if (is_team()) "No teams yet" else "No athletes yet",
                    flag = dash, split = dash, cumulative = dash, gap = dash,
                    misses_cp = dash, misses_total = dash, highlight = FALSE, name = ""))
    }
    mutate(lb, name = fullName, flag = flag_img(nation, height = 14),
           highlight = nation == race_ctx()$nation)
  })
  live_table(
    "leaderboard",
    c(rank = "Rank", fullName = "Name", flag = "Country", split = "Split",
      cumulative = "Cumulative Time", gap = "Gap", misses_cp = "Misses", misses_total = "Total Misses"),
    leaderboard_data, "calc(100vh - 155px)"
  )

  observeEvent(race$events(), {
    cps <- distinct(events(), checkpoint_index, checkpoint_label)
    updateSelectInput(session, "checkpoint_view",
                      choices = setNames(cps$checkpoint_index, cps$checkpoint_label), selected = 1)
  })

  # ---------------------------------------------------------------
  # Athlete viewer and Biathlete tab
  # ---------------------------------------------------------------
  output$biathlete_viewer <- renderUI({
    a <- filter(combined_df, fullName == viewer_name())
    div(
      class = "bm-bio bm-bio--compact",
      if (nrow(a) == 0) {
        div(class = "bio-wrap",
            div(class = "bio-empty", "Click a biathlete in the Startlist or Leaderboard to view ratings."))
      } else {
        div(
          class = "bio-wrap",
          div(
            class = "bio-header",
            tags$img(src = paste0("CountryFlags/", a$nation, ".png"), height = 24, class = "bio-flag"),
            div(div(class = "bio-name", a$fullName),
                div(class = "bio-sub", paste(a$nation, "\u2022", a$gender)))
          ),
          div(class = "bio-hr"),
          rating_medals(a)
        )
      }
    )
  })

  observeEvent(input$open_biathlete, {
    race$biathlete(input$open_biathlete)
    updateTabsetPanel(session, if (in_career()) "career_race_tabs" else "new_game_tabs", selected = "Biathlete")
  })

  # ---------------------------------------------------------------
  # Range feed
  # ---------------------------------------------------------------
  output$range_feed <- renderUI({
    t      <- race$sim_time()
    nation <- race_ctx()$nation
    # Athletes stay listed for a few seconds after leaving the range
    active <- shoots() |>
      filter(t_start <= t, t <= shoot_end + 8) |>
      arrange(nation != !!nation, t_start)

    if (nrow(active) == 0) {
      return(tags$div(class = "range-feed-empty", "No athletes on the range"))
    }
    lapply(seq_len(nrow(active)), function(i) {
      a <- active[i, ]
      make_range_row(
        a$fullName, a$nation,
        target_states(a$shot_times[[1]], a$shot_hits[[1]], a$t_start, a$shoot_end, t),
        shoot_stage = a$stage,
        highlight   = a$nation == nation,
        shoot_type  = if (grepl("prone", a$checkpoint_label)) "prone" else "stand"
      )
    })
  })

  # ---------------------------------------------------------------
  # Live commentary: top 5 at each checkpoint, top 10 at the finish.
  # Lines disappear after 20 seconds.
  # ---------------------------------------------------------------
  commentary      <- reactiveVal(NULL)
  commentary_time <- -1   # race time already covered

  observe({
    t    <- race$sim_time()
    ev   <- events()
    from <- commentary_time
    commentary_time <<- t
    if (isolate(is_team())) return()

    # Places can only get worse as others arrive, so only new arrivals can earn a line
    arrived <- ev |>
      filter(t_end <= t, checkpoint_index %in% unique(ev$checkpoint_index[ev$t_end > from & ev$t_end <= t])) |>
      group_by(checkpoint_index) |>
      mutate(place = rank(race_time, ties.method = "first")) |>
      ungroup() |>
      filter(t_end > from, place <= if_else(is_finish, 10, 5)) |>
      arrange(desc(t_end))
    if (nrow(arrived) == 0) return()

    nation <- isolate(race_ctx()$nation)
    lines <- arrived |>
      transmute(
        html = sprintf(
          '<span class="race-commentary__event %s %s %s">%s \u2014 %s \u2014 %s</span>',
          case_when(place == 1 ~ "race-commentary__event--leader",
                    place == 2 ~ "race-commentary__event--silver",
                    place == 3 ~ "race-commentary__event--bronze", TRUE ~ ""),
          if_else(is_finish, "race-commentary__event--finish", ""),
          if_else(nation == !!nation, "race-commentary__event--user", ""),
          case_when(is_finish ~ paste0("P", place, " FINISH"), place == 1 ~ "P1 LEADS", TRUE ~ paste0("P", place)),
          fullName,
          if_else(is_finish, formatHMS(race_time), checkpoint_label)
        ),
        expires = as.numeric(Sys.time()) + 20
      )
    commentary(head(bind_rows(lines, isolate(commentary())), 40))
  })

  output$race_commentary <- renderUI({
    lines <- commentary()
    if (!is.null(lines)) {
      now   <- as.numeric(Sys.time())
      lines <- lines[lines$expires > now, ]
      if (nrow(lines)) invalidateLater((min(lines$expires) - now) * 1000 + 50, session)
    }
    tags$div(
      class = "race-commentary",
      tags$div(class = "race-commentary__label", "LIVE"),
      tags$div(
        class = "race-commentary__feed",
        if (is.null(lines) || nrow(lines) == 0) {
          tags$span(style = "color:var(--text-dim); font-size:11px;", "Waiting for notable moments...")
        } else {
          tags$div(class = "race-commentary__events",
                   HTML(paste(lines$html, collapse = '<span class="race-commentary__sep">|</span>')))
        }
      )
    )
  })

  # ---------------------------------------------------------------
  # Your athletes (pinned above the startlist)
  # ---------------------------------------------------------------
  output$your_team_col_title <- renderUI({
    nation <- race_ctx()$nation
    if (!nzchar(nation)) return(tags$span("Your Athletes"))
    HTML(paste0(flag_img(nation, height = 13), "&nbsp;<strong>", nation, "</strong> Athletes"))
  })

  output$your_athletes_panel <- renderUI({
    nation <- race_ctx()$nation
    team   <- filter(status(), nation == !!nation)
    if (nrow(team) == 0) return(NULL)

    t  <- race$sim_time()
    ev <- events()
    # Same checkpoint as the leaderboard, so the places agree
    here <- ev[ev$checkpoint_index == as.integer(input$checkpoint_view %||% 1) & ev$t_end <= t, ]
    here <- here[order(here$race_time), ]
    at_range <- shoots()$fullName[shoots()$t_start <= t & shoots()$t_end > t]

    tags$div(class = "your-athletes-panel", pmap(team, function(fullName, checkpoint_label, status, ...) {
      shooting <- fullName %in% at_range
      place    <- match(fullName, here$fullName)
      tags$div(
        class = paste0("your-athlete-row", if (shooting) " at-range", if (status == "Finished") " finished"),
        tags$div(class = "your-athlete-name", fullName),
        tags$div(class = "your-athlete-status",
                 if (shooting) "At Range" else if (status == "On course") checkpoint_label else status),
        tags$div(class = "your-athlete-pos", if (is.na(place)) "\u2014" else paste0("#", place))
      )
    }))
  })

  # ---------------------------------------------------------------
  # Results
  # ---------------------------------------------------------------
  output$show_results_btn <- renderUI({
    if (finished()) {
      actionButton("show_results", "Show Results", class = "bm-btn bm-btn--primary")
    } else {
      # Greyed out until everyone has finished
      tags$button(class = "bm-btn", type = "button", disabled = "disabled",
                  style = "opacity:0.32; cursor:not-allowed;", "Show Results")
    }
  })
  observeEvent(input$show_results, race_view("results"))
  observeEvent(input$back_to_race, race_view("race"))

  final_results <- reactive(compute_results(events(), race_ctx()$race_type, is_pursuit()))

  output$results_table <- DT::renderDT(results_datatable(final_results(), race_ctx()$nation))
  output$results_race_title <- renderUI({
    ctx <- race_ctx()
    results_title(ctx$race_type, ctx$gender, ctx$venue_id)
  })
  output$results_team_panel <- renderUI({
    ctx <- race_ctx()
    results_team_panel(final_results(), events(), ctx$race_type, ctx$nation)
  })

  # Sprint & Pursuit: the sprint is done and the pursuit hasn't been run yet
  pursuit_is_next <- reactive({
    !in_career() && identical(input$race_type, "SPPU") && is.null(race$sprint_seed())
  })

  output$finish_race_btn <- renderUI({
    if (pursuit_is_next()) {
      actionButton("next_race", "Start Pursuit \u2192", class = "bm-btn bm-btn--primary")
    } else {
      actionButton("finish_race", if (in_career()) "Finish & Save" else "Done", class = "bm-btn bm-btn--primary")
    }
  })

  observeEvent(input$next_race, {
    req(finished(), pursuit_is_next())
    seed   <- sprint_top60(final_results())
    roster <- seed |>
      inner_join(select(combined_df, fullName, nation, gender), by = "fullName") |>
      select(fullName, nation, gender, order = rank)

    race$sprint_seed(seed)
    race$roster(roster)
    load_race(race, run_race(apply_venue_to_field(combined_df, input$venue_id), "PU", roster, seed))
  })

  observeEvent(input$finish_race, {
    if (!in_career()) {
      race_view("race")
      return()
    }
    req(finished())
    session$userData$record_race_results(final_results(), race$career_info())
    showNotification("Results saved.", type = "message", duration = 2)
    session$userData$set_mode("career")
    session$userData$go_career_tab("HQ")
    reset_race(race)
  })
}
