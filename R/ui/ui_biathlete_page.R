# R/ui_biathlete.R
biathlete_tab_ui <- function() {
  tabPanel(
    "Biathlete",
    fluidRow(
      column(
        4,
        h4("Find a biathlete"),
        selectizeInput(
          "bio_search",
          "Search:",
          choices = NULL,
          options = list(placeholder = "Type a name...")
        ),
        tags$div(style="margin-top:8px; color:#666;",
                 "Tip: Double-click any athlete in the Startlist, Leaderboard, Startlist Builder, or Range Feed.")
      ),
      column(
        8,
        uiOutput("biathlete_page")
      )
    )
  )
}
