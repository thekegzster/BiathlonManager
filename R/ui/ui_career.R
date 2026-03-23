# R/ui/ui_career.R

# ============================================================
# Career Setup — nation selection (initial screen)
# ============================================================
career_team_select_ui <- function() {
  tags$div(
    class = "bm-career",
    tags$div(
      class = "bm-career__header",
      tags$div(class = "bm-h1", "Career Setup")
    ),
    tags$div(
      class = "bm-career__body",
      tags$div(
        class = "bm-panel bm-panel--left",
        tags$div(class = "bm-panel__title", "Select your nation"),
        tags$div(class = "bm-nation-list", uiOutput("career_nation_list"))
      ),
      tags$div(
        class = "bm-panel bm-panel--right",
        uiOutput("career_roster_panel"),
        tags$div(
          class = "bm-actions",
          actionButton("career_create_game_btn", "Create Career →", class = "bm-btn bm-btn--primary bm-btn--lg"),
          actionButton("back_to_home_from_career_setup", "Back", class = "bm-btn")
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
    div(
      class = "mode-topbar",
      div(class = "mode-topbar__left",
        actionButton("career_team_back", "← Back", class = "bm-topbtn")
      ),
      div(class = "mode-topbar__center",
        tags$div(class = "bm-topbar__title", uiOutput("career_team_select_race_label"))
      ),
      div(class = "mode-topbar__right",
        actionButton("career_team_simulate", "Simulate", class = "bm-topbtn"),
        actionButton("career_team_race", "Full Race →", class = "bm-topbtn")
      )
    ),
    div(
      style = "flex:1; overflow:hidden; padding:16px; display:flex; flex-direction:column;",
      uiOutput("career_team_select_ui", style = "flex:1; display:flex; flex-direction:column;")
    )
  )
}

# ============================================================
# Main Career UI — PCM-style sidebar layout
# ============================================================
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
        tags$button(class = "career-nav-item active", id = "nav_hq",
          "HQ",
          onclick = "Shiny.setInputValue('career_nav', 'HQ', {priority: 'event'})"
        ),
        tags$button(class = "career-nav-item", id = "nav_myteam",
          "My Team",
          onclick = "Shiny.setInputValue('career_nav', 'My Team', {priority: 'event'})"
        ),
        tags$button(class = "career-nav-item", id = "nav_training",
          "Training",
          onclick = "Shiny.setInputValue('career_nav', 'Training', {priority: 'event'})"
        ),
        div(class = "career-nav-divider"),
        tags$button(class = "career-nav-item", id = "nav_calendar",
          "Calendar",
          onclick = "Shiny.setInputValue('career_nav', 'Calendar', {priority: 'event'})"
        ),
        tags$button(class = "career-nav-item", id = "nav_standings",
          "Standings",
          onclick = "Shiny.setInputValue('career_nav', 'Standings', {priority: 'event'})"
        ),
        tags$button(class = "career-nav-item", id = "nav_biathletes",
          "Biathletes",
          onclick = "Shiny.setInputValue('career_nav', 'Biathletes', {priority: 'event'})"
        )
      ),
      div(
        class = "career-sidebar__actions",
        actionButton("back_to_home_from_career", "← Home", class = "bm-btn bm-btn--ghost bm-btn--sm", style = "width:100%;"),
        actionButton("career_advance_week_btn",  "Advance →", class = "bm-btn bm-btn--primary bm-btn--sm", style = "width:100%;"),
        actionButton("career_save_btn", "Save", class = "bm-btn bm-btn--sm", style = "width:100%;")
      )
    ),

    # ---- Main content area -------------------------------------
    div(
      class = "career-content",
      div(
        class = "career-content__topbar",
        div(class = "career-content__title", uiOutput("career_content_title")),
        uiOutput("career_content_topbar_right")
      ),
      div(
        class = "career-content__body",
        uiOutput("career_tab_content")
      )
    )
  )
}

# ---- Tab content panels ------------------------------------

career_hq_ui <- function() {
  div(
    class = "hq-grid",

    # Row 1 — Upcoming races (wide) + Season Progress (narrow)
    div(
      class = "hq-card hq-card--wide",
      div(class = "hq-card__header",
        div(class = "hq-card__title", "Upcoming Races")
      ),
      div(class = "hq-card__body",
        uiOutput("hq_upcoming_races")
      )
    ),
    div(
      class = "hq-card",
      div(class = "hq-card__header",
        div(class = "hq-card__title", "Season Overview")
      ),
      div(class = "hq-card__body hq-card__body--scroll",
        uiOutput("hq_season_progress")
      )
    ),

    # Row 2 — WC Standings (wide) + Recent Results (narrow)
    div(
      class = "hq-card hq-card--wide",
      div(class = "hq-card__header",
        div(class = "hq-card__title", "World Cup Standings — Top 8")
      ),
      div(class = "hq-card__body",
        uiOutput("hq_standings_snapshot")
      )
    ),
    div(
      class = "hq-card",
      div(class = "hq-card__header",
        div(class = "hq-card__title", "Last Race — Top 5")
      ),
      div(class = "hq-card__body",
        uiOutput("hq_recent_results")
      )
    ),

    # Row 3 — Team Form (full width)
    div(
      class = "hq-card hq-card--full",
      div(class = "hq-card__header",
        div(class = "hq-card__title", "Team Form"),
        div(style = "font-size:11px; color:var(--text-dim);", uiOutput("hq_team_nation_label"))
      ),
      div(class = "hq-card__body",
        uiOutput("hq_team_form")
      )
    )
  )
}

