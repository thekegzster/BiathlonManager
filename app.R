library(shiny)

source("R/globals.R")

server <- function(input, output, session) {
  
  # ---- App mode / UI switching ----
  server_shell(input, output, session)
  
  # ---- Shared reactive state ----
  field_events     <- reactiveVal(NULL)
  startlist_roster <- reactiveVal(tibble())
  sim_time         <- reactiveVal(0)
  running          <- reactiveVal(FALSE)
  results_shown    <- reactiveVal(FALSE)
  
  #For Sprint & Pursuit
  race_phase       <- reactiveVal("SINGLE")
  sprint_results   <- reactiveVal(NULL)
  
  # ---- Setup tab logic ----
  server_setup(
    input, output, session,
    field_events     = field_events,
    startlist_roster = startlist_roster,
    sim_time         = sim_time,
    running          = running,
    results_shown    = results_shown,
    race_phase       = race_phase,
    sprint_results   = sprint_results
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
    sprint_results   = sprint_results
  )
}

shinyApp(ui, server)
