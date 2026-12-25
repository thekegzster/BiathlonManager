# ============================================================
# Career Setup — nation selection (initial screen)
# ============================================================
career_team_select_ui <- function() {
  tags$div(
    class = "bm-career",
    tags$div(
      class = "bm-career__header",
      tags$div(class = "bm-h1", "Choose Your Nation")
    ),
    tags$div(
      class = "bm-career__body",
      tags$div(
        class = "bm-panel bm-panel--left bm-panel--team",
        tags$div(class = "bm-panel__title", "Nation"),
        uiOutput("career_nation_list", class = "bm-nation-list")
      ),
      tags$div(
        class = "bm-panel bm-panel--right bm-panel--squad",
        uiOutput("career_roster_panel", class = "bm-squad-wrap"),
        tags$div(
          class = "bm-actions",
          actionButton("back_to_home_from_career_setup", "Back", class = "bm-btn"),
          actionButton("career_create_game_btn", "Start Career →", class = "bm-btn bm-btn--primary bm-btn--lg")
        )
      )
    )
  )
}

# ============================================================
# Pre-race Team Select (from Calendar)
# ============================================================
career_team_select_screen_ui <- function() {
  div(
    class = "mode-shell",

    # Normal team selection (hidden after simulate)
    conditionalPanel(
      condition = "!output.sim_results_shown",
      div(
        class = "mode-topbar",
        div(class = "mode-topbar__left",
          actionButton("career_team_back", "\u2190 Back", class = "bm-topbtn")
        ),
        div(class = "mode-topbar__center",
          tags$div(class = "bm-topbar__title", uiOutput("career_team_select_race_label"))
        ),
        div(class = "mode-topbar__right",
          actionButton("career_team_simulate", "Simulate", class = "bm-topbtn"),
          actionButton("career_team_race", "Full Race \u2192", class = "bm-topbtn")
        )
      ),
      div(
        style = "flex:1; overflow:hidden; padding:16px; display:flex; flex-direction:column;",
        uiOutput("career_team_select_ui", style = "flex:1; display:flex; flex-direction:column;")
      )
    ),

    # Full-screen sim results dashboard (shown after Simulate)
    conditionalPanel(
      condition = "output.sim_results_shown",
      style = "flex:1; min-height:0; display:flex; flex-direction:column;",
      sim_results_dashboard_ui()
    )
  )
}

# ============================================================
# Main Career UI — PCM-style sidebar layout
# ============================================================
career_nav_item <- function(tab, active = FALSE, ...) {
  tags$button(
    class = paste("career-nav-item", if (active) "active"), `data-tab` = tab, tab, ...,
    onclick = sprintf("Shiny.setInputValue('career_nav', '%s', {priority: 'event'})", tab)
  )
}

career_ui <- function() {
  div(
    class = "career-shell",

    # ---- Sidebar -----------------------------------------------
    div(
      class = "career-sidebar",
      div(
        class = "career-sidebar__header",
        div(class = "career-sidebar__save", uiOutput("sidebar_save_name")),
        div(class = "career-sidebar__season", uiOutput("sidebar_season_label")),
        div(
          class = "career-sidebar__week",
          div(class = "career-sidebar__week-label", "Week"),
          div(class = "career-sidebar__week-val", uiOutput("sidebar_week_val"))
        )
      ),
      div(
        class = "career-nav",
        career_nav_item("HQ", active = TRUE),
        career_nav_item("My Team"),
        career_nav_item("Training"),
        career_nav_item("Scouting", FALSE, uiOutput("scouting_dot", inline = TRUE)),
        div(class = "career-nav-divider"),
        career_nav_item("Calendar"),
        career_nav_item("Standings"),
        career_nav_item("Results"),
        career_nav_item("Biathletes"),
        career_nav_item("Career")
      ),
      div(
        class = "career-sidebar__actions",
        actionButton("back_to_home_from_career", "← Home", class = "bm-btn bm-btn--ghost bm-btn--sm", style = "width:100%;"),
        actionButton("career_advance_week_btn",  "Advance →", class = "bm-btn bm-btn--primary bm-btn--sm", style = "width:100%;"),
        actionButton("career_simulate_week_btn", "Simulate Week", class = "bm-btn bm-btn--sm", style = "width:100%;"),
        actionButton("career_save_btn", "Save", class = "bm-btn bm-btn--sm", style = "width:100%;")
      )
    ),

    # ---- Main content area -------------------------------------
    div(
      class = "career-content",
      div(
        class = "career-content__topbar",
        div(class = "career-content__title", uiOutput("career_content_title"))
      ),
      div(
        class = "career-content__body",
        uiOutput("career_tab_content")
      )
    )
  )
}

# ---- Tab content panels ------------------------------------

career_myteam_ui <- function() {
  div(
    uiOutput("squads_job"),
    uiOutput("myteam_assignment_ui"),
    uiOutput("mt_peek", class = "peek")
  )
}

career_training_ui <- function() {
  tabsetPanel(
    id = "training_gender_tabs",
    tabPanel("Men",   uiOutput("training_m")),
    tabPanel("Women", uiOutput("training_w"))
  )
}

career_calendar_ui <- function() {
  div(
    class = "calendar-layout",
    div(
      class = "calendar-left",
      tabsetPanel(
        id = "calendar_series",
        tabPanel("World Cup", uiOutput("calendar_venue_list_wc")),
        tabPanel("IBU Cup",   uiOutput("calendar_venue_list_ibu")),
        tabPanel("Juniors",   uiOutput("calendar_venue_list_junior"))
      )
    ),
    div(
      class = "calendar-right",
      uiOutput("calendar_venue_header"),
      div(class = "calendar-schedule-wrap", uiOutput("calendar_venue_schedule"))
    )
  )
}

