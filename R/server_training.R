# R/server_training.R

server_training <- function(input, output, session, career_state) {

  # Focus options with descriptions
  focus_choices <- c(
    "Ski Training"        = "ski",
    "Prone Shooting"      = "prone",
    "Standing Shooting"   = "stand",
    "Recovery"            = "recovery",
    "Race Preparation"    = "prep"
  )

  focus_desc <- list(
    ski      = "Improves ski speed over the season",
    prone    = "Improves prone accuracy",
    stand    = "Improves standing accuracy",
    recovery = "Reduces fatigue, improves form",
    prep     = "Balanced improvement + form boost"
  )

  # Build training cards for a gender
  render_training_cards <- function(g) {
    renderUI({
      st <- career_state()
      req(st)

      nation <- toupper(trimws(st$roster$nation %||% ""))
      req(nzchar(nation))

      # Get all WC + IBU athletes for this gender and nation
      asg    <- st$roster$assignments %||% list()
      g_asg  <- asg[[g]] %||% list(wc = character(), ibu = character())
      all_names <- unique(c(g_asg$wc %||% character(), g_asg$ibu %||% character()))
      all_names <- all_names[nzchar(all_names)]

      if (length(all_names) == 0) {
        return(div(
          style = "padding:20px; color:var(--text-dim);",
          paste("No", if (g == "M") "men" else "women", "assigned to your squad. Go to My Team to assign athletes.")
        ))
      }

      assignments <- st$training$assignments %||% list()
      devs        <- st$athlete_development  %||% list()

      cards <- lapply(all_names, function(nm) {
        current_focus <- assignments[[nm]] %||% "prep"
        dev <- devs[[nm]] %||% list(form = 1.0, fatigue = 0, ski_bonus = 0, prone_bonus = 0, stand_bonus = 0)

        form_pct    <- round((dev$form    %||% 1.0) * 100)
        fatigue_pct <- round((dev$fatigue %||% 0.0) * 100)

        # Determine form bar color
        form_color <- if (form_pct >= 105) "var(--green)" else if (form_pct >= 95) "var(--yellow)" else "var(--red)"
        fat_color  <- if (fatigue_pct <= 20) "var(--green)" else if (fatigue_pct <= 50) "var(--yellow)" else "var(--red)"

        sel_id <- paste0("training_", g, "_", gsub("[^A-Za-z0-9]", "_", nm))

        # Bonus badges
        badges <- list()
        if ((dev$ski_bonus %||% 0) > 0)
          badges[[length(badges)+1]] <- tags$span(class = "training-bonus", paste0("+", round(dev$ski_bonus, 1), " Ski"))
        if ((dev$prone_bonus %||% 0) > 0)
          badges[[length(badges)+1]] <- tags$span(class = "training-bonus", paste0("+", round(dev$prone_bonus * 100, 1), "% Prone"))
        if ((dev$stand_bonus %||% 0) > 0)
          badges[[length(badges)+1]] <- tags$span(class = "training-bonus", paste0("+", round(dev$stand_bonus * 100, 1), "% Stand"))

        tags$div(
          class = "training-card",
          tags$div(class = "training-athlete-name", nm),
          tags$div(class = "training-athlete-sub",
            paste0(nation, " • ", if (g == "M") "Men" else "Women")
          ),

          # Form & fatigue bars
          tags$div(class = "form-bar-wrap", style = "margin-bottom:4px;",
            tags$div(class = "form-bar-label", "Form"),
            tags$div(class = "form-bar",
              tags$div(class = "form-bar-fill",
                style = paste0("width:", min(100, max(0, form_pct - 80) * 5), "%;",
                               " background:", form_color, ";")
              )
            ),
            tags$div(style = paste0("font-size:11px; font-weight:700; color:", form_color, ";"), paste0(form_pct, "%"))
          ),
          tags$div(class = "form-bar-wrap",
            tags$div(class = "form-bar-label", "Fatigue"),
            tags$div(class = "form-bar",
              tags$div(class = "form-bar-fill",
                style = paste0("width:", fatigue_pct, "%;",
                               " background:", fat_color, ";")
              )
            ),
            tags$div(style = paste0("font-size:11px; font-weight:700; color:", fat_color, ";"), paste0(fatigue_pct, "%"))
          ),

          tags$div(style = "height:8px;"),

          # Focus selector
          tags$div(class = "training-focus-select",
            selectInput(
              sel_id,
              label   = NULL,
              choices  = focus_choices,
              selected = current_focus,
              width   = "100%"
            )
          ),

          # Season bonuses accumulated so far
          if (length(badges) > 0)
            tags$div(class = "training-bonus-row", badges)
          else
            NULL
        )
      })

      tags$div(class = "training-grid", cards)
    })
  }

  output$training_cards_m <- render_training_cards("M")
  output$training_cards_w <- render_training_cards("W")

  # Save training assignments when button clicked
  observeEvent(input$training_save_btn, {
    st <- career_state()
    req(st)

    nation <- toupper(trimws(st$roster$nation %||% ""))
    req(nzchar(nation))

    asg   <- st$roster$assignments %||% list()
    all_names <- unique(c(
      asg[["M"]]$wc   %||% character(), asg[["M"]]$ibu   %||% character(),
      asg[["W"]]$wc   %||% character(), asg[["W"]]$ibu   %||% character()
    ))
    all_names <- all_names[nzchar(all_names)]

    st$training <- st$training %||% list()
    st$training$assignments <- st$training$assignments %||% list()

    saved <- 0L
    for (g in c("M", "W")) {
      g_names <- unique(c(
        asg[[g]]$wc  %||% character(),
        asg[[g]]$ibu %||% character()
      ))
      g_names <- g_names[nzchar(g_names)]

      for (nm in g_names) {
        sel_id <- paste0("training_", g, "_", gsub("[^A-Za-z0-9]", "_", nm))
        val    <- input[[sel_id]]
        if (!is.null(val) && nzchar(val)) {
          st$training$assignments[[nm]] <- val
          saved <- saved + 1L
        }
      }
    }

    career_state(st)
    if (is.function(session$userData$request_career_save)) session$userData$request_career_save()
    showNotification(paste0("Training plans saved for ", saved, " athletes."), type = "message", duration = 2)
  }, ignoreInit = TRUE)
}
