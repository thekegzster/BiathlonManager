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
      return(tags$div(
        style = "padding:12px; color:#666;",
        "No biathlete selected. Double-click an athlete in Startlist / Leaderboard / Range Feed, or search above."
      ))
    }
    
    df <- search_pool()
    df1 <- df |>
      dplyr::filter(fullName == nm) |>
      dplyr::slice(1)
    
    if (nrow(df1) == 0) {
      return(tags$div(
        style = "padding:12px; color:#c62828;",
        "Biathlete not found in the current field."
      ))
    }
    
    nation <- safe_chr(df1$nation)
    gender <- safe_chr(df1$gender)
    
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
          bg = "linear-gradient(135deg, #f8fafc, #Aad4e5)",
          border = "#94a3b8",
          fg = "#0f172a",
          glow = "0 8px 24px rgba(148,163,184,0.35)"
        ))
      }
      if (r >= 80 && r <= 89) { # gold
        return(list(
          name = "Gold",
          bg = "linear-gradient(135deg, #fff7cc, #f4c430)",
          border = "#b98900",
          fg = "#3b2f00",
          glow = "0 8px 24px rgba(244,196,48,0.35)"
        ))
      }
      if (r >= 70 && r <= 79) { # silver
        return(list(
          name = "Silver",
          bg = "linear-gradient(135deg, #f3f4f6, #cbd5e1)",
          border = "#94a3b8",
          fg = "#111827",
          glow = "0 8px 24px rgba(148,163,184,0.28)"
        ))
      }
      if (r >= 60 && r <= 69) { # brown
        return(list(
          name = "Bronze",
          bg = "linear-gradient(135deg, #f2d2b6, #8b5a2b)",
          border = "#6f3f1e",
          fg = "#1f130a",
          glow = "0 8px 24px rgba(139,90,43,0.25)"
        ))
      }
      # gray 40–59 (and also anything below 60 you might have)
      return(list(
        name = "Gray",
        bg = "linear-gradient(135deg, #f3f4f6, #9ca3af)",
        border = "#6b7280",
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
      style = "padding:12px;",
      
      # Local CSS (keeps this page looking good without requiring app.css edits)
      tags$style(HTML("
      .bio-header {
        display:flex; align-items:center; gap:12px;
        padding:10px 12px;
        border:1px solid #e5e7eb;
        border-radius:14px;
        background: linear-gradient(180deg, #ffffff, #fbfbfc);
        box-shadow: 0 10px 28px rgba(17,24,39,0.06);
      }
      .bio-name { font-size:22px; font-weight:800; line-height:1.1; color:#0f172a; }
      .bio-sub { color:#6b7280; margin-top:2px; font-weight:600; }
      .bio-hr { border:none; height:1px; background:#e5e7eb; margin:14px 2px; }

      .bio-grid {
        display:grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap:14px;
      }
      @media (max-width: 900px) {
        .bio-grid { grid-template-columns: 1fr; }
      }

      .bio-card {
        border:1px solid #e5e7eb;
        border-radius:16px;
        background: linear-gradient(180deg, #ffffff, #fafafa);
        box-shadow: 0 10px 26px rgba(17,24,39,0.05);
        padding:14px;
      }
      .bio-card-top {
        display:flex;
        align-items:center;
        gap:14px;
      }
      .bio-medal {
        width:88px; height:88px;
        border-radius:999px;
        border:2px solid #d1d5db;
        display:flex;
        flex-direction:column;
        align-items:center;
        justify-content:center;
        position:relative;
        flex: 0 0 auto;
      }
      .bio-medal:after {
        content:'';
        position:absolute;
        inset:10px;
        border-radius:999px;
        background: rgba(255,255,255,0.22);
        filter: blur(0.2px);
      }
      .bio-medal-value {
        position:relative;
        font-size:28px;
        font-weight:900;
        line-height:1;
        letter-spacing:-0.5px;
      }
      .bio-medal-tier {
        position:relative;
        margin-top:4px;
        font-size:11px;
        font-weight:800;
        text-transform:uppercase;
        letter-spacing:0.8px;
        opacity:0.9;
      }
      .bio-card-meta { min-width:0; }
      .bio-card-label {
        font-size:16px;
        font-weight:900;
        color:#111827;
        line-height:1.2;
      }
      .bio-card-help {
        margin-top:4px;
        color:#6b7280;
        font-size:12.5px;
        font-weight:600;
        line-height:1.25;
      }

      .bio-footnote {
        margin-top:12px;
        color:#6b7280;
        font-size:12px;
        font-weight:600;
      }
    ")),
      
      # Header (keep what you like, but styled as a card)
      tags$div(
        class = "bio-header",
        if (nzchar(nation)) {
          tags$img(
            src = paste0("CountryFlags/", nation, ".png"),
            height = 28,
            style = "border:1px solid #d1d5db; border-radius:4px;"
          )
        },
        tags$div(
          tags$div(class = "bio-name", nm),
          tags$div(
            class = "bio-sub",
            paste0(nation, if (nzchar(gender)) paste0(" • ", gender) else "")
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
