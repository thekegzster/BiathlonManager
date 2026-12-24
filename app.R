source("R/globals.R")

server <- function(input, output, session) {
  race  <- new_race_state()
  shell <- server_shell(input, output, session, race)
  career_state <- shell$career_state

  # The race on screen: from the calendar in career mode, from the chosen team and
  # the Setup tab otherwise. "Sprint & Pursuit" counts as whichever of the two is being run.
  race_ctx <- reactive({
    if (identical(session$userData$get_mode(), "career_race")) {
      return(c(req(race$career_info()), nation = norm_code(career_state()$roster$nation)))
    }
    team      <- req(race$team())
    race_type <- req(input$race_type)
    if (race_type == "SPPU") race_type <- if (is.null(race$sprint_seed())) "SP" else "PU"
    list(
      race_type = race_type,
      gender    = quick_gender(race_type, team),
      venue_id  = input$venue_id %||% "",
      nation    = team$nation
    )
  })

  # Athletes in the race on screen; in a career at their current level
  race_athletes <- reactive({
    if (!identical(session$userData$get_mode(), "career_race")) return(combined_df)
    st <- career_state()
    current_athletes(athlete_pool(st), st)
  })

  # Career mode
  server_career(input, output, session, career_state, race)
  server_myTeam(input, output, session, career_state)
  server_calendar(input, output, session, career_state)
  server_standings(input, output, session, career_state)
  server_results(input, output, session, career_state)
  server_scouting(input, output, session, career_state)
  server_training(input, output, session, career_state)
  server_season(input, output, session, career_state)
  server_team_select(input, output, session, career_state, race)

  # Quick race team selection
  server_new_game(input, output, session, race)

  # Race screens (quick race and career)
  server_setup(input, output, session, race, race_ctx, race_athletes, career_state)
  server_race(input, output, session, race, race_ctx, race_athletes, career_state)
  server_biathlete_page(input, output, session, race, race_ctx, race_athletes)
}

shinyApp(build_ui(), server)
