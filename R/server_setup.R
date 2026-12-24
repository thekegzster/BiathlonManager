# Setup tab: build the startlist and start the race.

# A relay startlist: one card per team, three to a row like the start grid.
relay_startlist_cards <- function(roster, ratings, own_nation, career = FALSE) {
  cards <- map(split(seq_len(nrow(roster)), roster$team_order), function(rows) {
    nation <- roster$nation[rows[1]]
    tags$div(
      class = paste("relay-card", if (nation == own_nation) "is-own"),
      tags$div(
        class = "relay-card__head",
        tags$span(class = "relay-card__bib", roster$team_order[rows[1]]),
        HTML(flag_img(nation, height = 40)),
        tags$span(class = "relay-card__nation", nation)
      ),
      map(rows[order(roster$leg[rows])], function(i) {
        tags$div(
          class = "relay-card__athlete", `data-name` = roster$fullName[i],
          ondblclick = "Shiny.setInputValue('open_biathlete', this.dataset.name, {priority: 'event'})",
          tags$span(class = "relay-card__leg", roster$leg[i]),
          tags$span(class = "relay-card__name", roster$fullName[i],
                    if (career) tagList(form_arrow(ratings$form[i]), setback_chip(ratings$setback[[i]]))),
          tags$span(class = "relay-card__ovr", round(ratings$overall_rating[i]))
        )
      })
    )
  })
  tags$div(class = "bm-startlist-cards relay-grid", unname(cards))
}