# The arguments are the inner tabs to open, so that coming back lands where you were.
career_standings_ui <- function(series = NULL, gender_wc = NULL, gender_ibu = NULL, gender_junior = NULL) {
  div(
    class = "standings-container",
    tabsetPanel(
      id = "standings_series", selected = series,
      tabPanel(
        "World Cup",
        tabsetPanel(
          id = "standings_gender_wc", selected = gender_wc,
          tabPanel("Men",   div(style="padding-top:10px;", DT::DTOutput("standings_wc_m"))),
          tabPanel("Women", div(style="padding-top:10px;", DT::DTOutput("standings_wc_w"))),
          tabPanel("Relay", div(style="padding-top:10px;", DT::DTOutput("standings_relay_wc")))
        )
      ),
      tabPanel(
        "IBU Cup",
        tabsetPanel(
          id = "standings_gender_ibu", selected = gender_ibu,
          tabPanel("Men",   div(style="padding-top:10px;", DT::DTOutput("standings_ibu_m"))),
          tabPanel("Women", div(style="padding-top:10px;", DT::DTOutput("standings_ibu_w"))),
          tabPanel("Relay", div(style="padding-top:10px;", DT::DTOutput("standings_relay_ibu")))
        )
      ),
      tabPanel(
        "Junior Cup",
        tabsetPanel(
          id = "standings_gender_junior", selected = gender_junior,
          tabPanel("Men",   div(style="padding-top:10px;", DT::DTOutput("standings_junior_m"))),
          tabPanel("Women", div(style="padding-top:10px;", DT::DTOutput("standings_junior_w")))
        )
      ),
      tabPanel("Nations Cup", uiOutput("standings_nations")),
      tabPanel("Championships", uiOutput("standings_champs"))
    )
  )
}

career_results_ui <- function(series = NULL) {
  div(
    class = "race-results",
    div(
      class = "race-list",
      uiOutput("results_season_ui"),
      div(class = "series-tabs", radioButtons("results_series", NULL, SERIES, selected = series, inline = TRUE)),
      uiOutput("results_race_list")
    ),
    div(class = "race-results__main", uiOutput("results_race_heading"), DT::DTOutput("results_race_table"))
  )
}

# ============================================================
# Career Biathletes tab
# ============================================================
career_biathletes_ui <- function() {
  div(
    class = "bm-biathletes",
    uiOutput("biathlete_back_ui"),
    div(
      class = "bm-biathletes__search",
      selectizeInput(
        "biathlete_search",
        label = NULL,
        choices  = NULL,
        options  = list(
          placeholder = "Search any athlete by name...",
          maxOptions  = 50
        ),
        width = "100%"
      )
    ),
    # Hidden while a profile is open (app.css)
    div(class = "countries", uiOutput("country_list", class = "bm-nation-list"), uiOutput("country_teams")),
    uiOutput("biathlete_profile_ui")
  )
}

# The teams of one country (country_teams()): men and women next to each other
country_teams_ui <- function(teams, nation) {
  squad <- function(g, key) {
    a <- filter(teams, gender == g, squad == key)
    div(class = "country-squad", h3(SQUADS[[key]]),
        if (nrow(a) == 0) div(class = "country-squad__none", "No team"),
        pmap(a, function(fullName, overall_rating, age, setback, place, ...) {
          tags$button(type = "button", class = "country-row", `data-name` = fullName,
                      onclick = "Shiny.setInputValue('country_athlete', this.dataset.name, {priority: 'event'})",
                      rating_badge(overall_rating), span(class = "country-row__name", fullName), setback_chip(setback),
                      if (!is.na(age)) span(class = "country-row__age", age),
                      span(class = "country-row__place", title = paste(SQUADS[[key]], "standings"), if (!is.na(place)) ordinal(place)))
        }))
  }
  tagList(
    div(class = "country-head", HTML(flag_img(nation, height = 30)), h2(nation)),
    div(class = "country-grid", lapply(c(M = "Men", W = "Women"), \(x) div(class = "country-gender", x)) |> unname(),
        lapply(c("wc", "ibu"), \(key) lapply(c("M", "W"), squad, key = key)))
  )
}

# ============================================================
# Career Race mode
# ============================================================
career_race_ui <- function() {
  div(
    class = "mode-shell",

    # --- Normal race interface (hidden when results are shown) ---
    conditionalPanel(
      condition = "output.race_view != 'results'",
      div(
        class = "mode-topbar",
        div(class = "mode-topbar__left"),
        div(class = "mode-topbar__center", div(class = "bm-topbar__title", textOutput("career_race_label", inline = TRUE))),
        div(class = "mode-topbar__right",
          actionButton("career_exit_race_btn", "Exit Race", class = "bm-topbtn")
        )
      ),
      tabsetPanel(
        id = "career_race_tabs",
        setup_tab_ui(),
        race_tab_ui(),
        biathlete_tab_ui()
      )
    ),

    # --- Full-screen results dashboard (takes over when race ends) ---
    conditionalPanel(
      condition = "output.race_view == 'results'",
      style = "flex:1; min-height:0; display:flex; flex-direction:column;",
      results_dashboard_ui()
    )
  )
}
