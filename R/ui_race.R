#R/ui_race.R
race_tab_ui <- function() {
  tabPanel(
    "Race",
    fluidRow(
      column(3,
             h4("Startlist"),
             div(style = "max-height: 85vh; overflow-y: auto;", DTOutput("startlist"))
      ),
      column(6,
             div(
               style = "display:flex; gap:12px; align-items:center; flex-wrap:wrap; margin-bottom:10px;",
               actionButton("start_pause", "Start"),
               actionButton("reset", "Reset"),
               sliderInput("speed", "Playback speed", min = 1, max = 20, value = 1),
               verbatimTextOutput("clock", placeholder = TRUE),
               actionButton("show_results", "Show results")
             ),
             h4("Leaderboard"),
             selectInput("checkpoint_view", "Leaderboard at:", choices = NULL),
             div(style = "max-height: 75vh; overflow-y: auto;", DTOutput("leaderboard"))
      ),
      column(3,
             h4("Range Feed"),
             div(style = "max-height: 85vh; overflow-y: auto;", uiOutput("range_feed"))
      )
    )
  )
}

build_ui <- function() {
  fluidPage(
    titlePanel("Biathlon Manager"),
    tags$head(
      includeCSS("www/css/app.css")
    ),
    tabsetPanel(
      id = "tabs",
      setup_tab_ui(),
      race_tab_ui()
    )
  )
}
