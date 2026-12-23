source("R/globals.R")

server <- function(input, output, session) {
  race  <- new_race_state()
  shell <- server_shell(input, output, session, race)
  career_state <- shell$career_state

  # The race on screen: from the calendar in career mode, from the Setup tab
  # otherwise. "Sprint & Pursuit" counts as whichever of the two is being run.
  race_ctx <- reactive({
    if (identical(session$userData$get_mode(), "career_race")) {
      return(c(req(race$career_info()), nation = norm_code(career_state()$roster$nation)))
    }
    race_type <- req(input$race_type)
    if (race_type == "SPPU") race_type <- if (is.null(race$sprint_seed())) "SP" else "PU"
    list(
      race_type = race_type,
      gender    = req(input$gender),
      venue_id  = input$venue_id %||% "",
      nation    = norm_code(input$fav_nation)
    )
  })

  # Career mode
  server_career(input, output, session, career_state, race)
  server_myTeam(input, output, session, career_state)
  server_calendar(input, output, session, career_state)
  server_standings(input, output, session, career_state)
  server_training(input, output, session, career_state)
  server_team_select(input, output, session, career_state, race)

  # Race screens (quick race and career)
  server_setup(input, output, session, race, race_ctx, career_state)
  server_race(input, output, session, race, race_ctx)
  server_biathlete_page(input, output, session, race, race_ctx)
}

shinyApp(build_ui(), server)
