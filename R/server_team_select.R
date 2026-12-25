# Career: pick athletes for the next race, then race it live or simulate it.

server_team_select <- function(input, output, session, career_state, race) {

  # The race being prepared: list(info, pools, seed), where `pools` holds one
  # athlete table per gender: list(athletes, cap, default).
  pending <- reactiveVal(NULL)

  # The start groups the player chose, by athlete, the latest choice first
  group_wish <- reactiveVal(integer())
  coach_reads  <- reactiveVal(TRUE)  # whether the coach reads this forecast well
  start_groups <- reactive({
    st   <- career_state()
    wish <- group_wish()
    if (runs_job(st, "groups")) {
      rated <- mutate(picks(), overall_rating = pending()$pools[[1]]$athletes$overall_rating[match(fullName, pending()$pools[[1]]$athletes$fullName)])
      wish  <- c(wish, coach_groups(st, pending()$info, rated, coach_reads()))
      wish  <- wish[!duplicated(names(wish))]
    }
    settle_groups(picks()$fullName, wish)
  })
  observeEvent(runs_job(career_state(), "groups"), group_wish(integer()))
  observeEvent(input$start_group, {
    req(input$start_group$name %in% picks()$fullName, input$start_group$group %in% 1:3)
    now <- c(setNames(as.integer(input$start_group$group), input$start_group$name), start_groups())
    group_wish(now[!duplicated(names(now))])
  })
  output$forecast <- renderUI({
    weather <- race_weather(career_state(), req(pending())$info)
    req(weather)
    tagList(job_switch(career_state(), "groups", label = TRUE), forecast_ui(weather, start_groups()))
  })

  # Outcome of an instant simulation: list(info, results, events)
  sim_result <- reactiveVal(NULL)

  output$sim_results_shown <- reactive(!is.null(sim_result()))
  outputOptions(output, "sim_results_shown", suspendWhenHidden = FALSE)

  # ---- Open the team select screen (from HQ, Calendar or Advance) ----
  session$userData$launch_career_race <- function(info) {
    st   <- career_state()
    race <- career_race_pools(st, info)
    if (is.null(race)) {
      showNotification("Run the sprint first.", type = "error", duration = 4)
      return()
    }

    st <- ensure_weather(st, info)
    st$calendar$current_race <- info
    group_wish(integer())
    if (runs_job(st, "groups")) coach_reads(reads_sky(st))
    # The coach also names the relay teams, in running order
    if (runs_job(st, "squads") && is_team_race(info$race_type) && all(map_int(race$pools, "cap") > 0)) {
      team <- auto_picks(st, info, race$pools)
      race$pools <- imap(race$pools, \(pool, g) list_modify(pool, default = team$fullName[team$gender == g]))
    }
    career_state(st)
    sim_result(NULL)
    pending(c(list(info = info), race))
    session$userData$set_mode("career_team_select")
  }

  # ---- Athlete tables: "all" for one gender, or "W" and "M" for mixed relays ----
  slot_pool <- function(slot) {
    p <- pending()
    req(p, (slot == "all") == (length(p$pools) == 1))
    if (slot == "all") p$pools[[1]] else p$pools[[slot]]
  }
  table_id <- function(slot) paste0("career_team_table_", slot)

  picked_from <- function(slot) {
    pool <- slot_pool(slot)
    rows <- head(input[[paste0(table_id(slot), "_rows_selected")]], pool$cap)
    rows <- rows[rows <= nrow(pool$athletes)]
    select(pool$athletes[rows, ], fullName, nation, gender)
  }

  picks <- reactive({
    p <- pending()
    req(p)
    if (length(p$pools) == 1) picked_from("all") else bind_rows(picked_from("W"), picked_from("M"))
  })

  athlete_pick_html <- function(a) {
    st   <- isolate(career_state())
    html <- function(tags) map_chr(tags, \(x) if (is.null(x)) "" else as.character(x))
    energy <- sprintf("<span class='skill-chip'>Energy <b style='color:%s;'>%d</b></span>",
                      map_chr(a$energy, energy_color), round(a$energy))
    paste0(
      "<div class='bm-athpick bm-athpick--row'>",
      "<div class='bm-athpick__left'>",
      "<div class='bm-athpick__name'>", htmltools::htmlEscape(a$fullName), html(map(a$form, form_arrow)),
      html(map(a$setback, setback_chip)), "</div>",
      "</div>",
      "<div class='bm-athpick__right'>",
      energy,
      if_else(is_unseen(st, a$fullName), "", html(pmap(select(a, Ski = ski_rating, Shoot = shoot_accuracy_rating, Speed = shoot_speed_rating), skill_chips))),
      html(map2(a$fullName, a$overall_rating, overall_badge, st = st)),
      "</div></div>"
    )
  }

  for (slot in c("all", "W", "M")) local({
    slot <- slot
    id   <- table_id(slot)

    output[[id]] <- DT::renderDT({
      pool <- slot_pool(slot)
      DT::datatable(
        tibble(Athlete = athlete_pick_html(pool$athletes)),
        rownames = FALSE, escape = FALSE, width = "100%",
        selection = list(mode = "multiple", target = "row",
                         selected = match(pool$default, pool$athletes$fullName)),
        options = list(
          dom = "t", paging = FALSE, ordering = FALSE, autoWidth = FALSE,
          language = list(emptyTable = "No eligible athletes"),
          columnDefs = list(list(targets = 0, className = "dt-left bm-teamselect-col"))
        )
      )
    }, server = FALSE)

    observeEvent(input[[paste0(id, "_rows_selected")]], {
      cap  <- slot_pool(slot)$cap
      rows <- input[[paste0(id, "_rows_selected")]]
      if (length(rows) > cap) {
        DT::selectRows(DT::dataTableProxy(id), head(rows, cap))
        showNotification(paste0("Max selections is ", cap, "."), type = "warning", duration = 3)
      }
    })
  })

  output$career_team_count <- renderText({
    caps <- vapply(pending()$pools, function(p) as.integer(p$cap), integer(1))
    if (length(caps) == 1) return(paste0(nrow(picks()), " / ", caps, " selected"))
    n <- table(factor(picks()$gender, names(caps)))
    paste0(n[["W"]], "W + ", n[["M"]], "M selected (need ", caps[["W"]], "W + ", caps[["M"]], "M)")
  })

  output$career_team_select_ui <- renderUI({
    p <- pending()
    req(p)
    info  <- p$info
    venue <- venue_info(info$venue_id)
    cap   <- p$pools[[1]]$cap

    tag  <- function(text) paste0("<span style='color:var(--tier-gold);font-weight:700;'>", text, "</span>")
    hint <- switch(info$race_type,
      PU  = paste0(tag("Pursuit"), "  \u2022  Only your sprint top-60 qualifiers shown  \u2022  ", cap, " qualified"),
      MX  = paste0(tag("Mixed Relay"), "  \u2022  Pick 2 women + 2 men, in running order"),
      SMX = paste0(tag("Single Mixed"), "  \u2022  Pick 1 woman + 1 man"),
      RL  = paste0(tag("Relay"), "  \u2022  Pick 4 athletes, in running order"),
      if (is_mass_start(info$race_type)) {
        size <- field_cap_for(info$race_type)
        paste0(tag("Mass Start"), "  \u2022  Top ", size * 2 / 3, " overall + best ", size / 3, " this week  \u2022  ", cap, " qualified")
      } else {
        ""
      }
    )
    if (cap == 0 && !is_mass_start(info$race_type)) hint <- "You have no athletes for this race. It will run without your nation."

    column <- function(label, slot) {
      div(class = "bm-teamselect__split-col",
          div(class = "bm-teamselect__split-label", label),
          DT::DTOutput(table_id(slot)))
    }

    div(
      class = "bm-teamselect",
      div(class = "bm-teamselect__raceinfo",
        div(class = "bm-teamselect__raceinfo-flag", HTML(flag_img(venue$country, height = 28))),
        div(class = "bm-teamselect__raceinfo-text",
          div(class = "bm-teamselect__raceinfo-venue", venue$name),
          div(class = "bm-teamselect__raceinfo-meta",
            paste0(event_title(info, current_season(career_state())), "  \u2022  ",
                   race_title(info$race_type, info$gender)))
        )
      ),
      if (has_start_groups(info)) uiOutput("forecast"),
      div(class = "bm-teamselect__top",
        div(class = "bm-teamselect__hint", HTML(hint)),
        div(class = "bm-teamselect__count", textOutput("career_team_count", inline = TRUE))
      ),
      if (length(p$pools) > 1) {
        div(class = "bm-teamselect__split", column("\u2640 Women", "W"), column("\u2642 Men", "M"))
      } else {
        div(class = "bm-teamselect__table", DT::DTOutput(table_id("all")))
      }
    )
  })

  observeEvent(input$career_team_back, {
    pending(NULL)
    session$userData$set_mode("career")
  })

  picks_are_valid <- function() {
    p      <- pending()
    caps   <- vapply(p$pools, function(x) as.integer(x$cap), integer(1))
    n      <- table(factor(picks()$gender, names(caps)))
    needed <- if (is_team_race(p$info$race_type)) caps else pmin(caps, 1L)
    if (all(n >= needed)) return(TRUE)

    showNotification(
      if (is_team_race(p$info$race_type)) "Pick a full relay team first." else "Select at least one athlete.",
      type = "warning", duration = 3
    )
    FALSE
  }

  # ---- Full race: hand over to the race screens ----
  observeEvent(input$career_team_race, {
    p <- pending()
    req(p)
    if (!picks_are_valid()) return()

    roster <- career_startlist(career_state(), p$info, picks(), p$seed, start_groups())
    reset_race(race)
    race$career_info(p$info)
    race$sprint_seed(p$seed)
    race$roster(roster)
    pending(NULL)
    session$userData$set_mode("career_race")
  })

  # ---- Simulate: run instantly and show the results ----
  observeEvent(input$career_team_simulate, {
    p <- pending()
    req(p, is.null(sim_result()))
    if (!picks_are_valid()) return()

    sim <- simulate_career_race(career_state(), p$info, picks(), p$seed, start_groups())
    session$userData$record_race_results(sim$results, p$info, unique(sim$events$fullName))
    sim_result(c(list(info = p$info), sim))
  })

  user_nation <- reactive(norm_code(career_state()$roster$nation))

  output$simulate_results_dt <- DT::renderDT({
    results_datatable(req(sim_result())$results, user_nation())
  })
  output$sim_results_race_title <- renderUI({
    info <- req(sim_result())$info
    results_title(info$race_type, info$gender, info$venue_id)
  })
  output$sim_results_team_panel <- renderUI({
    r <- req(sim_result())
    results_team_panel(r$results, r$events, r$info$race_type, user_nation())
  })

  observeEvent(input$simulate_to_hq, {
    sim_result(NULL)
    pending(NULL)
    session$userData$set_mode("career")
    session$userData$go_career_tab("HQ")
  })
}
