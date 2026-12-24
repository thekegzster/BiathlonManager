# Career: pick athletes for the next race, then race it live or simulate it.

server_team_select <- function(input, output, session, career_state, race) {

  # The race being prepared: list(info, pools, seed), where `pools` holds one
  # athlete table per gender: list(athletes, cap, default).
  pending <- reactiveVal(NULL)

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

    st$calendar$current_race <- info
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
    pill <- function(cls, label, value) {
      sprintf("<span class='%s'>%s %s</span>", cls, label, coalesce(as.character(round(value)), "--"))
    }
    html <- function(tags) map_chr(tags, \(x) if (is.null(x)) "" else as.character(x))
    energy_pill <- sprintf("<span class='bm-pill' style='color:%s;'>Energy %d</span>",
                           map_chr(a$energy, energy_color), round(a$energy))
    paste0(
      "<div class='bm-athpick bm-athpick--row'>",
      "<div class='bm-athpick__left'>",
      "<div class='bm-athpick__flag'>", flag_img(a$nation), "</div>",
      "<div class='bm-athpick__namewrap'>",
      "<div class='bm-athpick__name'>", htmltools::htmlEscape(a$fullName), html(map(a$form, form_arrow)),
      html(map(a$setback, setback_chip)), "</div>",
      "<div class='bm-athpick__nat'>", a$nation, "</div>",
      "</div></div>",
      "<div class='bm-athpick__right'>",
      energy_pill,
      pill("bm-ovr", "OVR", a$overall_rating),
      pill("bm-pill", "Ski", a$ski_rating),
      pill("bm-pill", "Acc", a$shoot_accuracy_rating),
      pill("bm-pill", "Spd", a$shoot_speed_rating),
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
        paste0("Click a row to select  \u2022  max ", cap, " athletes")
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

    roster <- career_startlist(career_state(), p$info, picks(), p$seed)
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

    sim <- simulate_career_race(career_state(), p$info, picks(), p$seed)
    session$userData$record_race_results(sim$results, p$info, unique(sim$events$fullName), worn_skis(sim$events))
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
