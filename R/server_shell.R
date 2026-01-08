server_shell <- function(input, output, session, reset_new_game = NULL) {
  mode <- reactiveVal("home")  # "home" | "new_game" | "career"
  
  output$app_shell <- renderUI({
    switch(
      mode(),
      home     = home_screen_ui(),
      new_game = new_game_ui(),
      career   = career_ui()
    )
  })
  
  # Go to New Game
  observeEvent(input$home_new_game, {
    mode("new_game")
    # optional: always land on Setup tab
    updateTabsetPanel(session, "new_game_tabs", selected = "Setup")
  }, ignoreInit = TRUE)
  
  # Go to Career
  observeEvent(input$home_career, {
    mode("career")
  }, ignoreInit = TRUE)
  
  # Back to Home from New Game -> RESET race
  observeEvent(input$back_to_home_from_new, {
    if (!is.null(reset_new_game)) reset_new_game()
    mode("home")
  }, ignoreInit = TRUE)
  
  # Back to Home from Career
  observeEvent(input$back_to_home_from_career, {
    mode("home")
  }, ignoreInit = TRUE)
}
