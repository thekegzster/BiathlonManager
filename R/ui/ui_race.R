#R/ui_race.R
race_tab_ui <- function() {
  tabPanel(
    "Race",
    tags$div(
      class = "mode-shell",
      
      # =========================
      # VIEW 1: In-race screen
      # =========================
      conditionalPanel(
        condition = "output.race_view == 'race'",
        fluidRow(
          column(
            3,
            div(
              class = "race-leftstack",
              
              # ---- Startlist (top half) ----
              div(
                class = "race-panel",
                div(class = "race-panel__title", uiOutput("startlist_title")),
                div(class = "race-panel__body", DTOutput("startlist"))
              ),
              
              # ---- Biathlete Viewer (bottom half) ----
              div(
                class = "race-panel",
                div(class = "race-panel__title", h4("Biathlete Viewer")),
                div(class = "race-panel__body", uiOutput("biathlete_viewer"))
              )
            )
          ),
          column(
            6,
            div(
              style = "display:flex; gap:12px; align-items:center; flex-wrap:wrap; margin-bottom:10px;",
              actionButton("start_pause", "Start"),
              actionButton("reset", "Reset"),
              sliderInput("speed", "Playback speed", min = 1, max = 20, value = 1),
              uiOutput("clock_ui"),
              
              uiOutput("show_results_btn")
            ),
            h4("Leaderboard"),
            selectInput("checkpoint_view", "Leaderboard at:", choices = NULL),
            div(style = "max-height: 75vh; overflow-y: auto;", DTOutput("leaderboard"))
          ),
          column(
            3,
            h4("Range Feed"),
            div(style = "max-height: 85vh; overflow-y: auto;", uiOutput("range_feed"))
          )
        )
      ),
      
      # =========================
      # VIEW 2: Final Results screen (new "mode")
      # =========================
      conditionalPanel(
        condition = "output.race_view == 'results'",
        div(
          class = "bm-results-screen",
          div(
            class = "bm-results-header",
            div(
              style = "display:flex; align-items:center; gap:12px;",
              h3(style = "margin: 0;", "Final Results")
            ),
            div(
              style = "display:flex; gap:10px; align-items:center;",
              actionButton("finish_race", "Finish race", class = "btn-primary"),
              actionButton("back_to_race", "Back to race")
            )
          ),
          
          # Use the existing server output$results_table
          div(class = "bm-results-body", DTOutput("results_table"))
        )
      )
    )
  )
}

