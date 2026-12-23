QUICK_RACE_TYPES <- c("IN", "SI", "SP", "PU", "SPPU", "MS", "M6", "RL")

# `team` is the player's quick race team; NULL in career mode.
setup_tab_ui <- function(team = NULL) {
  race_types <- setNames(QUICK_RACE_TYPES, RACE_LABELS[QUICK_RACE_TYPES])

  # A relay needs four athletes
  if (!is.null(team) && sum(combined_df$gender == team$gender & combined_df$nation == team$nation) < 4) {
    race_types <- race_types[race_types != "RL"]
  }

  tabPanel(
    "Setup",
    div(
      class = "setup-shell",

      # Left sidebar: race controls
      div(
        class = "setup-sidebar-panel",

        # In career mode the calendar decides the race
        uiOutput("career_race_summary"),

        conditionalPanel(
          condition = "output.is_career_race_mode != true",
          if (!is.null(team)) {
            div(
              class = "setup-team",
              HTML(flag_img(team$nation, height = 22)),
              div(class = "setup-team__name", team_name(team$gender, team$nation)),
              actionButton("change_team", "Change", class = "bm-btn bm-btn--sm")
            )
          },

          tags$h4("Race Type"),
          selectInput("race_type", NULL,
            choices = race_types, selected = DEFAULT_RACE_TYPE
          ),

          tags$h4("Venue"),
          selectInput(
            "venue_id", NULL,
            choices  = setNames(
              venue_details$venue_id,
              paste0(venue_details$name, "  (", venue_details$country, ")")
            ),
            selected = "OST"
          )
        ),

        actionButton("go", "GO →", class = "bm-btn bm-btn--primary", style = "width:100%;"),

        tags$hr(),

        uiOutput("my_team")
      ),

      # Right main: startlist
      div(
        class = "setup-main-panel",

        div(
          class = "startlist-bar",
          tags$h4("Startlist"),
          conditionalPanel(
            condition = "output.is_career_race_mode != true",
            class = "startlist-bar__tools",
            uiOutput("add_athlete_ui"),
            actionButton("regen_startlist", "New Field", class = "bm-btn bm-btn--sm")
          )
        ),
        uiOutput("startlist_cards")
      )
    )
  )
}
