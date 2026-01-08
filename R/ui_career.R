# R/ui_career.R
career_ui <- function() {
  div(
    class = "mode-shell",
    div(
      class = "mode-topbar",
      actionButton("back_to_home_from_career", "Home")
    ),
    tabsetPanel(
      id = "career_tabs",
      tabPanel("HQ", h3("Career Mode HQ"), p("Placeholder: overview, inbox, goals, finances, etc.")),
      tabPanel("Roster", h3("Roster"), p("Placeholder: athletes, scouting, contracts.")),
      tabPanel("Training", h3("Training"), p("Placeholder: training plans, fatigue, form.")),
      tabPanel("Races", h3("Races"), p("Placeholder: season calendar, start races, results archive."))
    )
  )
}
