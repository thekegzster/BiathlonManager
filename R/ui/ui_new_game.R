# R/ui_new_game.R
new_game_ui <- function() {
  div(
    class = "mode-shell",
    div(
      class = "mode-topbar",
      actionButton("back_to_home_from_new", "Home")
    ),
    tabsetPanel(
      id = "new_game_tabs",
      setup_tab_ui(),
      race_tab_ui(),
      biathlete_tab_ui()
    )
  )
}
