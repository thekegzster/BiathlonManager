# R/ui_career.R
career_team_select_ui <- function() {
  tags$div(
    class = "bm-career",
    tags$div(
      class = "bm-career__header",
      tags$div(
        class = "bm-career__title",
        tags$div(class = "bm-h1", "Career Setup")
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

# NEW: Intermediate screen shown after Calendar -> Race click
# This is NOT a tab. It is its own screen (mode = "career_team_select").
career_team_select_screen_ui <- function() {
  div(
    class = "mode-shell",
    div(
      class = "mode-topbar",
      div(
        class = "mode-topbar__left",
        actionButton("career_team_back", "Back", class = "bm-topbtn")
      ),
      div(
        class = "mode-topbar__center",
        tags$div(class = "bm-topbar__title", "Select Team")
      ),
      div(
        class = "mode-topbar__right",
        actionButton("career_team_race", "Race", class = "bm-topbtn")
      )
    ),
    
    # Body
    div(
      class = "bm-career__body",
      div(
        class = "bm-panel bm-panel--right",
        # Server renders the checkbox list + stat preview here
        uiOutput("career_team_select_ui")
      )
    )
  )
}


career_ui <- function() {
  div(
    class = "mode-shell",
    div(
      class = "mode-topbar",
      div(
        class = "mode-topbar__left",
        actionButton("back_to_home_from_career", "Home", class = "bm-topbtn")
      ),
      div(
        class = "mode-topbar__center",
        uiOutput("career_week_banner")
      ),
      div(
        class = "mode-topbar__right",
        actionButton("career_save_btn", "Save", class = "bm-topbtn"),
        actionButton("career_advance_week_btn", "Advance Week", class = "bm-topbtn")
      )
    ),
    tabsetPanel(
      id = "career_tabs",
      tabPanel("HQ", h3("Career Mode HQ"), p("Placeholder: overview, inbox, goals, finances, etc.")),
      tabPanel(
        "My Team",
        div(
          class = "bm-panel bm-panel--right",

          uiOutput("myteam_team_header"),
          uiOutput("myteam_assignment_ui"),
          
          div(class = "bm-roster__grid",
              div(class = "bm-roster__col",
                  div(class = "bm-roster__title", "Men"),
                  DT::DTOutput("myteam_men")
              ),
              div(class = "bm-roster__col",
                  div(class = "bm-roster__title", "Women"),
                  DT::DTOutput("myteam_women")
              )
          )
        )
      ),
      tabPanel("Training", h3("Training"), p("Placeholder: training plans, fatigue, form.")),
      tabPanel(
        "Calendar", 
        div(
          class = "bm-career__body",
          # Left: venue list
          div(
            class = "bm-panel bm-panel--left",
            div(
              class = "bm-nation-list",
              tabsetPanel(
                id = "calendar_series",
                tabPanel("World Cup", uiOutput("calendar_venue_list_wc")),
                tabPanel("IBU Cup",   uiOutput("calendar_venue_list_ibu"))
              )
            )
          ),
          # Right: schedule for selected venue
          div(
            class = "bm-panel bm-panel--right",
            uiOutput("calendar_venue_header"),
            DT::DTOutput("calendar_venue_schedule")
          )
        )
      ),
      tabPanel(
        "Standings",
        div(
          class = "bm-panel bm-panel--right",
          tabsetPanel(
            id = "standings_series",
            tabPanel(
              "World Cup",
              tabsetPanel(
                id = "standings_gender_wc",
                tabPanel("Men",   DT::DTOutput("standings_wc_m")),
                tabPanel("Women", DT::DTOutput("standings_wc_w"))
              )
            ),
            tabPanel(
              "IBU Cup",
              tabsetPanel(
                id = "standings_gender_ibu",
                tabPanel("Men",   DT::DTOutput("standings_ibu_m")),
                tabPanel("Women", DT::DTOutput("standings_ibu_w"))
              )
            )
          )
        )
      ))
    )
}

biathlete_tab_ui <- function() {
  tabPanel(
    "Biathlete",
    tags$div(
      class = "mode-shell bm-bio",
      tags$div(
        class = "bm-bio__search",
        selectizeInput(
          "bio_search",
          "Search biathlete",
          choices = NULL,
          options = list(placeholder = "Type a name…")
        ),
        tags$div(
          class = "bm-bio__tip",
          "Tip: double-click an athlete in Startlist / Leaderboard to jump here."
        )
      ),
      tags$div(style = "height: 12px;"),
      uiOutput("biathlete_page")
    )
  )
}

career_race_ui <- function() {
  div(
    class = "mode-shell",
    div(
      class = "mode-topbar",
      div(
        class = "mode-topbar__left",
        # Optional: you can show nothing here or a small label
        tags$div(class = "bm-topbtn", "Career Race")
      ),
      div(
        class = "mode-topbar__right",
        actionButton("career_exit_race_btn", "Exit", class = "bm-topbtn")
      )
    ),
    tabsetPanel(
      id = "career_race_tabs",
      setup_tab_ui(),
      race_tab_ui(),
      biathlete_tab_ui()
    )
  )
}


