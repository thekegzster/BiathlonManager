#R/ui_race.R

race_tab_ui <- function() {
  tabPanel(
    "Race",
    # Tab-switcher JS for the left column
    tags$script(HTML(
      "function leftColTab(tab) {",
      "  document.querySelectorAll('.left-tab-btn').forEach(function(b) { b.classList.remove('active'); });",
      "  var btn = document.getElementById('left_tab_' + tab);",
      "  if (btn) btn.classList.add('active');",
      "  document.querySelectorAll('.left-tab-panel').forEach(function(p) { p.classList.remove('active'); });",
      "  var panel = document.getElementById('left-panel-' + tab);",
      "  if (panel) panel.classList.add('active');",
      "}",
      "Shiny.addCustomMessageHandler('scrollLeftCol', function(msg) {",
      "  leftColTab('athlete');",
      "});"
    )),
    div(
      class = "race-shell",

      # ==============================================================
      # VIEW 1: IN-RACE SCREEN
      # ==============================================================
      conditionalPanel(
        condition = "output.race_view == 'race'",

        # --- Control bar -------------------------------------------
        div(
          class = "race-controls",

          # Play/Pause + Reset
          div(
            class = "race-controls__group",
            actionButton("start_pause", "Start", class = "bm-btn bm-btn--primary"),
            actionButton("reset", "Reset", class = "bm-btn")
          ),

          div(class = "race-controls__sep"),

          # Speed presets
          div(
            class = "race-controls__group",
            tags$span(
              style = "font-size:11px; color:var(--text-dim); font-weight:700;
                       text-transform:uppercase; letter-spacing:.06em;",
              "Speed"
            ),
            actionButton("speed_1x",  "1\u00d7",  class = "bm-btn bm-btn--speed"),
            actionButton("speed_5x",  "5\u00d7",  class = "bm-btn bm-btn--speed"),
            actionButton("speed_15x", "15\u00d7", class = "bm-btn bm-btn--speed active")
          ),

          div(class = "race-controls__sep"),

          # Jump controls
          div(
            class = "race-controls__group",
            actionButton("next_checkpoint", "Next Checkpoint", class = "bm-btn"),
            actionButton("skip_to_finish",  "Skip to Finish",  class = "bm-btn")
          ),

          div(class = "race-controls__sep"),

          # Auto-pause toggle
          div(
            class = "race-controls__group",
            actionButton("auto_pause_toggle", "Auto-pause", class = "bm-btn bm-btn--sm")
          ),

          div(class = "race-controls__sep"),

          # Clock
          uiOutput("clock_ui"),

          # Show results
          div(style = "margin-left:auto;", uiOutput("show_results_btn"))
        ),

        # --- Live commentary strip (horizontal) --------------------
        uiOutput("race_commentary"),

        # --- Three-column race body --------------------------------
        div(
          class = "race-body",

          # ----------------------------------------------------------
          # Column 1: Your team (pinned) + Startlist/Athlete tabs
          # ----------------------------------------------------------
          div(
            class = "race-col",

            div(
              class = "race-col__title",
              uiOutput("your_team_col_title")
            ),
            div(
              class = "race-col__body",

              # Your athletes — always pinned at top
              uiOutput("your_athletes_panel"),

              # Tab switcher fills all remaining space
              div(
                class = "left-col-tabs-wrapper",

                # Tab strip
                div(
                  class = "left-tab-strip",
                  tags$button(
                    id      = "left_tab_startlist",
                    class   = "left-tab-btn active",
                    onclick = "leftColTab('startlist')",
                    "Startlist"
                  ),
                  tags$button(
                    id      = "left_tab_athlete",
                    class   = "left-tab-btn",
                    onclick = "leftColTab('athlete')",
                    "Athlete"
                  )
                ),

                # Tab content area
                div(
                  class = "left-tab-content",

                  div(
                    id    = "left-panel-startlist",
                    class = "left-tab-panel active",
                    DTOutput("startlist")
                  ),

                  div(
                    id    = "left-panel-athlete",
                    class = "left-tab-panel",
                    uiOutput("biathlete_viewer")
                  )
                )
              )
            )
          ),

          # ----------------------------------------------------------
          # Column 2: Leaderboard
          # ----------------------------------------------------------
          div(
            class = "race-col",
            div(
              class = "race-col__title",
              "Leaderboard",
              tags$span(
                style = "float:right; margin-top:-1px;",
                selectInput("checkpoint_view", NULL,
                  choices = NULL,
                  width   = "200px"
                )
              )
            ),
            div(
              class = "race-col__body",
              DTOutput("leaderboard")
            )
          ),

          # ----------------------------------------------------------
          # Column 3: Range feed only
          # ----------------------------------------------------------
          div(
            class = "race-col",
            div(class = "race-col__title", "Range Feed"),
            div(
              class = "race-col__body",
              div(
                style = "padding:6px;",
                uiOutput("range_feed")
              )
            )
          )
        )
      ),

      # ==============================================================
      # VIEW 2: RESULTS SCREEN
      # ==============================================================
      conditionalPanel(
        condition = "output.race_view == 'results'",
        div(
          class = "bm-results-screen",
          div(
            class = "bm-results-header",
            div(class = "bm-results-title", "Final Results"),
            div(
              style = "display:flex; gap:10px; align-items:center;",
              actionButton("finish_race",  "Finish Race",      class = "bm-btn bm-btn--primary"),
              actionButton("back_to_race", "\u2190 Back to Race", class = "bm-btn")
            )
          ),
          div(class = "bm-results-body", DTOutput("results_table"))
        )
      )
    )
  )
}
