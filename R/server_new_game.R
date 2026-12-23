# Quick race, step 1: choose the team (gender + nation) you play as.
server_new_game <- function(input, output, session, race) {

  gender <- reactiveVal(NULL)
  nation <- reactiveVal(NULL)

  # Everyone the player would manage, best first
  squad <- reactive({
    combined_df |>
      filter(gender == !!gender(), nation == !!nation()) |>
      arrange(desc(overall_rating), fullName)
  })

  observeEvent(input$team_gender_pick, {
    g <- input$team_gender_pick
    gender(g)
    # Not every nation has both a men's and a women's team
    has_team <- any(combined_df$gender == g & combined_df$nation == nation() %||% "")
    if (!has_team) nation(NULL)
  })
  observeEvent(input$team_nation_pick, nation(input$team_nation_pick))

  output$team_gender_buttons <- renderUI({
    lapply(c("M", "W"), function(g) {
      tags$button(
        type = "button", class = paste("bm-gender", if (identical(gender(), g)) "is-selected"),
        onclick = sprintf("Shiny.setInputValue('team_gender_pick', '%s', {priority: 'event'})", g),
        if (g == "M") "Men" else "Women"
      )
    })
  })

  output$team_nation_list <- renderUI({
    if (is.null(gender())) return(tags$div(class = "bm-empty", "Choose men or women first"))
    nations <- unique(combined_df$nation[combined_df$gender == gender()])
    nation_buttons(nations, "team_nation_pick", isolate(nation()))
  })

  output$team_squad <- renderUI({
    if (is.null(gender()) || is.null(nation())) {
      return(tags$div(class = "bm-empty bm-empty--right",
                      tags$div(class = "bm-h2", "Pick a gender and a nation to see your athletes")))
    }
    tagList(
      tags$div(
        class = "bm-squad__header",
        HTML(flag_img(nation(), height = 28)),
        tags$div(class = "bm-h2", team_name(gender(), nation())),
        if (nation_spots(nation(), gender()) == 0) tags$span(class = "bm-pill", "IBU Cup"),
        tags$div(class = "bm-squad__count", paste(nrow(squad()), if (nrow(squad()) == 1) "athlete" else "athletes"))
      ),
      tags$div(class = "bm-squad", pmap(squad(), squad_card))
    )
  })

  output$team_continue_ui <- renderUI({
    ready <- !is.null(gender()) && !is.null(nation())
    actionButton("team_continue", "Choose Race \u2192", class = "bm-btn bm-btn--primary bm-btn--lg",
                 disabled = !ready)
  })

  observeEvent(input$team_continue, {
    team <- list(gender = req(gender()), nation = req(nation()))
    reset_race(race)
    race$team(team)
    race$roster(quick_startlist(DEFAULT_RACE_TYPE, team$gender, team$nation)$roster)
    session$userData$set_mode("new_game")
  })

  observeEvent(input$change_team, session$userData$set_mode("new_game_team"))
}
