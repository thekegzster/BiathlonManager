# Setup tab: build the startlist and start the race.
server_setup <- function(input, output, session, race, race_ctx, career_state) {

  is_career_race <- reactive(identical(session$userData$get_mode(), "career_race"))
  output$is_career_race_mode <- reactive(is_career_race())
  outputOptions(output, "is_career_race_mode", suspendWhenHidden = FALSE)

  # Everyone eligible for the selected gender ("X" = mixed)
  field_df <- reactive({
    g <- race_ctx()$gender
    if (g == "X") combined_df else filter(combined_df, gender == g)
  })

  # In career mode the race is fixed by the calendar, so describe it instead of
  # showing the pickers.
  output$career_race_summary <- renderUI({
    req(is_career_race())
    ctx   <- race_ctx()
    venue <- venue_info(ctx$venue_id)
    tagList(
      tags$h4("Race"),
      div(race_title(ctx$race_type, ctx$gender)),
      tags$h4("Venue"),
      div(HTML(flag_img(venue$country, height = 14)), venue$name)
    )
  })

  # ---- Startlist cards ----
  output$startlist_cards <- renderUI({
    roster <- race$roster()
    if (nrow(roster) == 0) {
      return(tags$div(class = "bm-empty", 'Startlist is empty. Click "Generate Startlist".'))
    }

    ratings <- combined_df[match(roster$fullName, combined_df$fullName), ]
    is_team <- "leg" %in% names(roster)
    nation  <- race_ctx()$nation
    career  <- is_career_race()
    pill    <- function(label, value) {
      tags$span(class = "bm-pill", paste(label, coalesce(as.character(round(value)), "--")))
    }

    cards <- lapply(seq_len(nrow(roster)), function(i) {
      name <- roster$fullName[i]
      tags$div(
        class = paste0("bm-athrow", if (roster$nation[i] == nation) " is-highlight"),
        `data-name` = name,
        ondblclick  = "Shiny.setInputValue('open_biathlete', this.dataset.name, {priority: 'event'})",
        tags$div(
          class = "bm-athrow__left",
          tags$div(class = "bm-athrow__flag", HTML(flag_img(roster$nation[i], height = 18))),
          tags$div(
            class = "bm-athrow__namewrap",
            tags$div(class = "bm-athrow__name", name),
            tags$div(class = "bm-athrow__sub", roster$nation[i])
          )
        ),
        tags$div(
          class = "bm-athrow__right",
          tags$span(class = "bm-pill bm-pill--bib",
                    if (is_team) paste0("L", roster$leg[i]) else paste0("#", roster$order[i])),
          tags$span(class = "bm-pill bm-pill--ovr", paste("OVR", ratings$overall_rating[i])),
          pill("Ski", ratings$ski_rating[i]),
          pill("Acc", ratings$shoot_accuracy_rating[i]),
          pill("Spd", ratings$shoot_speed_rating[i]),
          if (!career && !is_team) tags$button(
            class = "bm-athrow__remove", type = "button", title = "Remove from startlist",
            onclick = "Shiny.setInputValue('remove_athlete', this.closest('.bm-athrow').dataset.name, {priority: 'event'})",
            "\u00d7"
          )
        )
      )
    })
    tags$div(class = "bm-startlist-cards", cards)
  })

  # ---- My Team list ----
  output$my_team <- renderDT({
    nation  <- race_ctx()$nation
    team    <- filter(race$roster(), nation == !!nation)
    message <- if (!nzchar(nation)) "Select a nation"
               else if (nrow(race$roster()) == 0) "Startlist is empty"
               else if (nrow(team) == 0) "No athletes from your selected nation are in the startlist"

    if (!is.null(message)) {
      return(DT::datatable(setNames(tibble(message), ""), rownames = FALSE,
                           options = list(dom = "t", paging = FALSE, ordering = FALSE)))
    }

    DT::datatable(
      transmute(team,
        Country = flag_img(nation),
        Bib     = paste0("<span class='pill pill-bib'>#", order, "</span>"),
        Name    = fullName
      ),
      rownames = FALSE, escape = FALSE,
      options = list(dom = "t", paging = FALSE, ordering = FALSE)
    )
  })

  # ---- Editing the startlist (quick race only) ----
  generate_startlist <- function() {
    ctx <- race_ctx()
    if (is_team_race(ctx$race_type)) {
      build_relay_startlist(field_df(), ctx$race_type, ctx$gender)
    } else {
      build_base_startlist(field_df(), nation_scores, ctx$gender) |>
        finalise_startlist(ctx$race_type)
    }
  }

  observeEvent(input$regen_startlist, race$roster(generate_startlist()))
  observeEvent(input$clear_startlist, race$roster(EMPTY_STARTLIST))

  observeEvent(input$remove_athlete, {
    race$roster(race$roster() |>
      filter(fullName != input$remove_athlete) |>
      mutate(order = row_number()))
  })

  output$add_athlete_ui <- renderUI({
    choices <- arrange(field_df(), nation, fullName)
    selectizeInput(
      "add_athlete", "Add athlete:",
      choices = setNames(choices$fullName, paste0(choices$nation, " \u2014 ", choices$fullName)),
      options = list(placeholder = "Search athlete...")
    )
  })

  observeEvent(input$add_athlete_btn, {
    if (is_team_race(race_ctx()$race_type)) {
      showNotification("Relay teams are built automatically and can't be edited.", type = "warning")
      return()
    }
    roster  <- race$roster()
    athlete <- filter(field_df(), fullName == req(input$add_athlete), !fullName %in% roster$fullName)
    race$roster(bind_rows(roster, select(athlete, fullName, nation, gender)) |>
      mutate(order = row_number()))
  })

  # A new field makes the current startlist invalid
  observeEvent(input$gender, {
    if (!is_career_race()) reset_race(race)
  })

  # ---- GO ----
  observeEvent(input$go, {
    ctx    <- race_ctx()
    roster <- race$roster()
    req(nrow(roster) > 0)

    if (is_career_race()) {
      field <- apply_training_to_field(field_df(), career_state())
    } else {
      field <- field_df()
      race$sprint_seed(NULL)
      if (ctx$race_type == "PU" && input$race_type == "SPPU") ctx$race_type <- "SP"

      # The race type may have changed since the startlist was generated
      if (is_team_race(ctx$race_type) != ("leg" %in% names(roster))) {
        roster <- generate_startlist()
      } else {
        roster <- slice_head(arrange(roster, order), n = min(nrow(roster), field_cap_for(ctx$race_type)))
      }
      race$roster(roster)
    }

    load_race(race, run_race(apply_venue_to_field(field, ctx$venue_id), ctx$race_type,
                             roster, race$sprint_seed()))
    tabs <- if (is_career_race()) "career_race_tabs" else "new_game_tabs"
    updateTabsetPanel(session, tabs, selected = "Race")
  })
}
