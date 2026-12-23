biathlete_tab_ui <- function() {
  tabPanel(
    "Biathlete",
    tags$div(
      class = "mode-shell bm-bio",
      fluidRow(
        column(
          4,
          tags$div(
            class = "bm-bio__search",
            h4("Find a biathlete"),
            selectizeInput(
              "bio_search",
              "Search:",
              choices = NULL,
              options = list(placeholder = "Type a name...")
            ),
            tags$div(
              class = "bm-bio__tip",
              "Tip: double-click any athlete in the Setup startlist to open their page here."
            )
          )
        ),
        column(
          8,
          uiOutput("biathlete_page")
        )
      )
    )
  )
}
