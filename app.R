library(shiny)

source("R/globals.R")

server <- function(input, output, session) {
  
  # ---- Shared reactive state ----
  field_events     <- reactiveVal(NULL)
  startlist_roster <- reactiveVal(tibble())
  sim_time         <- reactiveVal(0)
  running          <- reactiveVal(FALSE)
  results_shown    <- reactiveVal(FALSE)
  current_athlete <- reactiveVal("")
  
  #For Sprint & Pursuit
  race_phase       <- reactiveVal("SINGLE")
  sprint_results   <- reactiveVal(NULL)
  
  # ---- Reset function for New Game race state ----
  reset_new_game <- function() {
    field_events(NULL)
    startlist_roster(tibble())
    sim_time(0)
    running(FALSE)
    results_shown(FALSE)
    
    race_phase("SINGLE")
    sprint_results(NULL)
    
    updateTabsetPanel(session, "new_game_tabs", selected = "Setup")
  }
  
  # ---- App mode / UI switching ----
  server_shell(input, output, session, reset_new_game = reset_new_game)
  
  req(exists("career_state", inherits = TRUE))
  req(exists("career_selected_nation", inherits = TRUE))
  
  session$userData$career_state <- career_state
  
  # ---- Career: Overall ----
  server_career(input, output, session, career_state = career_state)
  
  # ---- Career: My Team tab ----
  server_myTeam(input, output, session, career_state = career_state, 
                nation_scores = nation_scores, selected_nat = career_selected_nation)
  
  # ---- Career: Calendar tab ----
  server_calendar(input, output, session, career_state = career_state)
  
  # ---- Career: Standings tab ----
  server_standings(input, output, session, career_state)

  # ---- Career: Training tab ----
  server_training(input, output, session, career_state = career_state)
  
  # ---- Setup tab logic ----
  server_setup(
    input, output, session,
    field_events      = field_events,
    startlist_roster  = startlist_roster,
    sim_time          = sim_time,
    running           = running,
    results_shown     = results_shown,
    race_phase        = race_phase,
    sprint_results    = sprint_results,
    current_biathlete = current_athlete,
    career_state      = career_state
  )
  
  # ---- Race tab logic ----
  server_race(
    input, output, session,
    field_df         = field_df,
    field_events     = field_events,
    startlist_roster = startlist_roster,
    sim_time         = sim_time,
    running          = running,
    results_shown    = results_shown,
    race_phase       = race_phase,
    sprint_results   = sprint_results,
    current_biathlete = current_athlete
  )
  
  # --- Biathlete Page ---
  server_biathlete_page(
    input, output, session,
    combined_df = combined_df,
    current_biathlete = current_athlete
  )
}

shinyApp(ui, server)
