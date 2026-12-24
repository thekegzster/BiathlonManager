# End-of-season screens. The save remembers the off-season (st$offseason), so
# leaving the game halfway loses nothing.
server_season <- function(input, output, session, career_state) {

  output$season_title <- renderText({
    st <- req(career_state())
    if (is.null(st$offseason)) paste("Season", st$progress$season) else paste("Before Season", st$progress$season)
  })

  output$season_body <- renderUI({
    req(session$userData$get_mode() == "career_season")
    st <- req(career_state())
    if (is.null(st$offseason)) season_review_body(st) else if (!is.null(st$offseason$team)) team_day_body(st, team_gender(), team_open()) else offseason_body(st)
  })

  output$season_next_btn <- renderUI({
    st <- req(career_state())
    if (is.null(st$offseason)) {
      actionButton("season_finish", "Off-season \u2192", class = "bm-btn bm-btn--primary")
    } else if (!is.null(st$offseason$team)) {
      actionButton("team_done", "Confirm Team \u2192", class = "bm-btn bm-btn--primary", disabled = !team_ready(st))
    } else {
      actionButton("season_start", paste("Start Season", st$progress$season, "\u2192"), class = "bm-btn bm-btn--primary")
    }
  })

  observeEvent(input$season_finish, {
    st <- req(career_state())
    req(is.null(st$offseason))
    career_state(ensure_goals(finish_season(st)))
    session$userData$request_career_save()
  })

  # Team day. Every answer is saved at once, so it stands.
  team_gender <- reactiveVal("M")
  team_open   <- reactiveVal(NULL)  # the prospect whose results are open
  observeEvent(input$team_gender, team_gender(input$team_gender))
  observeEvent(input$team_prospect, team_open(if (!identical(team_open(), input$team_prospect)) input$team_prospect))

  on_team_day <- function(change) {
    st <- req(career_state())
    req(st$offseason$team)
    career_state(change(st))
    session$userData$request_career_save()
  }
  observeEvent(input$team_offer, on_team_day(\(st) make_offer(st, input$team_offer$name, input$team_offer$offer)))
  observeEvent(input$team_release, on_team_day(\(st) release_athlete(st, input$team_release)))
  observeEvent(input$team_sign, on_team_day(\(st) sign_prospect(st, input$team_sign)))
  observeEvent(input$team_done, on_team_day(\(st) ensure_goals(close_team_day(st))))

  observeEvent(input$back_athlete, {
    st <- req(career_state())
    req(st$offseason, input$back_athlete %in% seq_along(st$ambitions))
    st$backed <- as.integer(input$back_athlete)
    career_state(st)
    session$userData$request_career_save()
  })

  observeEvent(input$budget_level, {
    st <- req(career_state())
    req(st$offseason, st$money, input$budget_level$department %in% names(DEPARTMENTS))
    st <- set_level(st, input$budget_level$department, as.numeric(input$budget_level$level))
    career_state(req(st))
    session$userData$request_career_save()
  })

  observeEvent(input$season_start, {
    st <- req(career_state())
    req(is.null(st$offseason$team))
    st$offseason <- NULL
    st <- back_athlete(st)
    if (!is.null(st$money)) st$money$saved <- budget_left(st)
    st <- ensure_scouting(ensure_workshop(settle_squads(st)))
    career_state(st)
    session$userData$request_career_save()
    session$userData$go_career_tab("HQ")
    session$userData$set_mode("career")
  })
}
