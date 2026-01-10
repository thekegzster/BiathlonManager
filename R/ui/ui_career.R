# R/ui_career.R
career_team_select_ui <- function() {
  tags$div(
    class = "bm-career",
    tags$div(
      class = "bm-career__header",
      tags$div(
        class = "bm-career__title",
        tags$div(class = "bm-h1", "Career Setup"),
        tags$div(class = "bm-sub", "Choose your nation and review your roster before creating the save.")
      )
    ),
    
    tags$div(
      class = "bm-career__body",
      
      # Left: nation list
      tags$div(
        class = "bm-panel bm-panel--left",
        tags$div(class = "bm-panel__title", "Select your team"),
        tags$div(
          class = "bm-nation-list",
          uiOutput("career_nation_list")
        )
      ),
      
      # Right: roster preview + actions
      tags$div(
        class = "bm-panel bm-panel--right",
        uiOutput("career_roster_panel"),
        tags$div(
          class = "bm-actions",
          actionButton("career_create_game_btn", "Create Game", class = "btn-primary bm-btn"),
          actionButton("back_to_home_from_career_setup", "Back", class = "btn-default bm-btn")
        )
      )
    )
  )
}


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

