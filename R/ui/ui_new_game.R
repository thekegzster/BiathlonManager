# Race type selected when the race setup screen opens
DEFAULT_RACE_TYPE <- "IN"

# e.g. "NOR Men"
team_name <- function(gender, nation) paste(nation, if (gender == "M") "Men" else "Women")

# Clickable list of nations; the clicked code is sent to `input_id`. The
# highlight moves in the browser, so the list keeps its scroll position.
nation_buttons <- function(nations, input_id, selected = NULL) {
  lapply(sort(nations), function(nat) {
    tags$button(
      type    = "button",
      class   = paste("bm-nation", if (identical(selected, nat)) "is-selected"),
      onclick = sprintf(
        "setActive('.bm-nation', el => el === this, 'is-selected'); Shiny.setInputValue('%s', '%s', {priority: 'event'})",
        input_id, nat
      ),
      tags$div(
        class = "bm-nation__flagwrap",
        tags$img(src = paste0("CountryFlags/", nat, ".png"), class = "bm-flag",
                 onerror = "this.style.display='none';")
      ),
      tags$div(class = "bm-nation__meta", tags$div(class = "bm-nation__code", nat))
    )
  })
}

# One athlete on the team selection screen (called with a row of combined_df)
squad_card <- function(fullName, overall_rating, ski_rating, shoot_accuracy_rating,
                       shoot_speed_rating, ...) {
  headshot <- headshot_src(fullName)
  stat <- function(label, value) {
    tags$span(class = "bm-pill", paste(label, coalesce(as.character(round(value)), "--")))
  }
  tags$div(
    class = "bm-squad__card",
    if (is.null(headshot)) tags$div(class = "bm-squad__photo")
    else tags$img(class = "bm-squad__photo", src = headshot, alt = "", loading = "lazy"),
    tags$div(
      class = "bm-squad__info",
      tags$div(class = "bm-squad__name", fullName),
      tags$div(class = "bm-squad__stats",
               stat("Ski", ski_rating), stat("Acc", shoot_accuracy_rating), stat("Spd", shoot_speed_rating))
    ),
    ovr_badge(overall_rating)
  )
}

# Quick race, step 1: choose your team
new_game_team_ui <- function() {
  tags$div(
    class = "bm-career",
    tags$div(class = "bm-career__header", tags$div(class = "bm-h1", "Choose Your Team")),
    tags$div(
      class = "bm-career__body",
      tags$div(
        class = "bm-panel bm-panel--left bm-panel--team",
        uiOutput("team_gender_buttons", class = "bm-genders"),
        tags$div(class = "bm-panel__title", "Nation"),
        uiOutput("team_nation_list", class = "bm-nation-list")
      ),
      tags$div(
        class = "bm-panel bm-panel--right bm-panel--squad",
        uiOutput("team_squad", class = "bm-squad-wrap"),
        tags$div(
          class = "bm-actions",
          actionButton("back_to_home_from_team", "Back", class = "bm-btn"),
          uiOutput("team_continue_ui", inline = TRUE)
        )
      )
    )
  )
}

# Quick race, step 2: set up and run the race
new_game_ui <- function(team) {
  div(
    class = "mode-shell",

    # Normal race interface (hidden when results are shown)
    conditionalPanel(
      condition = "output.race_view != 'results'",
      div(
        class = "mode-topbar",
        actionButton("back_to_home_from_new", "Home")
      ),
      tabsetPanel(
        id = "new_game_tabs",
        setup_tab_ui(team),
        race_tab_ui(),
        biathlete_tab_ui()
      )
    ),

    # Full-screen results dashboard
    conditionalPanel(
      condition = "output.race_view == 'results'",
      style = "flex:1; min-height:0; display:flex; flex-direction:column;",
      results_dashboard_ui()
    )
  )
}
