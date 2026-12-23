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
    st     <- career_state()
    nation <- norm_code(st$roster$nation)
    seed   <- NULL

    if (info$race_type == "PU") {
      sprint <- st$history$results[[race_key(info, "SP")]]
      if (is.null(sprint)) {
        showNotification("No prior Sprint results found for this Pursuit. Run the Sprint first.",
                         type = "error", duration = 6)
        return()
      }
      seed <- sprint_top60(sprint)
    }

    legs    <- if (is_team_race(info$race_type)) relay_legs(info$race_type, info$gender)
    genders <- if (info$gender == "X") names(legs) else info$gender

    pools <- lapply(setNames(genders, genders), function(g) {
      athletes <- st$roster$athletes |>
        filter(gender == g, nation == !!nation) |>
        current_athletes(st) |>
        filter(!out) |>
        arrange(desc(overall_rating), fullName)

      if (!is.null(seed)) {
        athletes <- filter(athletes, fullName %in% seed$fullName)
        return(list(athletes = athletes, cap = nrow(athletes), default = athletes$fullName))
      }

      is_wc <- info$series == "World Cup"
      squad <- st$roster$assignments[[g]][[if (is_wc) "wc" else "ibu"]]
      cap   <- if (is_wc && nation_spots(nation, g) == 0) 0L else if (!is.null(legs)) legs[[g]] else if (is_wc) nation_spots(nation, g) else IBU_SPOTS
      # A relay needs a full team; otherwise enter as many as are available
      if (!is.null(legs) && nrow(athletes) < cap) cap <- 0L
      default <- if (info$gender == "X") character() else head(intersect(squad, athletes$fullName), cap)
      list(athletes = athletes, cap = min(cap, nrow(athletes)), default = default)
    })

    # A relay team is all or nothing
    if (!is.null(legs) && any(map_int(pools, "cap") == 0)) pools <- lapply(pools, \(p) modifyList(p, list(cap = 0L)))

    st$calendar$current_race <- info
    career_state(st)
    sim_result(NULL)
    pending(list(info = info, pools = pools, seed = seed))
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
      paste0("Click a row to select  \u2022  max ", cap, " athletes")
    )
    if (cap == 0) hint <- "You have no athletes for this race. It will run without your nation."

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
            paste0(info$series, "  \u2022  Round ", info$round, "  \u2022  ",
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

  # ---- Build the full startlist from the player's picks ----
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

  build_roster <- function(info, picks, seed) {
    st     <- career_state()
    nation <- norm_code(st$roster$nation)
    g      <- info$gender

    if (is_team_race(info$race_type)) {
      athletes <- if (info$series == "World Cup") world_cup_athletes(combined_df) else combined_df
      roster   <- build_relay_startlist(athletes, info$race_type, g, st$standings[[standings_key(info)]])
      if (nrow(picks) == sum(relay_legs(info$race_type))) return(set_relay_team(roster, nation, picks))
      return(filter(roster, nation != !!nation))
    }

    if (info$race_type == "PU") {
      return(filter(pursuit_roster(seed), nation != !!nation | fullName %in% picks$fullName))
    }

    is_ibu <- info$series == "IBU Cup"
    entries <- build_base_startlist(
      combined_df, nation_scores, g,
      standings      = st$standings,
      race_history   = st$history,
      max_spots_cap  = if (is_ibu) IBU_SPOTS else Inf,
      is_ibu         = is_ibu,
      player_nation  = nation,
      player_wc_excl = st$roster$assignments[[g]]$wc
    ) |>
      filter(nation != !!nation) |>
      bind_rows(picks)

    # Ratings decide the seeding in round 1, the standings after that
    ranking <- if (info$round > 1) st$standings[[standings_key(info)]]
    if (!info$race_type %in% c("MS", "M6")) return(seed_startlist(entries, info$race_type, ranking))
    seed_startlist(entries, info$race_type, ranking,
                   event_points = event_points(st, info), locked = picks$fullName)
  }

  # ---- Full race: hand over to the race screens ----
  observeEvent(input$career_team_race, {
    p <- pending()
    req(p)
    if (!picks_are_valid()) return()

    roster <- build_roster(p$info, picks(), p$seed)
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

    info   <- p$info
    field  <- combined_df |>
      apply_training_to_field(career_state()) |>
      apply_venue_to_field(info$venue_id)
    events  <- run_race(field, info$race_type, build_roster(info, picks(), p$seed), p$seed)
    results <- compute_results(events, info$race_type, is_pursuit = !is.null(p$seed))

    session$userData$record_race_results(results, info, unique(events$fullName))
    sim_result(list(info = info, results = results, events = events))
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