server_setup <- function(input, output, session, race, race_ctx, race_athletes, career_state) {

  is_career_race <- reactive(identical(session$userData$get_mode(), "career_race"))
  output$is_career_race_mode <- reactive(is_career_race())
  outputOptions(output, "is_career_race_mode", suspendWhenHidden = FALSE)

  # Everyone eligible for the selected gender ("X" = mixed)
  field_df <- reactive({
    g <- race_ctx()$gender
    if (g == "X") race_athletes() else filter(race_athletes(), gender == g)
  })

  # In career mode the race is fixed by the calendar, so describe it instead of
  # showing the pickers.
  output$career_race_summary <- renderUI({
    req(is_career_race())
    ctx   <- race_ctx()
    venue <- venue_info(ctx$venue_id)
    tagList(
      tags$h4("Race"),
      div(race_title(ctx$race_type, ctx$gender)),
      tags$h4("Venue"),
      div(HTML(flag_img(venue$country, height = 14)), venue$name)
    )
  })

  # ---- Startlist cards ----
  output$startlist_cards <- renderUI({
    roster <- race$roster()
    if (nrow(roster) == 0) {
      return(tags$div(class = "bm-empty", "The startlist is empty."))
    }

    career  <- is_career_race()
    ratings <- race_athletes()[match(roster$fullName, race_athletes()$fullName), ]
    is_team <- "leg" %in% names(roster)
    nation  <- race_ctx()$nation
    pill    <- function(label, value) {
      tags$span(class = "bm-pill", paste(label, coalesce(as.character(round(value)), "--")))
    }

    if (is_team) return(relay_startlist_cards(roster, ratings, nation, career))

    seed    <- race$sprint_seed()
    gaps    <- if (!is.null(seed)) {
      behind <- seed$race_seconds[match(roster$fullName, seed$fullName)] - min(seed$race_seconds)
      format_gap(roster$order, behind)
    }

    cards <- lapply(seq_len(nrow(roster)), function(i) {
      name <- roster$fullName[i]
      tags$div(
        class = paste0("bm-athrow", if (roster$nation[i] == nation) " is-highlight"),
        `data-name` = name,
        ondblclick  = "Shiny.setInputValue('open_biathlete', this.dataset.name, {priority: 'event'})",
        tags$div(
          class = "bm-athrow__left",
          tags$div(class = "bm-athrow__flag", HTML(flag_img(roster$nation[i], height = 18))),
          tags$div(
            class = "bm-athrow__namewrap",
            tags$div(class = "bm-athrow__name", name,
                     if (career) tagList(form_arrow(ratings$form[i]), setback_chip(ratings$setback[[i]]))),
            tags$div(class = "bm-athrow__sub", roster$nation[i])
          )
        ),
        tags$div(
          class = "bm-athrow__right",
          if (!is.null(gaps)) tags$span(class = "bm-pill", gaps[i]),
          tags$span(class = "bm-pill bm-pill--bib",
                    paste0("#", roster$order[i])),
          tags$span(class = "bm-pill bm-pill--ovr", paste("OVR", round(ratings$overall_rating[i]))),
          pill("Ski", ratings$ski_rating[i]),
          pill("Acc", ratings$shoot_accuracy_rating[i]),
          pill("Spd", ratings$shoot_speed_rating[i]),
          if (!career) tags$button(
            class = "bm-athrow__remove", type = "button", title = "Remove from startlist",
            onclick = "Shiny.setInputValue('remove_athlete', this.closest('.bm-athrow').dataset.name, {priority: 'event'})",
            "\u00d7"
          )
        )
      )
    })
    tags$div(class = "bm-startlist-cards", cards)
  })

  output$setup_team_name <- renderText({
    ctx <- race_ctx()
    if (ctx$gender == "X") ctx$nation else team_name(ctx$gender, ctx$nation)
  })

  # ---- My team: click athletes in and out of a quick race ----
  max_picks <- function(ctx) {
    if (is_team_race(ctx$race_type)) return(sum(relay_legs(ctx$race_type, ctx$gender)))
    spots <- nation_spots(ctx$nation, ctx$gender)  # only used in quick races
    if (spots == 0) IBU_SPOTS else max(2L, spots)
  }

  output$my_team <- renderUI({
    ctx    <- race_ctx()
    roster <- race$roster()
    career <- is_career_race()
    squad  <- field_df() |> filter(nation == ctx$nation) |> arrange(desc(overall_rating), fullName)
    if (career) squad <- filter(squad, fullName %in% roster$fullName)
    start  <- match(squad$fullName, roster$fullName)
    mixed  <- ctx$gender == "X"
    # In a mixed relay each gender has its own places
    places <- if (mixed) relay_legs(ctx$race_type) else setNames(max_picks(ctx), ctx$gender)
    taken  <- map_int(set_names(names(places)), \(g) sum(!is.na(start) & squad$gender == g))
    full   <- taken >= places
    number <- if ("leg" %in% names(roster)) roster$leg else roster$order

    tagList(
      div(class = "pick-head", tags$h4("My Team"),
          if (!career) tags$span(paste(sum(!is.na(start)), "/", min(max_picks(ctx), nrow(squad))))),
      map(names(places), function(g) {
        button <- function(i) {
          picked <- !is.na(start[i])
          tags$button(
            type = "button", class = paste("pick", if (picked) "is-picked"),
            `data-name` = squad$fullName[i], disabled = if (career || (full[[g]] && !picked)) NA,
            onclick = "Shiny.setInputValue('pick_athlete', this.dataset.name, {priority: 'event'})",
            tags$span(class = "pick__no", if (picked) number[start[i]]),
            tags$span(class = "pick__name", squad$fullName[i]),
            tags$span(class = "pick__ovr", round(squad$overall_rating[i]))
          )
        }
        rows  <- which(squad$gender == g)
        # A relay team stands on top in running order, to be dragged around
        relay <- is_team_race(ctx$race_type)
        team  <- if (relay) rows[!is.na(start[rows])]
        team  <- team[order(start[team])]
        tagList(
          if (mixed) div(class = "pick-group", if (g == "W") "Women" else "Men"),
          if (relay) div(class = if (career) "pick-team" else "pick-team pick-order", map(team, button)),
          map(setdiff(rows, team), button)
        )
      })
    )
  })

  # ---- Building the startlist (quick race only) ----
  # `others`: opponents to keep; NULL draws a new field
  build_startlist <- function(others = NULL) {
    team  <- race$team()
    # "Sprint & Pursuit" always begins with the sprint
    type  <- if (input$race_type == "SPPU") "SP" else input$race_type
    start <- quick_startlist(type, quick_gender(type, team), team$nation, input$venue_id, race$picks(), others)
    load_race(race, NULL)
    race$sprint_seed(start$seed)
    race$roster(start$roster)
  }

  own_starters <- function() {
    roster <- race$roster()
    roster$fullName[roster$nation == race$team()$nation]
  }

  # Every race type has its own field and start order
  observeEvent(input$race_type, {
    req(!is_career_race())
    picks <- race$picks()
    if (!is.null(picks)) {
      g      <- quick_gender(input$race_type, race$team())
      gender <- combined_df$gender[match(picks, combined_df$fullName)]
      if (is_team_race(input$race_type)) {
        # Keep the picks if they fill a relay team, otherwise choose one
        team  <- imap(relay_legs(input$race_type, g), \(n, x) head(picks[gender == x], n))
        picks <- if (all(lengths(team) == relay_legs(input$race_type, g))) unlist(team, use.names = FALSE)
      } else {
        # Back from a mixed relay: only their own gender can start
        picks <- picks[gender == g]
      }
      race$picks(if (length(picks)) picks)
    }
    build_startlist()
  })
  observeEvent(input$regen_startlist, build_startlist())

  toggle_athlete <- function(name) {
    current <- own_starters()
    size    <- max_picks(race_ctx())
    picks   <- if (name %in% current) setdiff(current, name) else head(c(current, name), size)
    race$picks(picks)
    build_startlist(others = race$roster())
  }
  observeEvent(input$relay_order, {
    order <- as.character(unlist(input$relay_order))
    req(!is_career_race(), is_team_race(race_ctx()$race_type), setequal(order, own_starters()))
    race$picks(order)
    build_startlist(others = race$roster())
  })
  observeEvent(input$pick_athlete, toggle_athlete(input$pick_athlete))

  observeEvent(input$remove_athlete, {
    name <- input$remove_athlete
    if (name %in% own_starters()) return(toggle_athlete(name))
    race$roster(race$roster() |> filter(fullName != name) |> mutate(order = row_number()))
  })

  # Picking an opponent adds them straight away; in a full field they replace the
  # last opponent.
  output$add_athlete_ui <- renderUI({
    req(!is_team_race(race_ctx()$race_type))
    choices <- field_df() |>
      filter(nation != race_ctx()$nation, !fullName %in% race$roster()$fullName) |>
      arrange(nation, fullName)
    selectizeInput(
      "add_athlete", NULL, width = "260px",
      choices = c("", setNames(choices$fullName, paste(choices$nation, choices$fullName))),
      options = list(placeholder = "Add an opponent")
    )
  })
  observeEvent(input$add_athlete, {
    athlete <- filter(field_df(), fullName == input$add_athlete) |> select(fullName, nation, gender)
    req(nrow(athlete) == 1, !athlete$fullName %in% race$roster()$fullName)
    roster <- race$roster()
    places <- if (race_ctx()$race_type == "PU") 60 else field_cap_for(race_ctx()$race_type)
    if (nrow(roster) >= places) {
      roster <- roster[-max(which(roster$nation != race$team()$nation)), ]
    }
    # Keep the player's starters as they are
    race$picks(own_starters())
    build_startlist(others = bind_rows(roster, athlete))
  })

  # ---- GO ----
  observeEvent(input$go, {
    ctx    <- race_ctx()
    roster <- race$roster()
    req(nrow(roster) > 0)

    if (!is_career_race()) {
      n_own  <- sum(roster$nation == ctx$nation)
      needed <- if (is_team_race(ctx$race_type)) max_picks(ctx) else 1
      if (n_own < needed) {
        showNotification(if (needed > 1) paste("Pick", needed, "athletes for the relay.") else "Pick at least one athlete.",
                         type = "warning", duration = 3)
        return()
      }
    }

    if (is_career_race()) {
      field <- apply_training_to_field(field_df(), career_state())
    } else {
      field <- field_df()
      if (input$race_type == "SPPU") {
        race$sprint_seed(NULL)
        ctx$race_type <- "SP"
      }
    }

    load_race(race, run_race(apply_venue_to_field(field, ctx$venue_id), ctx$race_type,
                             roster, race$sprint_seed(), coached = ctx$nation,
                             skis = if (is_career_race()) team_skis(career_state(), ctx) else list(nation = ctx$nation, fleet = quick_fleet())))
    tabs <- if (is_career_race()) "career_race_tabs" else "new_game_tabs"
    updateTabsetPanel(session, tabs, selected = "Race")
  })
}