career_myteam_ui <- function() {
  div(
    uiOutput("myteam_team_header"),
    uiOutput("myteam_assignment_ui"),
    div(
      class = "mt-squad-section",
      div(class = "mt-squad-section__title", "Full Squad Stats"),
      div(
        class = "bm-roster__grid",
        div(class = "bm-roster__col",
          div(class = "bm-roster__title", "Men"),
          DT::DTOutput("myteam_men")
        ),
        div(class = "bm-roster__col",
          div(class = "bm-roster__title", "Women"),
          DT::DTOutput("myteam_women")
        )
      )
    )
  )
}

career_training_ui <- function() {
  div(
    div(
      style = "margin-bottom:14px; display:flex; align-items:center; justify-content:space-between;",
      div(
        style = "font-size:13px; color:var(--text-muted);",
        "Assign a training focus to each athlete. Effects apply when you advance the week."
      ),
      actionButton("training_save_btn", "Apply Training Plans", class = "bm-btn bm-btn--primary bm-btn--sm")
    ),
    tabsetPanel(
      id = "training_gender_tabs",
      tabPanel("Men",   div(style = "padding-top:12px;", uiOutput("training_cards_m"))),
      tabPanel("Women", div(style = "padding-top:12px;", uiOutput("training_cards_w")))
    )
  )
}

career_calendar_ui <- function() {
  div(
    class = "bm-career__body",
    div(
      class = "bm-panel bm-panel--left",
      div(class = "bm-panel__title", "Schedule"),
      div(
        class = "bm-nation-list",
        tabsetPanel(
          id = "calendar_series",
          tabPanel("World Cup", uiOutput("calendar_venue_list_wc")),
          tabPanel("IBU Cup",   uiOutput("calendar_venue_list_ibu"))
        )
      )
    ),
    div(
      class = "bm-panel bm-panel--right",
      uiOutput("calendar_venue_header"),
      DT::DTOutput("calendar_venue_schedule")
    )
  )
}

career_standings_ui <- function() {
  div(
    class = "standings-container",
    tabsetPanel(
      id = "standings_series",
      tabPanel(
        "World Cup",
        tabsetPanel(
          id = "standings_gender_wc",
          tabPanel("Men",   div(style="padding-top:10px;", DT::DTOutput("standings_wc_m"))),
          tabPanel("Women", div(style="padding-top:10px;", DT::DTOutput("standings_wc_w")))
        )
      ),
      tabPanel(
        "IBU Cup",
        tabsetPanel(
          id = "standings_gender_ibu",
          tabPanel("Men",   div(style="padding-top:10px;", DT::DTOutput("standings_ibu_m"))),
          tabPanel("Women", div(style="padding-top:10px;", DT::DTOutput("standings_ibu_w")))
        )
      )
    )
  )
}

# ============================================================
# Career Biathletes tab
# ============================================================
career_biathletes_ui <- function() {
  div(
    class = "bm-biathletes",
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
    uiOutput("biathlete_profile_ui")
  )
}

# ============================================================
# Biathlete tab (used inside race modes)
# ============================================================
biathlete_tab_ui <- function() {
  tabPanel(
    "Biathlete",
    tags$div(
      class = "mode-shell bm-bio",
      tags$div(
        class = "bm-bio__search",
        selectizeInput(
          "bio_search",
          "Search biathlete",
          choices = NULL,
          options = list(placeholder = "Type a name…")
        ),
        tags$div(
          class = "bm-bio__tip",
          style = "font-size:11px; color:var(--text-dim); margin-top:4px;",
          "Tip: double-click an athlete in Startlist / Leaderboard to jump here."
        )
      ),
      tags$div(style = "height: 12px;"),
      uiOutput("biathlete_page")
    )
  )
}

# ============================================================
# Career Race mode
# ============================================================
career_race_ui <- function() {
  div(
    class = "mode-shell",
    div(
      class = "mode-topbar",
      div(class = "mode-topbar__left",
        uiOutput("career_race_label")
      ),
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
  )
}
