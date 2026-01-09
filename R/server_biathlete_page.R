# R/server_biathlete_page.R

server_biathlete_page <- function(input, output, session,
                                  combined_df,
                                  current_biathlete) {
  stopifnot(is.function(current_biathlete))  # reactiveVal is a function
  
  # ----------------------------
  # Helpers
  # ----------------------------
  safe_chr <- function(x) {
    if (is.null(x)) return("")
    as.character(x)[1]
  }
  
  # Build the "search universe"
  # If input$gender exists (Setup tab does), filter to that gender.
  search_pool <- reactive({
    df <- combined_df
    if (!is.null(input$gender) && nzchar(input$gender)) {
      df <- df[df$gender == input$gender, , drop = FALSE]
    }
    df
  })
  
  # ----------------------------
  # Populate search choices
  # ----------------------------
  observe({
    df <- search_pool()
    req(df)
    
    nm <- df |>
      distinct(fullName) |>
      filter(!is.na(fullName), fullName != "") |>
      arrange(fullName) |>
      pull(fullName)
    
    # Named vector keeps selectize happy and stable
    choices <- stats::setNames(nm, nm)
    
    updateSelectizeInput(
      session,
      "bio_search",
      choices = choices,
      selected = current_biathlete(),
      server = TRUE
    )
  })
  
  # When user searches/selects from the Biathlete tab, set "current"
  observeEvent(input$bio_search, {
    req(input$bio_search)
    current_biathlete(input$bio_search)
  }, ignoreInit = TRUE)
  
  # ----------------------------
  # Main "Biathlete Page" UI
  # ----------------------------
  output$biathlete_page <- renderUI({
    nm <- current_biathlete()
    
    if (is.null(nm) || !nzchar(nm)) {
      return(tags$div(
        style = "padding:12px; color:#666;",
        "No biathlete selected. Double-click an athlete in Startlist / Leaderboard / Range Feed, or search above."
      ))
    }
    
    df <- search_pool()
    df1 <- df |>
      filter(fullName == nm) |>
      slice(1)
    
    if (nrow(df1) == 0) {
      return(tags$div(
        style = "padding:12px; color:#c62828;",
        "Biathlete not found in the current field."
      ))
    }
    
    nation <- safe_chr(df1$nation)
    gender <- safe_chr(df1$gender)
    
    # Optional stats if present
    stat_line <- function(label, col) {
      if (!col %in% names(df1)) return(NULL)
      val <- df1[[col]][[1]]
      if (is.null(val) || is.na(val) || val == "") return(NULL)
      tags$div(tags$b(paste0(label, ": ")), as.character(val))
    }
    
    tags$div(
      style = "padding:12px;",
      tags$div(
        style = "display:flex; align-items:center; gap:12px;",
        if (nzchar(nation)) {
          tags$img(
            src = paste0("CountryFlags/", nation, ".png"),
            height = 26,
            style = "border:1px solid #ccc; border-radius:3px;"
          )
        },
        tags$div(
          tags$div(style = "font-size:22px; font-weight:700; line-height:1.1;", nm),
          tags$div(style = "color:#666; margin-top:2px;", paste0(nation, if (nzchar(gender)) paste0(" • ", gender) else ""))
        )
      ),
      tags$hr(),
      tags$div(
        style = "display:grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap:8px; margin-bottom:12px;",
        stat_line("Ski speed (KPH)", "skiSpeedKPH"),
        stat_line("Ski speed SD", "sdSkiSpeedKPH"),
        stat_line("Shooting accuracy", "shootAcc"),
        stat_line("Shooting speed", "shootSpeed"),
        stat_line("Prone acc", "proneAcc"),
        stat_line("Stand acc", "standAcc")
      ),
      DT::DTOutput("biathlete_table")
    )
  })
  
  # ----------------------------
  # Detailed table (whatever exists for the athlete)
  # ----------------------------
  output$biathlete_table <- DT::renderDT({
    nm <- current_biathlete()
    req(nm)
    
    df <- search_pool()
    df1 <- df |>
      filter(fullName == nm) |>
      slice(1)
    
    req(nrow(df1) == 1)
    
    DT::datatable(
      df1,
      rownames = FALSE,
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        scrollX = TRUE
      )
    )
  })
}
