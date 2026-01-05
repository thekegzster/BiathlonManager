library(shiny)

source("R/globals.R")

server <- function(input, output, session) {
  
  # ---- Shared reactive state (created ONCE) ----
  field_events     <- reactiveVal(NULL)
  startlist_roster <- reactiveVal(tibble())
  sim_time         <- reactiveVal(0)
  running          <- reactiveVal(FALSE)
  results_shown    <- reactiveVal(FALSE)
  
  # ---- Setup tab logic ----
  server_setup(
    input, output, session,
    field_events     = field_events,
    startlist_roster = startlist_roster,
    sim_time         = sim_time,
    running          = running,
    results_shown    = results_shown
  )
  
  # ---- Race tab logic (THIS is the call you asked about) ----
  server_race(
    input, output, session,
    field_events     = field_events,
    startlist_roster = startlist_roster,
    sim_time         = sim_time,
    running          = running,
    results_shown    = results_shown
  )
}

shinyApp(ui, server)
