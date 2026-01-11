# R/server_myTeam.R
server_myTeam <- function(input, output, session, career_state) {
  
  # Pull the nation from the persisted career state (set during "Create Game")
  my_team_nation <- reactive({
    st <- career_state()
    if (is.null(st)) return(NULL)
    
    nat <- st$roster$nation %||% NULL
    if (!is.null(nat) && nzchar(nat)) nat else NULL
  })
  
  # Pull roster data from career_state (preferred),
  # otherwise fall back to combined_df filtered by nation (optional safety net).
  my_team_df <- reactive({
    nat <- my_team_nation()
    req(nat)
    
    st <- career_state()
    df <- NULL
    
    if (!is.null(st$roster$athletes)) {
      df <- st$roster$athletes
    } else {
      req(exists("combined_df", inherits = TRUE))
      df <- get("combined_df", inherits = TRUE) |>
        filter(nation == nat)
    }
    
    req(is.data.frame(df))
    req(all(c("fullName", "gender") %in% names(df)))
    
    # overall_rating must exist; if it doesn't, create NA to avoid crashing
    if (!("overall_rating" %in% names(df))) {
      df$overall_rating <- NA_real_
    }
    
    df |>
      mutate(
        overall_rating = round(as.numeric(overall_rating), 0)
      )
  })
  
  output$myteam_men <- DT::renderDT({
    df <- my_team_df() |>
      filter(gender == "M") |>
      arrange(desc(overall_rating)) |>
      transmute(
        Name = fullName,
        Rating = overall_rating
      )
    
    DT::datatable(
      df,
      rownames = FALSE,
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE
      ),
      class = "bm-dt"
    )
  }, server = FALSE)
  
  output$myteam_women <- DT::renderDT({
    df <- my_team_df() |>
      filter(gender == "W") |>
      arrange(desc(overall_rating)) |>
      transmute(
        Name = fullName,
        Rating = overall_rating
      )
    
    DT::datatable(
      df,
      rownames = FALSE,
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE
      ),
      class = "bm-dt"
    )
  }, server = FALSE)
  
  output$myteam_team_header <- renderUI({
    st <- career_state()
    nat <- st$roster$nation %||% ""
    req(nzchar(nat))
    
    flag_src <- paste0("CountryFlags/", nat, ".png")
    
    tags$div(
      class = "bm-myteam__header",
      tags$div(
        class = "bm-myteam__left",
        tags$div(
          class = "bm-myteam__flagwrap",
          tags$img(src = flag_src, class = "bm-flag", alt = nat)
        ),
        tags$div(
          tags$div(class = "bm-myteam__label", "Selected Team"),
          tags$div(class = "bm-myteam__code", nat)
        )
      )
    )
  })
  
}
