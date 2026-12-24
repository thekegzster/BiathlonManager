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
    if (is.null(st$offseason)) season_review_body(st) else offseason_body(st)
  })

  output$season_next_btn <- renderUI({
    st <- req(career_state())
    if (is.null(st$offseason)) {
      actionButton("season_finish", "Off-season \u2192", class = "bm-btn bm-btn--primary")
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

  observeEvent(input$budget_level, {
    st <- req(career_state())
    req(st$offseason, st$money, input$budget_level$department %in% names(DEPARTMENTS))
    st <- set_level(st, input$budget_level$department, as.numeric(input$budget_level$level))
    career_state(req(st))
    session$userData$request_career_save()
  })

  observeEvent(input$season_start, {
    st <- req(career_state())
    st$offseason <- NULL
    if (!is.null(st$money)) st$money$saved <- budget_left(st)
    career_state(st)
    session$userData$request_career_save()
    session$userData$go_career_tab("HQ")
    session$userData$set_mode("career")
  })
}
