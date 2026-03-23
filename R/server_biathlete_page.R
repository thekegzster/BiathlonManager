# R/server_biathlete_page.R

server_biathlete_page <- function(input, output, session,
                                  combined_df,
                                  current_biathlete) {
  # ----------------------------
  # Helpers
  # ----------------------------
  safe_chr <- function(x) {
    if (is.null(x)) return("")
    as.character(x)[1]
  }
  
  # Build the search pool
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
    
    # Named vector keeps selectize stable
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
      return(
        tags$div(
          class = "bio-wrap",
          tags$div(
            class = "bio-empty",
            "No biathlete selected. Double-click an athlete in Startlist / Leaderboard / Range Feed, or search above."
          )
        )
      )
    }
    
    df <- search_pool()
    df1 <- df |>
      dplyr::filter(fullName == nm) |>
      dplyr::slice(1)
    
    if (nrow(df1) == 0) {
      return(
        tags$div(
          class = "bio-wrap",
          tags$div(
            class = "bio-error",
            "Biathlete not found in the current field."
          )
        )
      )
    }
    
    nation <- safe_chr(df1$nation)
    gender <- safe_chr(df1$gender)

    # Headshot
    headshot_file <- paste0(tolower(gsub(" ", "_", nm)), ".png")
    headshot_src  <- paste0("headshots/", headshot_file)
    has_headshot  <- file.exists(file.path("www", "headshots", headshot_file))
    
    # ----------------------------
    # Rating helpers
    # ----------------------------
    num1 <- function(x) {
      if (is.null(x) || length(x) == 0) return(NA_real_)
      suppressWarnings(as.numeric(x[[1]]))
    }
    
    clamp <- function(x, lo = 0, hi = 99) {
      if (is.na(x)) return(NA_real_)
      max(lo, min(hi, x))
    }
    
    rating_tier <- function(r) {
      # returns list(name=..., bg=..., border=..., fg=..., glow=...)
      if (is.na(r)) {
        return(list(
          name = "N/A",
          bg = "linear-gradient(135deg, #f3f4f6, #e5e7eb)",
          border = "#d1d5db",
          fg = "#6b7280",
          glow = "0 0 0 0 rgba(0,0,0,0)"
        ))
      }
      if (r >= 90 && r <= 99) { # platinum
        return(list(
          name = "Platinum",
          bg = "linear-gradient(135deg, #B8E6FF, #68C5EA)",
          border = "#8BBBD4",
          fg = "#0f172a",
          glow = "0 8px 24px rgba(148,163,184,0.35)"
        ))
      }
      if (r >= 80 && r <= 89) { # gold
        return(list(
          name = "Gold",
          bg = "linear-gradient(135deg, #fff7cc, #D1A32E)",
          border = "#D1A32E",
          fg = "#3b2f00",
          glow = "0 8px 24px rgba(244,196,48,0.35)"
        ))
      }
      if (r >= 70 && r <= 79) { # silver
        return(list(
          name = "Silver",
          bg = "linear-gradient(135deg, #FFFFFF, #A2A6A5)",
          border = "#D9DEDD",
          fg = "#111827",
          glow = "0 8px 24px rgba(148,163,184,0.45)"
        ))
      }
      if (r >= 60 && r <= 69) { # brown
        return(list(
          name = "Bronze",
          bg = "linear-gradient(135deg, #f2d2b6, #A55613)",
          border = "#A55613",
          fg = "#1f130a",
          glow = "0 8px 24px rgba(139,90,43,0.25)"
        ))
      }
      # gray 40–59
      return(list(
        name = "Gray",
        bg = "linear-gradient(135deg, #9DA3B3, #9DA3B3)",
        border = "#9DA3B3",
        fg = "#111827",
        glow = "0 8px 24px rgba(156,163,175,0.25)"
      ))
    }
    
    medal_circle <- function(label, value, icon = NULL, help = NULL) {
      r <- clamp(value, 0, 99)
      t <- rating_tier(r)
      
      display_val <- if (is.na(r)) "—" else sprintf("%d", as.integer(round(r)))
      
      tags$div(
        class = "bio-card",
        tags$div(
          class = "bio-card-top",
          tags$div(
            class = "bio-medal",
            style = paste0(
              "background:", t$bg, ";",
              "border-color:", t$border, ";",
              "color:", t$fg, ";",
              "box-shadow:", t$glow, ";"
            ),
            tags$div(class = "bio-medal-value", display_val),
            tags$div(class = "bio-medal-tier", t$name)
          ),
          tags$div(
            class = "bio-card-meta",
            tags$div(class = "bio-card-label", label),
            if (!is.null(help) && nzchar(help)) tags$div(class = "bio-card-help", help)
          )
        )
      )
    }
    
    # Pull ratings (new columns you added)
    ski_rating            <- num1(df1[["ski_rating"]])
    shoot_acc_rating      <- num1(df1[["shoot_accuracy_rating"]])
    shoot_speed_rating    <- num1(df1[["shoot_speed_rating"]])
    overall_rating        <- num1(df1[["overall_rating"]])
    
    tags$div(
      class = "bio-wrap",

      # Header with headshot
      tags$div(
        class = "bio-header",
        # Portrait headshot
        if (has_headshot) {
          tags$div(class = "bio-headshot-wrap",
            tags$img(src = headshot_src, class = "bio-headshot", alt = nm)
          )
        },
        # Flag + name block
        tags$div(
          class = "bio-header__info",
          tags$div(class = "bio-header__name-row",
            if (nzchar(nation)) {
              tags$img(
                src   = paste0("CountryFlags/", nation, ".png"),
                height = 20,
                class = "bio-flag"
              )
            },
            tags$div(class = "bio-name", nm)
          ),
          tags$div(
            class = "bio-sub",
            paste0(nation, if (nzchar(gender)) paste0(" \u2022 ", if (gender == "M") "Men" else "Women") else "")
          )
        )
      ),

      tags$div(class = "bio-hr"),
      
      # Ratings grid
      tags$div(
        class = "bio-grid",
        medal_circle(
          label = "Ski Rating",
          value = ski_rating
        ),
        medal_circle(
          label = "Shooting Accuracy",
          value = shoot_acc_rating
        ),
        medal_circle(
          label = "Shooting Speed",
          value = shoot_speed_rating
        ),
        medal_circle(
          label = "Overall Rating",
          value = overall_rating
        )
      )
    )
  })
  
}
