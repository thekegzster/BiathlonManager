# R/server_shell.R
server_shell <- function(input, output, session) {
  mode <- reactiveVal("home")  # "home" | "new_game" | "career"
  
  output$app_shell <- renderUI({
    switch(
      mode(),
      home     = home_screen_ui(),
      new_game = new_game_ui(),
      career   = career_ui()
    )
  })
  
  # Home buttons
  observeEvent(input$home_new_game, {
    mode("new_game")
  }, ignoreInit = TRUE)
  
  observeEvent(input$home_career, {
    mode("career")
  }, ignoreInit = TRUE)
  
  # Back buttons
  observeEvent(input$back_to_home_from_new, {
    mode("home")
  }, ignoreInit = TRUE)
  
  observeEvent(input$back_to_home_from_career, {
    mode("home")
  }, ignoreInit = TRUE)
}
