# The Scouting tab (R/scouting.R has the rules)
server_scouting <- function(input, output, session, career_state) {
  region   <- reactiveVal(NULL)
  prospect <- reactiveVal(NULL)
  race     <- reactiveVal(1)  # of the region, latest first

  # Another career, another country
  career <- reactiveVal(NULL)
  observe(career(career_state()$meta$save_name))
  observeEvent(career(), { region(NULL); prospect(NULL) })

  change <- function(st) {
    career_state(st)
    session$userData$request_career_save()
  }

  # Start with a region that has a race this week
  shown_region <- reactive({
    s <- req(career_state()$scouting)
    region() %||% names(s$events)[1]
  })

  output$scout_map   <- renderUI(scout_map_ui(req(career_state()), shown_region()))
  output$scout_list  <- renderUI(tagList(skier_ui(req(career_state())), shortlist_ui(career_state())))
  output$scout_panel <- renderUI({
    st <- req(career_state())
    if (!is.null(prospect()) && prospect() %in% st$scouting$prospects$fullName) prospect_panel(st, prospect())
    else region_panel(st, shown_region(), race())
  })

  observeEvent(input$scout_region, {
    region(input$scout_region)
    prospect(NULL)
    race(1)
  })
  observeEvent(input$scout_race, race(as.numeric(input$scout_race)))
  observeEvent(input$scout_back, prospect(NULL))
  observeEvent(input$scout_prospect, prospect(input$scout_prospect))
  observeEvent(input$scout_go, {
    race(1)
    change(watch_race(req(career_state()), input$scout_go))
  })
  observeEvent(input$scout_star, {
    st <- req(career_state())
    req(input$scout_star %in% st$scouting$prospects$fullName)
    st$scouting$starred <- toggle(st$scouting$starred, input$scout_star)
    change(st)
  })
  observeEvent(input$skier_ask, change(ask_skier(req(career_state()))))
  observeEvent(input$scout_tryout, change(hold_tryout(req(career_state()), input$scout_tryout)))
}
