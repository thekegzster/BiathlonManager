# R/ui_home.R
home_screen_ui <- function() {
  div(
    class = "home-screen",
    div(
      class = "home-card",
      h1("Biathlon Manager 2026"),
      div(
        class = "home-actions",
        actionButton("home_new_game", "New Game", class = "btn-primary btn-lg"),
        actionButton("home_career", "Career Mode", class = "btn-default btn-lg")
      )
    )
  )
}
