# Biathlete tab inside the race screens: search plus rating medals.
server_biathlete_page <- function(input, output, session, race, race_ctx) {

  search_pool <- reactive({
    g <- race_ctx()$gender
    sort(combined_df$fullName[g == "X" | combined_df$gender == g])
  })

  observe({
    updateSelectizeInput(session, "bio_search", choices = search_pool(),
                         selected = race$biathlete(), server = TRUE)
  })

  observeEvent(input$bio_search, {
    if (nzchar(input$bio_search)) race$biathlete(input$bio_search)
  })

  output$biathlete_page <- renderUI({
    a <- filter(combined_df, fullName == race$biathlete())
    if (nrow(a) == 0) {
      return(div(class = "bio-wrap", div(
        class = "bio-empty",
        "No biathlete selected. Double-click an athlete in the Startlist or Leaderboard, or search above."
      )))
    }
    headshot <- headshot_src(a$fullName)

    div(
      class = "bio-wrap",
      div(
        class = "bio-header",
        if (!is.null(headshot)) {
          div(class = "bio-headshot-wrap", tags$img(src = headshot, class = "bio-headshot", alt = a$fullName))
        },
        div(
          class = "bio-header__info",
          div(class = "bio-header__name-row",
              tags$img(src = paste0("CountryFlags/", a$nation, ".png"), height = 20, class = "bio-flag"),
              div(class = "bio-name", a$fullName)),
          div(class = "bio-sub", paste(a$nation, "\u2022", if (a$gender == "M") "Men" else "Women"))
        )
      ),
      div(class = "bio-hr"),
      rating_medals(a)
    )
  })
}
