new_game_ui <- function() {
  div(
    class = "mode-shell",

    # Normal race interface (hidden when results are shown)
    conditionalPanel(
      condition = "output.race_view != 'results'",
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
    ),

    # Full-screen results dashboard
    conditionalPanel(
      condition = "output.race_view == 'results'",
      style = "flex:1; min-height:0; display:flex; flex-direction:column;",
      results_dashboard_ui()
    )
  )
}
