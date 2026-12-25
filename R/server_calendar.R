# "Men's 10km Sprint"
calendar_race_name <- function(race_type, gender) {
  if (gender == "X") return(race_label(race_type))
  fmt <- getRaceDetails(race_type)
  km  <- paste0(if (race_type == "RL") "4 \u00d7 ", round(fmt$ski_km[[gender]] * fmt$ski_laps, 1), "km")
  paste(if (gender == "M") "Men's" else "Women's", km, race_label(race_type))
}

# The best placed of `among` in a finished race: an athlete, or a nation in a relay.
# `place` shows where they came instead of their flag.
calendar_finisher <- function(results, among, place = FALSE) {
  rank <- ifelse(among, results$rank, NA)
  if (all(is.na(rank))) return(span(class = "cal-race__who", "\u2013"))
  i <- which.min(rank)
  span(
    class = "cal-race__who",
    if (place) tags$b(class = paste("cal-race__place", medal_class(rank[i], "is-")), ordinal(rank[i]))
    else HTML(flag_img(results$nation[i], height = 13)),
    span(class = "cal-race__person", results[["fullName"]][i] %||% results$nation[i])
  )
}

server_calendar <- function(input, output, session, career_state) {

  # Title of the pre-race team select screen
  output$career_team_select_race_label <- renderUI({
    cr <- career_state()$calendar$current_race
    if (is.null(cr)) return(tags$span("Select Team"))
    tags$span(paste0(venue_info(cr$venue_id)$name, "  \u2014  ",
                     race_title(cr$race_type, cr$gender)))
  })

  # Generate the season the first time a career is opened
  observe({
    st <- career_state()
    req(st)
    st2 <- ensure_goals(ensure_calendar_in_state(st))
    if (!identical(st, st2)) {
      career_state(st2)
      session$userData$request_career_save()
    }
  })

  # The championships appear in both lists, between the rounds before and after them
  with_champs <- function(calendar, stops) {
    if (is.null(stops)) return(NULL)
    if (is.null(calendar$championships)) return(stops)
    stops <- rbind(stops, calendar$championships[names(stops)])
    stops[order(ifelse(stops$round == CHAMPS_ROUND, champs_after(calendar) + 0.5, stops$round)), ]
  }
  active_series <- reactive(input$calendar_series %||% "World Cup")
  stops <- reactive({
    calendar <- req(career_state())$calendar
    switch(active_series(), "World Cup" = with_champs(calendar, calendar$world_cup_stops), "IBU Cup" = with_champs(calendar, calendar$ibu_cup_stops), calendar$junior_stops)
  })
  season <- reactive(current_season(career_state()))

  # The chosen round of a series; remembered in the save
  round_key <- function() c("World Cup" = "calendar_wc_round", "IBU Cup" = "calendar_ibu_round", "Junior Cup" = "calendar_junior_round")[[active_series()]]
  round     <- reactive(as.integer(career_state()$ui[[round_key()]] %||% 1L))
  observeEvent(input$calendar_pick, {
    st <- req(career_state())
    req(input$calendar_pick %in% stops()$round)
    st$ui[[round_key()]] <- as.integer(input$calendar_pick)
    career_state(st)
  })
  active_stop <- reactive({
    stops <- req(stops())
    stops[stops$round == round(), , drop = FALSE]
  })

  # The stops of the season in order. The globe is drawn from these buttons.
  output$calendar_stops <- renderUI({
    stops <- req(stops())
    st    <- career_state()
    races <- st$calendar$race_calendar
    week  <- st$time$week %||% 0L
    place <- venue_details[match(stops$venue_id, venue_details$venue_id), ]
    champs <- stops$series == CHAMPS
    names  <- if_else(champs, paste0(champs_name(season()), ", ", stops$name), stops$name)
    label  <- if_else(champs, "\u2605", as.character(cumsum(!champs)))
    div(class = "globe-stops", `data-series` = paste(active_series(), season()), lapply(seq_len(nrow(stops)), function(i) {
      weeks <- races$week[races$series == stops$series[i] & races$round == stops$round[i]]
      here  <- stops$round[i] == round()
      tags$button(
        type = "button", title = names[i], `aria-label` = names[i], `aria-pressed` = if (here) "true" else "false",
        class = paste(c("globe-stop", if (here) "is-picked", if (champs[i]) "is-champs", if (all(weeks < week)) "is-done" else if (any(weeks == week)) "is-now"), collapse = " "),
        `data-round` = stops$round[i], `data-lon` = place$lon[i], `data-lat` = place$lat[i], `data-country` = stops$country[i], `data-name` = names[i],
        onclick = "Shiny.setInputValue('calendar_pick', +this.dataset.round, {priority: 'event'})", label[i]
      )
    }))
  })

  # ---- The panel ----
  output$calendar_venue_header <- renderUI({
    rr <- active_stop()
    req(nrow(rr) == 1)

    weeks <- with(career_state()$calendar$race_calendar, week[series == rr$series & round == as.integer(rr$round)])
    div(class = "globe-panel__head",
        HTML(flag_img(rr$country, height = 34)),
        div(tags$h2(rr$name), div(class = "globe-panel__sub", event_title(rr, season()), span(paste(if (n_distinct(weeks) > 1) "Weeks" else "Week", paste(unique(range(weeks)), collapse = "\u2013"))))))
  })

  # ---- Races of the round: who won and the player's best, once they're run ----
  output$calendar_venue_schedule <- renderUI({
    stop_row <- active_stop()
    req(nrow(stop_row) == 1)

    st     <- career_state()
    nation <- norm_code(st$roster$nation)
    races  <- st$calendar$race_calendar |>
      filter(series == stop_row$series, round == as.integer(stop_row$round))
    results <- map(seq_len(nrow(races)), \(i) st$history$results[[race_key(race_info(races[i, ]))]])

    # Only the next race of the current week can be started
    ready   <- pending_races(st, stop_row$series, st$time$week)
    next_no <- ready$race_no[ready$round == as.integer(stop_row$round)][1]

    tagList(
      if (length(compact(results))) div(
        class = "cal-race cal-race--head", span(), span("Winner"), span("Your best")
      ),
      lapply(seq_len(nrow(races)), function(i) {
        name <- span(class = "cal-race__name", calendar_race_name(races$race_type[i], races$gender[i]))
        if (!is.null(results[[i]])) {
          hq_button("hq_race", race_key(race_info(races[i, ])), "cal-race is-run", name,
                    calendar_finisher(results[[i]], TRUE), calendar_finisher(results[[i]], norm_code(results[[i]]$nation) == nation, place = TRUE))
        } else {
          div(class = "cal-race", name, if (races$race_no[i] %in% next_no) tags$button(
            type = "button", class = "bm-btn bm-btn--race", "Race",
            onclick = "Shiny.setInputValue('calendar_race_go', Date.now(), {priority: 'event'})"
          ))
        }
      })
    )
  })

  observeEvent(input$calendar_race_go, {
    races <- pending_races(career_state(), active_stop()$series, career_state()$time$week)
    req(nrow(races) > 0)
    session$userData$launch_career_race(race_info(races[1, ]))
  })
}
