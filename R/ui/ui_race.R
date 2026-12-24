# The lap as a map; www/js/race.js moves the flags along the line
course_map <- function() {
  line <- paste("M400 188 L560 188 C650 188 665 130 625 92 C590 60 540 80 500 64 C450 44 460 30 400 34",
                "C340 40 370 102 310 106 C250 110 260 40 190 34 C110 26 40 62 45 120 C48 172 90 188 150 188 Z")
  div(
    class = "course", id = "course_map", `data-range` = RANGE_AT,
    div(class = "course__lap", textOutput("course_lap", inline = TRUE)),
    tags$svg(
      viewBox = "0 0 700 230", preserveAspectRatio = "none",
      tags$path(class = "course-line", d = line),
      tags$line(class = "course-range", y1 = 188, y2 = 188),
      tags$line(class = "course-finish", x1 = 400, x2 = 400, y1 = 180, y2 = 196)
    ),
    div(class = "course__range", "Range"),
    uiOutput("wind", class = "course__wind")
  )
}

race_tab_ui <- function() {
  speed <- function(id, label, class = "") actionButton(paste0("speed_", id), label, class = paste("bm-btn bm-btn--speed", class))

  tabPanel(
    "Race",
    div(
      class = "race-shell",

      # --- Control bar ---------------------------------------------
      div(
        class = "race-controls",
        actionButton("start_pause", "Start", class = "bm-btn bm-btn--primary"),
        div(
          class = "race-controls__group",
          speed("auto", "Auto", "active"), speed("1x", "1\u00d7"), speed("5x", "5\u00d7"), speed("15x", "15\u00d7")
        ),
        actionButton("skip_to_finish", "Skip to Finish", class = "bm-btn"),
        uiOutput("clock_ui"),
        div(
          class = "race-controls__right",
          tags$button(type = "button", id = "range_button", class = "bm-btn", `aria-pressed` = "false", onclick = "raceScreen('range')", "Range"),
          tags$button(type = "button", id = "finish_button", class = "bm-btn", `aria-pressed` = "false", onclick = "raceScreen('finish')", "Finish line"),
          tags$button(type = "button", class = "bm-btn", onclick = "raceDrawer()", "Startlist"),
          uiOutput("show_results_btn")
        )
      ),

      div(
        class = "race-body",

        div(
          class = "race-col",
          div(class = "race-col__title", uiOutput("your_team_col_title")),
          div(class = "race-col__body", uiOutput("your_athletes_panel"))
        ),

        div(
          class = "race-col",
          uiOutput("ski_room", class = "ski-room-box"),
          course_map(),
          uiOutput("own_range"),
          uiOutput("coach_call"),
          div(
            class = "race-col__title race-col__title--split",
            textOutput("leaderboard_title", inline = TRUE),
            selectInput("checkpoint_view", NULL, choices = c(Live = "live"), width = "190px")
          ),
          div(class = "race-col__body", DTOutput("leaderboard"))
        ),

        div(
          class = "race-col",
          div(class = "race-range", uiOutput("range_feed")),
          div(class = "race-col__title", "Live"),
          div(class = "race-col__body", uiOutput("live_feed"))
        ),

        range_screen_ui(),
        finish_screen_ui(),

        # Startlist and athlete details slide in over the live feed
        div(
          class = "race-drawer", id = "race_drawer",
          div(
            class = "left-tab-strip",
            tags$button(id = "left_tab_startlist", class = "left-tab-btn active", onclick = "leftColTab('startlist')", "Startlist"),
            tags$button(id = "left_tab_athlete", class = "left-tab-btn", onclick = "leftColTab('athlete')", "Athlete"),
            tags$button(class = "left-tab-btn race-drawer__close", onclick = "raceDrawer(false)", "\u00d7")
          ),
          div(
            class = "left-tab-content",
            div(id = "left-panel-startlist", class = "left-tab-panel active", DTOutput("startlist")),
            div(id = "left-panel-athlete", class = "left-tab-panel", uiOutput("biathlete_viewer"))
          )
        )
      )
    )
  )
}


# Full-screen results dashboard for the quick-simulate path.
# Uses sim_results_* outputs so it doesn't conflict with the race server.
sim_results_dashboard_ui <- function() {
  div(
    class = "bm-results-screen",

    div(
      class = "bm-results-header",
      uiOutput("sim_results_race_title"),
      div(
        style = "display:flex; gap:10px; align-items:center; flex-shrink:0;",
        actionButton("simulate_to_hq", "Back to HQ \u2192", class = "bm-btn bm-btn--primary")
      )
    ),

    div(
      class = "bm-results-dashboard",
      div(class = "bm-results-team-col", uiOutput("sim_results_team_panel")),
      div(
        class = "bm-results-full-col",
        div(class = "bm-results-section-label", "Full Results"),
        div(class = "bm-results-table-wrap", DTOutput("simulate_results_dt"))
      )
    )
  )
}

# Standalone full-screen results dashboard.
# Placed OUTSIDE any tabsetPanel so it occupies the full mode-shell area.
results_dashboard_ui <- function() {
  div(
    class = "bm-results-screen",

    # --- Header bar -----------------------------------------------
    div(
      class = "bm-results-header",
      uiOutput("results_race_title"),
      div(
        style = "display:flex; gap:10px; align-items:center; flex-shrink:0;",
        actionButton("back_to_race", "\u2190 Back to Race", class = "bm-btn"),
        uiOutput("finish_race_btn")
      )
    ),

    # --- Two-column dashboard body --------------------------------
    div(
      class = "bm-results-dashboard",

      # Left: your team
      div(
        class = "bm-results-team-col",
        uiOutput("results_team_panel")
      ),

      # Right: full field results
      div(
        class = "bm-results-full-col",
        div(class = "bm-results-section-label", "Full Results"),
        div(class = "bm-results-table-wrap", DTOutput("results_table"))
      )
    )
  )
}
