# Career "My Team" tab: the four squads (R/squads.R).

server_myTeam <- function(input, output, session, career_state) {

  # Only the parts of the save shown here, so unrelated changes don't redraw the squads
  roster   <- reactiveVal(NULL)
  athletes <- reactiveVal(NULL)
  observe({
    roster(career_state()$roster)
    st <- career_state()
    athletes(if (nzchar(norm_code(st$roster$nation))) current_athletes(own_athletes(st), st))
  })

  # The squads the browser shows, by gender. Dragging changes them there first, so the
  # lists are only redrawn when the save differs from them. Redrawing after every drag
  # would send the squads back again, and two quick drags could go on like that forever.
  # Every drawing has a number, part of its input names, so nothing is heard from old ones.
  shown   <- list()
  redraw  <- reactiveVal(0L)
  drawing <- reactiveVal(0L)
  list_ids <- function(g) paste0("myteam_", tolower(g), "_", drawing(), "_", names(SQUADS))
  same_squads <- function(a, b) all(map_lgl(names(SQUADS), \(k) setequal(a[[k]], b[[k]])))
  observe({
    squads <- req(roster())$assignments
    if (length(shown) > 0 && !all(map_lgl(c("M", "W"), \(g) same_squads(squads[[g]], shown[[g]])))) {
      isolate(redraw(redraw() + 1L))
    }
  })

  my_team_df <- reactive({
    req(athletes()) |>
      mutate(across(c(overall_rating, ski_rating, shoot_accuracy_rating), round))
  })
  # Sorted by what the player knows
  known   <- function(a) known_rating(isolate(career_state()), a$fullName, a$overall_rating)
  my_team <- function(g) my_team_df() |> filter(gender == g) |> arrange(desc(known(pick(fullName, overall_rating))))

  save_squads <- function(g, wanted) {
    st      <- career_state()
    squads  <- arrange_squads(wanted, mutate(my_team(g), overall_rating = known(pick(fullName, overall_rating))), own_places_in(st, g))
    changed <- !identical(squads, st$roster$assignments[[g]])
    if (changed) {
      st$roster$assignments[[g]] <- squads
      career_state(st)
      session$userData$request_career_save()
    }
    squads
  }

  # Make sure every athlete is in a squad; a new career starts with the best
  # athletes in the World Cup
  observe({
    req(my_team_df())
    for (g in c("M", "W")) {
      current <- isolate(career_state())$roster$assignments[[g]]
      if (length(unlist(current)) == 0) current <- list(wc = my_team(g)$fullName)
      isolate(save_squads(g, current))
    }
  })

  squad_column <- function(g, title) {
    df     <- my_team(g)
    cards  <- setNames(lapply(seq_len(nrow(df)), function(i) athlete_card(isolate(career_state()), df[i, ])), df$fullName)
    squads <- isolate(roster())$assignments[[g]]
    shown[[g]] <<- squads
    prefix <- paste0("myteam_", tolower(g))
    ids    <- isolate(list_ids(g))
    heading <- function(key) HTML(SQUADS[[key]], as.character(uiOutput(paste(prefix, "n", key, sep = "_"), inline = TRUE)))

    tags$div(
      class = "mt-assign__col",
      tags$div(
        class = "mt-assign__col-header",
        tags$div(class = "mt-assign__col-title", title)
      ),
      sortable::bucket_list(
        header = NULL, group_name = prefix, orientation = "horizontal", class = "mt-bucket",
        sortable::add_rank_list(heading("wc"), cards[squads$wc], ids[1]),
        sortable::add_rank_list(heading("ibu"), cards[squads$ibu], ids[2]),
        sortable::add_rank_list(heading("junior"), cards[squads$junior], ids[3]),
        sortable::add_rank_list(heading("practice"), cards[squads$practice], ids[4])
      )
    )
  }

  # Places taken in every squad, in its heading
  pwalk(expand_grid(g = c("M", "W"), key = names(SQUADS)), function(g, key) {
    output[[paste("myteam", tolower(g), "n", key, sep = "_")]] <- renderUI({
      n      <- length(req(roster())$assignments[[g]][[key]])
      places <- own_places_in(isolate(career_state()), g)[[key]]
      tags$span(class = paste("mt-count", if (n > places) "is-over"), if (is.finite(places)) paste(n, "/", places) else n)
    })
  })

  output$myteam_assignment_ui <- renderUI({
    redraw()
    req(my_team_df())
    isolate(drawing(drawing() + 1L))
    tags$div(
      class = "mt-assign",
      tags$div(class = "mt-assign__grid", squad_column("M", "Men"), squad_column("W", "Women"))
    )
  })

  # Coming back to the tab must not show the squads from before the last drags
  session$userData$redraw_my_team <- function() isolate(redraw(redraw() + 1L))

  walk(c("M", "W"), function(g) {
    lists <- reactive({
      setNames(lapply(list_ids(g), \(id) as.character(input[[id]])), names(SQUADS))
    })
    observeEvent(lists(), {
      # The four lists arrive one by one: wait until everyone is in exactly one of them
      req(identical(sort(unlist(lists(), use.names = FALSE)), sort(unlist(shown[[g]], use.names = FALSE))))
      before <- shown[[g]]
      shown[[g]] <<- lists()
      young  <- my_team(g)$fullName[is_junior(my_team(g)$age)]
      squads <- save_squads(g, drop_card(before, lists(), own_places_in(career_state(), g), young))
      # Someone changed places with them, or they can't go there: show that
      if (!same_squads(squads, lists())) redraw(redraw() + 1L)
    }, ignoreInit = TRUE)
  })

  # A click opens the athlete's page, the "i" a quick look
  observeEvent(input$mt_athlete, session$userData$go_biathlete(input$mt_athlete))
  output$mt_peek <- renderUI({
    st   <- req(career_state())
    name <- req(input$mt_peek_name)
    a    <- filter(req(athletes()), fullName == name)
    if (nrow(a) == 1) athlete_peek(st, a)
  })
  outputOptions(output, "mt_peek", suspendWhenHidden = FALSE)
}
