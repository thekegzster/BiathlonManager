# R/ui_home.R
home_screen_ui <- function() {
  div(
    class = "home-screen mode-shell",
    div(
      class = "home-card",
      
      tags$img(
        src = "BiathlonManagerLogo.png",
        class = "home-logo",
        alt = "Biathlon Manager 2026"
      ),
      
      div(
        class = "home-actions",
        actionButton("home_new_game", "New Game", class = "bm-btn bm-btn--primary bm-btn--lg"),
        actionButton("home_career",   "Career Mode", class = "bm-btn bm-btn--primary bm-btn--lg")
      )
    )
  )
}

