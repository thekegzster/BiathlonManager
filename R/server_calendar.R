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
  wc_stops  <- reactive(with_champs(career_state()$calendar, career_state()$calendar$world_cup_stops))
  ibu_stops <- reactive(with_champs(career_state()$calendar, career_state()$calendar$ibu_cup_stops))
  junior_stops <- reactive(career_state()$calendar$junior_stops)
  season    <- reactive(current_season(career_state()))

  # Selected round per series; remembered in the save
  selected_round <- function(key) reactive(as.integer(career_state()$ui[[key]] %||% 1L))
  selected_wc_round  <- selected_round("calendar_wc_round")
  selected_ibu_round <- selected_round("calendar_ibu_round")
  selected_junior_round <- selected_round("calendar_junior_round")

  select_round <- function(key, value) {
    st <- career_state()
    req(st)
    st$ui[[key]] <- as.integer(value)
    career_state(st)
  }
  observeEvent(input$calendar_pick_wc_round,  select_round("calendar_wc_round",  input$calendar_pick_wc_round))
  observeEvent(input$calendar_pick_ibu_round, select_round("calendar_ibu_round", input$calendar_pick_ibu_round))
  observeEvent(input$calendar_pick_junior_round, select_round("calendar_junior_round", input$calendar_pick_junior_round))

  # ---- Venue list UI builders (left side) ----
  build_venue_list_ui <- function(stops_df, selected_round, click_input_id) {
    if (is.null(stops_df) || !is.data.frame(stops_df) || nrow(stops_df) == 0) {
      return(div(
        style = "padding: 12px 6px;",
        div(style = "color:var(--text-dim); font-size:13px;", "No races")
      ))
    }

    div(
      class = "bm-nation-list",
      lapply(seq_len(nrow(stops_df)), function(i) {
        rr <- stops_df[i, , drop = FALSE]
        is_sel <- identical(as.integer(selected_round), as.integer(rr$round))

        champs <- rr$series == CHAMPS
        cls <- paste("bm-nation", if (is_sel) "is-selected" else "", if (champs) "bm-nation--champs")

        # Use venue country for flags (your app already uses CountryFlags/<CODE>.png)
        ctry <- rr$country %||% ""
        vnm  <- rr$name %||% ""
        rid  <- rr$round %||% i

        tags$button(
          type = "button",
          class = cls,
          onclick = sprintf(
            "Shiny.setInputValue('%s', %d, {priority: 'event'})",
            click_input_id, as.integer(rid)
          ),
          tags$div(
            class = "bm-nation__flagwrap",
            tags$img(
              src = paste0("CountryFlags/", ctry, ".png"),
              class = "bm-flag",
              onerror = "this.style.display='none';"
            )
          ),
          tags$div(
            class = "bm-nation__meta",
            tags$div(class = "bm-nation__code", event_name(rr, season()) %||% paste0("R", rid, "  •  ", ctry)),
            tags$div(class = "bm-nation__hint", vnm)
          )
        )
      })
    )
  }

  output$calendar_venue_list_wc <- renderUI({
    build_venue_list_ui(
      stops_df = wc_stops(),
      selected_round = selected_wc_round(),
      click_input_id = "calendar_pick_wc_round"
    )
  })

  output$calendar_venue_list_ibu <- renderUI({
    build_venue_list_ui(
      stops_df = ibu_stops(),
      selected_round = selected_ibu_round(),
      click_input_id = "calendar_pick_ibu_round"
    )
  })

  output$calendar_venue_list_junior <- renderUI({
    build_venue_list_ui(
      stops_df = junior_stops(),
      selected_round = selected_junior_round(),
      click_input_id = "calendar_pick_junior_round"
    )
  })

  # Keep venue lists alive even when the calendar tab isn't the active career tab
  outputOptions(output, "calendar_venue_list_wc",  suspendWhenHidden = FALSE)
  outputOptions(output, "calendar_venue_list_ibu", suspendWhenHidden = FALSE)

  active_series <- reactive(input$calendar_series %||% "World Cup")

  active_stop <- reactive({
    stops <- req(switch(active_series(), "World Cup" = wc_stops(), "IBU Cup" = ibu_stops(), junior_stops()))
    round <- switch(active_series(), "World Cup" = selected_wc_round(), "IBU Cup" = selected_ibu_round(), selected_junior_round())
    stops[stops$round == round, , drop = FALSE]
  })

  # ---- Right-side header ----
  output$calendar_venue_header <- renderUI({
    rr <- active_stop()
    req(nrow(rr) == 1)

    vnm    <- rr$name %||% ""
    ctry   <- rr$country %||% ""

    div(
      class = "calendar-venue-header",
      div(
        class = "calendar-venue-header__flag",
        tags$img(
          src = paste0("CountryFlags/", ctry, ".png"),
          class = "bm-flag",
          style = "width:28px; height:auto; border-radius:2px;",
          onerror = "this.style.display='none';"
        )
      ),
      div(
        class = "calendar-venue-header__meta",
        div(class = "calendar-venue-header__series", event_title(rr, season())),
        div(class = "calendar-venue-header__name", paste0(vnm, ", ", ctry))
      )
    )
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
