#R/ui_setup.R
setup_tab_ui <- function() {
  tabPanel(
    "Setup",
    tags$div(
      class = "mode-shell",
      sidebarLayout(
        sidebarPanel(
          selectInput("gender", "Field", choices = c("Men" = "M", "Women" = "W"), selected = "M"),
          selectInput("race_type", "Race type",
                      choices = c(
                        "Individual" = "IN",
                        "Short Individual" = "SI",
                        "Sprint" = "SP",
                        "Pursuit" = "PU",
                        "Sprint & Pursuit" = "SPPU",
                        "Mass Start" = "MS",
                        "Mass Start 60" = "M6",
                        "Relay" = "RL"
                      ),
                      selected = "IN"
          ),
          selectInput(
            "venue_id",
            "Venue",
            choices = setNames(venue_details$venue_id,
                               paste0(venue_details$name, " (", venue_details$country, ")")),
            selected = "OST"
          ),
          uiOutput("venue_notes"),
          
          # In Career races, we auto-build the startlist and disable manual editing controls.
          conditionalPanel(
            condition = "output.is_career_race_mode != true",
            actionButton("regen_startlist", "Generate Startlist"),
            actionButton("clear_startlist", "Clear Startlist")
          ),
          actionButton("go", "GO", class = "btn-primary"),
          
          tags$hr(),
          
          h4("Choose Your Nation"),
          selectizeInput(
            "fav_nation",
            "Highlight athletes from:",
            # Default choices here so the dropdown is never blank even if the server updates
            # happen before this UI is mounted (common when re-entering a career race).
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
              valueField = "value",
              labelField = "label",
              searchField = "label",
              allowEmptyOption = TRUE,
              placeholder = "Select a nation",
              render = I("{
                option: function(item, escape) {
                  if (!item.value) return '<div>— None —</div>';
                  return '<div style=\"display:flex;align-items:center;gap:8px;\">' +
                         '<img src=\"CountryFlags/' + escape(item.value) + '.png\" height=\"14\" style=\"border:1px solid #ccc;\">' +
                         '<span>' + escape(item.value) + '</span></div>';
                },
                item: function(item, escape) {
                  if (!item.value) return '<div>— None —</div>';
                  return '<div style=\"display:flex;align-items:center;gap:8px;\">' +
                         '<img src=\"CountryFlags/' + escape(item.value) + '.png\" height=\"14\" style=\"border:1px solid #ccc;\">' +
                         '<span>' + escape(item.value) + '</span></div>';
                }
              }")
            )
          ),
          
          tags$div(
            style = "margin-top:10px;",
            h4("My Team"),
            DTOutput("my_team")
          )
        ),
        mainPanel(
          h4("Startlist Builder"),
          div(
            style="display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-bottom:8px;",
            conditionalPanel(
              condition = "output.is_career_race_mode != true",
              actionButton("remove_selected", "Remove selected"),
              uiOutput("add_athlete_ui"),
              actionButton("add_athlete_btn", "Add")
            )
          ),
          uiOutput("startlist_cards")
        )
      )
    )
  )
}
