# Results tab: every race of the career, by season and series.
server_results <- function(input, output, session, career_state) {

  selected_race <- reactiveVal(NULL)

  current_season <- reactive(as.character(career_state()$progress$season %||% SEASON_YEAR))

  # Seasons with stored races, newest first
  seasons <- reactive({
    past <- keep(career_state()$past_seasons, \(s) NROW(s$history$races) > 0)
    c(current_season(), rev(names(past)))
  })

  output$results_season_ui <- renderUI({
    req(career_state(), length(seasons()) > 1)
    selectInput("results_season", NULL, seasons(), width = "100%", selectize = FALSE)
  })

  history <- reactive({
    st     <- req(career_state())
    season <- input$results_season %||% current_season()
    if (season %in% names(st$past_seasons)) st$past_seasons[[season]]$history else st$history
  })

  # Races of the chosen series, latest first
  races <- reactive({
    all <- history()$races
    if (NROW(all) == 0) return(NULL)
    all <- all[all$series == (input$results_series %||% "World Cup"), ]
    if (nrow(all) > 0) all[rev(seq_len(nrow(all))), ]
  })

  # The clicked race, or the latest one
  shown_race <- reactive({
    all <- req(races())
    row <- match(selected_race() %||% "", all$key)
    all[coalesce(row, 1L), ]
  })
  observeEvent(input$results_race, selected_race(input$results_race))

  output$results_race_list <- renderUI({
    all <- races()
    if (is.null(all)) return(div(class = "sp-no-results", "No races yet"))
    shown <- isolate(shown_race()$key)  # clicks move the marker in the browser

    lapply(unique(all$round), function(r) {
      event <- all[all$round == r, ]
      venue <- venue_info(event$venue_id[1])
      tagList(
        div(class = "race-list__event", HTML(flag_img(venue$country, height = 14)), venue$name),
        lapply(seq_len(nrow(event)), function(i) {
          winner <- history()$results[[event$key[i]]]$nation[1]
          tags$button(
            type = "button", class = paste("race-list__race", if (event$key[i] == shown) "is-selected"),
            onclick = sprintf(
              "setActive('.race-list__race', el => el === this, 'is-selected'); Shiny.setInputValue('results_race', '%s', {priority: 'event'})",
              event$key[i]
            ),
            span(race_title(event$race_type[i], event$gender[i])),
            HTML(flag_img(winner, height = 12))
          )
        })
      )
    })
  })

  shown_results <- reactive(req(history()$results[[shown_race()$key]]))

  output$results_race_heading <- renderUI({
    race <- shown_race()
    results_title(race$race_type, race$gender, race$venue_id)
  })

  output$results_race_table <- DT::renderDT({
    shown_results() |>
      mutate(country = flag_img(nation)) |>
      results_datatable(norm_code(career_state()$roster$nation),
                        selection = if (is_team_race(shown_race()$race_type)) "none" else "single")
  })

  # Click an athlete to open their profile (unless they have retired)
  observeEvent(input$results_race_table_rows_selected, {
    name <- shown_results()$fullName[input$results_race_table_rows_selected]
    if (name %in% athlete_pool(career_state())$fullName) session$userData$go_biathlete(name)
  })
}
