#R/server_setup.R
server_setup <- function(input, output, session,
                         field_events,
                         startlist_roster,
                         sim_time,
                         running,
                         results_shown,
                         race_phase,
                         sprint_results,
                         current_biathlete,
                         career_state = NULL) {
  
  field_df <- reactive({
    req(input$gender)
    combined_df |> filter(gender == input$gender)
  })
  
  # export these reactives to the global server environment via parent frame
  .state <- environment()
  assign("field_df", field_df, envir = parent.frame())
  assign("field_events", field_events, envir = parent.frame())
  assign("startlist_roster", startlist_roster, envir = parent.frame())
  assign("sim_time", sim_time, envir = parent.frame())
  assign("running", running, envir = parent.frame())
  assign("results_shown", results_shown, envir = parent.frame())
  
  #Observer for venue
  observe({
    req(exists("venue_details", inherits = TRUE))
    req(nrow(venue_details) > 0)
    
    venue_choices <- stats::setNames(
      venue_details$venue_id,
      paste0(venue_details$name, " (", venue_details$country, ")")
    )
    
    # If user hasn't picked yet, default to OST (or first venue)
    default_vid <- if ("OST" %in% venue_details$venue_id) "OST" else venue_details$venue_id[1]
    
    updateSelectInput(
      session,
      "venue_id",
      choices = venue_choices,
      selected = isolate(input$venue_id %||% default_vid)
    )
  })
  
  #Race from career mode
  observeEvent(input$career_race_click, {
    info <- input$career_race_click
    req(is.list(info))
    req(nzchar(info$venue_id %||% ""), nzchar(info$race_type %||% ""), nzchar(info$gender %||% ""))
    req(is.function(career_state))
    
    # Only handle non-mixed races (M/W) here.
    if (identical(info$gender, "X") || info$race_type %in% c("MX", "SMX")) {
      showNotification("Mixed races not wired to Career Mode yet (step 2).", type = "message")
      return()
    }
    
    # Navigate to setup + prefill inputs
    session$userData$set_mode("career_race")
    updateTabsetPanel(session, "career_race_tabs", selected = "Setup")
    updateSelectInput(session, "venue_id", selected = info$venue_id)
    updateSelectInput(session, "race_type", selected = info$race_type)
    updateSelectInput(session, "gender", selected = info$gender)
    
    # Enforce Career startlist lock for the user's nation
    st <- career_state()
    req(!is.null(st))
    
    user_nat <- toupper(trimws(st$roster$nation %||% ""))
    req(nzchar(user_nat))
    
    # Highlight user nation in setup UI
    updateSelectizeInput(session, "fav_nation", selected = user_nat)
    
    # Pull the user's chosen bin list (WC vs IBU) from career assignments
    g <- toupper(trimws(info$gender))
    st$roster$assignments <- st$roster$assignments %||% list()
    asg <- st$roster$assignments[[g]] %||% list(wc = character(), ibu = character())
    
    pick <- if (identical(info$series, "World Cup")) (asg$wc %||% character()) else (asg$ibu %||% character())
    pick <- pick[nzchar(pick)]
    
    # Build the base startlist normally, then replace ONLY the user's nation rows
    req(exists("nation_scores", inherits = TRUE))
    req(field_df())
    base <- build_base_startlist(field_df(), nation_scores, g)
    
    # Remove all athletes from the user's nation
    base_other <- base |> filter(toupper(nation) != user_nat)
    
    # Add the locked athletes (only those in the chosen bin)
    locked <- field_df() |>
      filter(toupper(nation) == user_nat, fullName %in% pick) |>
      mutate(fullName = as.character(fullName)) |>
      # preserve the pick order (important so user feels in control)
      mutate(.ord = match(fullName, pick)) |>
      arrange(.ord) |>
      transmute(fullName, nation, gender)
    
    # Combine: user locked athletes + everyone else
    combined <- bind_rows(locked, base_other)
    
    # Apply field cap for MS/M6 (same caps you already use)
    field_cap <- switch(info$race_type, "MS" = 30, "M6" = 60, Inf)
    combined <- combined |> distinct(fullName, .keep_all = TRUE)
    
    if (is.finite(field_cap) && nrow(combined) > field_cap) {
      # Never drop locked athletes; only trim from the "other" portion
      n_locked <- nrow(locked)
      keep_n <- max(n_locked, min(field_cap, nrow(combined)))
      combined <- combined |> slice_head(n = keep_n)
    }
    
    # Final ordering + assign bibs
    combined <- combined |>
      mutate(order = row_number()) |>
      select(fullName, nation, gender, order)
    
    startlist_roster(combined)
  }, ignoreInit = TRUE)
  
  #Close final results table
  observeEvent(input$close_results, {
    removeModal()
  })
  
  #For double clicking to go to biathlete page
  go_biathlete <- function(name) {
    if (is.null(name) || !nzchar(name)) return()
    current_biathlete(name)
    
    # update the search box (if it exists in UI)
    updateSelectizeInput(session, "bio_search", selected = name)
    
    # navigate to biathlete tabs
    tab_id <- "new_game_tabs"
    if (is.function(session$userData$get_mode) && identical(session$userData$get_mode(), "career_race")) {
      tab_id <- "career_race_tabs"
    }
    updateTabsetPanel(session, tab_id, selected = "Biathlete")
  }
  
  observeEvent(input$startlist_dbl,         go_biathlete(input$startlist_dbl))
  observeEvent(input$leaderboard_dbl,       go_biathlete(input$leaderboard_dbl))
  observeEvent(input$startlist_editor_dbl,  go_biathlete(input$startlist_editor_dbl))
  
  #Observer for favorite nation dropdown
  observe({
    nations <- combined_df |>
      distinct(nation) |>
      filter(!is.na(nation), nation != "") |>
      arrange(nation) |>
      pull(nation)
    
    choices <- c("— None —" = "", stats::setNames(nations, nations))
    
    updateSelectizeInput(session, "fav_nation", choices = choices, selected = "")
  })
  
  #My Team UI
  output$my_team <- renderDT({
    sel <- input$fav_nation %||% ""
    roster <- startlist_roster()
    
    # Empty states
    if (sel == "") {
      return(DT::datatable(
        setNames(tibble("Select a nation"), ""),
        rownames = FALSE,
        options = list(dom = "t", paging = FALSE, ordering = FALSE)
      ))
    }
    
    if (is.null(roster) || nrow(roster) == 0) {
      return(DT::datatable(
        setNames(tibble("Startlist is empty"), ""),
        rownames = FALSE,
        options = list(dom = "t", paging = FALSE, ordering = FALSE)
      ))
    }
    
    team <- roster |>
      arrange(order) |>
      filter(nation == sel)
    
    if (nrow(team) == 0) {
      return(DT::datatable(
        setNames(tibble("No athletes from your selected nation are in the startlist"), ""),
        rownames = FALSE,
        options = list(dom = "t", paging = FALSE, ordering = FALSE)
      ))
    }
    
    out <- team |>
      transmute(
        Country = flag_img(nation, height = 16),
        Bib = paste0("<span class='pill pill-bib'>#", order, "</span>"),
        Name = fullName
      )
    
    DT::datatable(
      out,
      rownames = FALSE,
      escape = FALSE,
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        autoWidth = TRUE
      )
    )
  })
  
  output$startlist_editor <- DT::renderDT({
    roster <- startlist_roster()
    sel <- input$fav_nation %||% ""
    
    # Empty state
    if (is.null(roster) || nrow(roster) == 0) {
      return(
        DT::datatable(
          tibble(
            Country   = character(),
            Bib       = character(),
            Name      = character(),
            highlight = logical()
          ),
          rownames = FALSE,
          escape = FALSE,
          options = list(
            dom = "t",
            paging = FALSE,
            ordering = FALSE,
            columnDefs = list(list(targets = 3, visible = FALSE)),
            rowCallback = JS(
              "function(row, data) {",
              "  if (data[3] === true) {",
              "    $(row).addClass('highlight-row');",
              "  }",
              "}"
            )
          )
        )
      )
    }
    
    out <- roster |> arrange(order)
    
    # Relay display: team header + indented legs
    if (identical(input$race_type, "RL") && all(c("nation","fullName","leg") %in% names(out))) {
      
      disp <- out |>
        group_by(nation) |>
        arrange(leg, .by_group = TRUE) |>
        summarise(
          rows = list(tibble(
            Country = c(flag_img(first(nation), height = 14), rep("", n())),
            Bib     = c("", paste0("<span class='pill pill-bib'>L", leg, "</span>")),
            Name    = c(
              paste0("<span style='font-weight:800;'>", first(nation), "</span>"),
              paste0("<span style='padding-left:18px; display:inline-block;'>", fullName, "</span>")
            ),
            nation_code = c(first(nation), rep(first(nation), n())),
            .groups = "drop"
          )),
          .groups = "drop"
        ) |>
        pull(rows) |>
        bind_rows()
      
      disp <- disp |>
        mutate(highlight = (sel != "" & nation_code == sel)) |>
        select(Country, Bib, Name, highlight)
      
      return(DT::datatable(
        disp,
        rownames = FALSE,
        escape = FALSE,
        selection = "none",
        options = list(
          dom = "t",
          paging = FALSE,
          ordering = FALSE,
          columnDefs = list(list(targets = 3, visible = FALSE)),
          rowCallback = JS(
            "function(row, data) {",
            "  if (data[3] === true) {",
            "    $(row).addClass('highlight-row');",
            "  }",
            "}"
          )
        )
      ))
    }
    
    # -------------------------
    # Default (NON-RELAY) display
    # -------------------------
    disp <- out |>
      transmute(
        Country   = flag_img(nation, height = 16),
        Bib       = paste0("<span class='pill pill-bib'>#", order, "</span>"),
        Name      = fullName,
        highlight = (sel != "" & nation == sel)
      )
    
    DT::datatable(
      disp,
      rownames = FALSE,
      escape = FALSE,
      selection = "single",
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(list(targets = 3, visible = FALSE)),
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
  
  
  #Regenerate Startlist
  observeEvent(input$regen_startlist, {
    req(field_df())
    req(input$gender)
    req(input$race_type)
    
    if (identical(input$race_type, "RL")) {
      base <- build_relay_startlist(field_df(), input$gender)
      startlist_roster(base)
      return()
    }
    
    req(nation_scores)
    base <- build_base_startlist(field_df(), nation_scores, input$gender)
    
    field_cap <- switch(input$race_type, "MS" = 30, "M6" = 60, Inf)
    
    base <- base[sample.int(nrow(base)), , drop = FALSE]
    
    if (is.finite(field_cap) && nrow(base) > field_cap) {
      base <- base[seq_len(field_cap), , drop = FALSE]
    }
    
    base <- base |> slice_sample(n = nrow(base)) |> mutate(order = row_number())
    startlist_roster(base)
  })
  
  #Clear Startlist
  observeEvent(input$clear_startlist, {
    startlist_roster(tibble(fullName = character(), nation = character(), gender = character(), order = integer()))
  })
  
  #Remove selected from Startlist
  observeEvent(input$remove_selected, {
    sel <- input$startlist_editor_rows_selected
    roster <- startlist_roster()
    if (length(sel) == 0 || nrow(roster) == 0) return()
    
    roster2 <- roster |> arrange(order)
    roster2 <- roster2[-sel, , drop = FALSE] |> mutate(order = row_number())
    startlist_roster(roster2)
  })
  
  #Add athlete to startlist
  observeEvent(input$add_athlete_btn, {
    req(input$add_athlete)
    
    if (identical(input$race_type, "RL")) {
      showModal(modalDialog(
        title = "Relay startlist",
        "For relay races, use 'Regenerate Startlist' (teams are created automatically). Manual adds will be enabled after team editing is implemented.",
        easyClose = TRUE,
        footer = modalButton("Close")
      ))
      return()
    }
    
    roster <- startlist_roster()
    df1 <- field_df() |> filter(fullName == input$add_athlete) |> slice(1)
    if (nrow(df1) == 0) return()
    if (df1$fullName %in% roster$fullName) return()
    
    new_row <- tibble(fullName = df1$fullName, nation = df1$nation, gender = df1$gender, order = nrow(roster) + 1L)
    roster <- bind_rows(roster, new_row)
    
    # Relay ordering
    if (input$race_type == "RL") {
      roster <- roster |>
        group_by(nation) |>
        arrange(nation, order, .by_group = TRUE) |>
        ungroup() |>
        mutate(order = row_number())
    }
    
    startlist_roster(roster)
  })
  
  #Clear startlist when gender changes
  observeEvent(input$gender, {
    req(input$gender)
    
    nations <- combined_df |>
      distinct(nation) |>
      filter(!is.na(nation), nation != "") |>
      arrange(nation) |>
      pull(nation)
    
    choices <- c("— None —" = "", stats::setNames(nations, nations))
    
    # Preserve current selection if user already picked something
    current <- isolate(input$fav_nation %||% "")
    
    updateSelectizeInput(
      session,
      "fav_nation",
      choices  = choices,
      selected = if (current %in% c("", nations)) current else ""
    )
    
    field_events(NULL)
    startlist_roster(
      tibble(
        fullName = character(),
        nation   = character(),
        gender   = character(),
        order    = integer()
      )
    )
    sim_time(0)
    running(FALSE)
    results_shown(FALSE)
    race_phase("SINGLE")
    sprint_results(NULL)
    updateActionButton(session, "start_pause", label = "Start")
    current_biathlete(NULL)
    updateSelectizeInput(session, "bio_search", selected = "")
    
  }, ignoreInit = FALSE)
  
  #Observe for hitting the GO Button
  observeEvent(input$go, {
    roster <- startlist_roster()
    req(nrow(roster) > 0)
    
    venue_id <- input$venue_id %||% ""
    race_df <- apply_venue_to_field(field_df(), venue_id)
    
    race_to_run <- if (input$race_type == "SPPU") "SP" else input$race_type
    race_phase(if (input$race_type == "SPPU") "SPRINT" else "SINGLE")
    sprint_results(NULL)
    
    if (identical(race_to_run, "RL")) {
      if (!("leg" %in% names(roster))) {
        roster <- build_relay_startlist(field_df(), input$gender)
        startlist_roster(roster)
      }
      
      ev <- simulateRelayFieldEvents(race_df, roster)
      
    } else {
      start_int <- if (input$race_type %in% c("MS", "M6")) 0 else 30
      
      field_cap <- switch(race_to_run, "MS" = 30, "M6" = 60, Inf)
      if (is.finite(field_cap) && nrow(roster) > field_cap) {
        roster <- roster |>
          arrange(order) |>
          slice_head(n = field_cap) |>
          mutate(order = row_number())
      }
      
      ev <- simulateFieldEvents(
        race_df,
        race_to_run,
        start_interval_sec = start_int,
        names = roster |> arrange(order) |> pull(fullName)
      )
    }
    
    field_events(ev)
    sim_time(0)
    running(FALSE)
    results_shown(FALSE)
    removeModal()
    
    updateActionButton(session, "start_pause", label = "Start")
    
    tab_id <- "new_game_tabs"
    if (is.function(session$userData$get_mode) && identical(session$userData$get_mode(), "career_race")) {
      tab_id <- "career_race_tabs"
    }
    updateTabsetPanel(session, tab_id, selected = "Race")
  })
  
  output$add_athlete_ui <- renderUI({
    req(field_df())
    choices <- field_df() |>
      arrange(nation, fullName) |>
      transmute(label = paste0(nation, " — ", fullName), value = fullName)
    
    selectizeInput(
      "add_athlete",
      "Add athlete:",
      choices = stats::setNames(choices$value, choices$label),
      selected = NULL,
      options = list(placeholder = "Search athlete...")
    )
  })
}
