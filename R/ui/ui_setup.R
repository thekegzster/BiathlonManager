#R/ui_setup.R
setup_tab_ui <- function() {
  tabPanel(
    "Setup",
    div(
      class = "setup-shell",

      # ── Left sidebar: race controls ──────────────────────────────
      div(
        class = "setup-sidebar-panel",

        tags$h4("Field"),
        selectInput("gender", NULL,
          choices  = c("Men" = "M", "Women" = "W"),
          selected = "M"
        ),

        tags$h4("Race Type"),
        selectInput("race_type", NULL,
          choices = c(
            "Individual"      = "IN",
            "Short Individual"= "SI",
            "Sprint"          = "SP",
            "Pursuit"         = "PU",
            "Sprint & Pursuit"= "SPPU",
            "Mass Start"      = "MS",
            "Mass Start 60"   = "M6",
            "Relay"           = "RL"
          ),
          selected = "IN"
        ),

        tags$h4("Venue"),
        selectInput(
          "venue_id", NULL,
          choices  = setNames(
            venue_details$venue_id,
            paste0(venue_details$name, "  (", venue_details$country, ")")
          ),
          selected = "OST"
        ),
        uiOutput("venue_notes"),

        tags$hr(),

        # Startlist actions (hidden in career race mode)
        conditionalPanel(
          condition = "output.is_career_race_mode != true",
          div(class = "setup-action-row",
            actionButton("regen_startlist", "Generate Startlist", class = "bm-btn bm-btn--sm"),
            actionButton("clear_startlist",  "Clear",             class = "bm-btn bm-btn--sm")
          )
        ),

        actionButton("go", "GO →", class = "bm-btn bm-btn--primary", style = "width:100%;"),

        tags$hr(),

        tags$h4("Highlight Nation"),
        selectizeInput(
          "fav_nation", NULL,
          choices = {
            if (exists("combined_df") && is.data.frame(combined_df) && "nation" %in% names(combined_df)) {
              nats <- sort(unique(combined_df$nation))
              nats <- nats[!is.na(nats) & nats != ""]
              c("— None —" = "", stats::setNames(nats, nats))
            } else {
              c("— None —" = "")
            }
          },
          options = list(
            valueField   = "value",
            labelField   = "label",
            searchField  = "label",
            allowEmptyOption = TRUE,
            placeholder  = "Select a nation",
            render = I("{
              option: function(item, escape) {
                if (!item.value) return '<div style=\"color:var(--text-dim)\">— None —</div>';
                return '<div style=\"display:flex;align-items:center;gap:8px;\">' +
                  '<img src=\"CountryFlags/' + escape(item.value) + '.png\" height=\"13\" style=\"border-radius:2px;\">' +
                  '<span>' + escape(item.value) + '</span></div>';
              },
              item: function(item, escape) {
                if (!item.value) return '<div style=\"color:var(--text-dim)\">— None —</div>';
                return '<div style=\"display:flex;align-items:center;gap:8px;\">' +
                  '<img src=\"CountryFlags/' + escape(item.value) + '.png\" height=\"13\" style=\"border-radius:2px;\">' +
                  '<span>' + escape(item.value) + '</span></div>';
              }
            }")
          )
        ),

        tags$h4("My Team"),
        div(DTOutput("my_team"))
      ),

      # ── Right main: startlist ────────────────────────────────────
      div(
        class = "setup-main-panel",

        tags$h4("Startlist"),
        div(
          class = "setup-action-row",
          conditionalPanel(
            condition = "output.is_career_race_mode != true",
            actionButton("remove_selected",  "Remove selected", class = "bm-btn bm-btn--sm"),
            uiOutput("add_athlete_ui"),
            actionButton("add_athlete_btn", "Add", class = "bm-btn bm-btn--sm")
          )
        ),
        uiOutput("startlist_cards")
      )
    )
  )
}
