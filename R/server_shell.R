# App shell: switches between screens and handles creating/loading careers.
# Returns the shared career state for the other career modules.
server_shell <- function(input, output, session, race) {

  mode             <- reactiveVal("home")
  career_state     <- reactiveVal(NULL)
  selected_nation  <- reactiveVal(NULL)

  session$userData$set_mode <- mode
  session$userData$get_mode <- function() mode()

  output$app_shell <- renderUI({
    switch(
      mode(),
      home               = home_screen_ui(),
      new_game_team      = new_game_team_ui(),
      new_game           = new_game_ui(isolate(race$team())),
      career_setup       = career_team_select_ui(),
      career             = career_ui(),
      career_race        = career_race_ui(),
      career_season      = season_screen_ui(),
      career_team_select = career_team_select_screen_ui()
    )
  })

  # Career mode is in the nation's colours, from the moment it is picked
  observe({
    nation <- if (startsWith(mode(), "career")) career_state()$roster$nation else ""
    if (identical(mode(), "career_setup")) nation <- selected_nation()
    session$sendCustomMessage("nation_theme", nation_theme(norm_code(nation %||% "")) %||% list())
  })

  # Opening a career always starts at HQ
  enter_career <- function() {
    session$userData$go_career_tab("HQ")
    mode("career")
  }

  go_home <- function() {
    career_state(NULL)
    selected_nation(NULL)
    reset_race(race)
    mode("home")
  }

  observeEvent(input$back_to_home_from_team, go_home())
  observeEvent(input$back_to_home_from_new, go_home())
  observeEvent(input$back_to_home_from_career, go_home())
  observeEvent(input$back_to_home_from_career_setup, go_home())

  observeEvent(input$home_new_game, mode("new_game_team"))

  # ---------------------------------------------------------------
  # Career dialogs
  # ---------------------------------------------------------------
  modal_button <- function(id, label, style = "ghost") {
    actionButton(id, label, class = paste0("bm-btn bm-btn--", style))
  }
  show_career_modal <- function(title, ..., footer, easyClose = FALSE) {
    showModal(tagAppendAttributes(
      modalDialog(title = title, ..., footer = footer, easyClose = easyClose),
      class = "bm-modal"
    ))
  }

  show_career_menu <- function() {
    show_career_modal(
      "Career Mode",
      tags$div(
        style = "display:flex; gap:12px; flex-wrap:wrap;",
        actionButton("career_new_btn",  "New Career",  class = "bm-btn bm-btn--primary bm-btn--lg"),
        actionButton("career_load_btn", "Load Career", class = "bm-btn bm-btn--lg")
      ),
      footer = modal_button("career_modal_close", "Close"), easyClose = TRUE
    )
  }

  show_load_modal <- function() {
    saves <- list_career_saves()
    if (nrow(saves) == 0) {
      show_career_modal("Load Career", "No saved careers found yet.",
                        footer = modal_button("career_modal_close", "Close"), easyClose = TRUE)
      return()
    }
    choices <- setNames(
      saves$save_name,
      paste0(saves$save_name, "  \u2014  ", format(saves$modified, "%Y-%m-%d %H:%M"))
    )
    show_career_modal(
      "Load Career",
      selectInput("career_save_pick", "Choose a save", choices = choices),
      footer = tagList(
        modal_button("career_menu_back",    "Back"),
        modal_button("career_delete_btn",   "Delete", "danger"),
        modal_button("career_load_confirm", "Load",   "primary")
      )
    )
  }

  observeEvent(input$home_career, show_career_menu())
  observeEvent(input$career_menu_back, show_career_menu())
  observeEvent(input$career_modal_close, removeModal())
  observeEvent(input$career_load_btn, show_load_modal())

  observeEvent(input$career_new_btn, {
    show_career_modal(
      "Start New Career",
      textInput("career_save_name", "Save name", placeholder = "e.g., Charlie_2026"),
      textInput("career_player_name", "Manager name", placeholder = "e.g., Charlie"),
      checkboxInput("career_allow_overwrite", "Allow overwrite if save exists", FALSE),
      tags$div(
        style = "margin-top:10px; color: rgba(255,255,255,0.65); font-weight:700;",
        "Tip: letters/numbers/spaces/underscore/dash are allowed."
      ),
      footer = tagList(
        modal_button("career_menu_back",      "Back"),
        modal_button("career_create_confirm", "Create", "primary")
      )
    )
  })

  observeEvent(input$career_create_confirm, {
    save_name   <- sanitize_save_name(input$career_save_name)
    player_name <- trimws(input$career_player_name)

    if (!nzchar(save_name)) {
      showNotification("Please enter a save name.", type = "error")
      return()
    }
    if (!nzchar(player_name)) {
      showNotification("Please enter a manager name.", type = "error")
      return()
    }
    if (file.exists(career_save_path(save_name)) && !input$career_allow_overwrite) {
      showNotification("That save already exists. Enable overwrite or choose a different name.", type = "error")
      return()
    }

    st <- default_career_state(player_name = player_name, save_name = save_name)
    save_career_state(st)
    career_state(st)
    selected_nation(NULL)

    removeModal()
    mode("career_setup")
    showNotification(paste0("Career created: ", save_name), type = "message")
  })

  observeEvent(input$career_load_confirm, {
    save_name <- req(input$career_save_pick)
    st <- tryCatch(load_career_state(save_name), error = function(e) {
      showNotification(paste("Failed to load save:", conditionMessage(e)), type = "error")
      NULL
    })
    req(st)

    st <- ensure_rivals(st)
    if (nzchar(norm_code(st$roster$nation))) st <- ensure_goals(ensure_team(ensure_calendar_in_state(st)))
    career_state(st)
    selected_nation(st$roster$nation)
    removeModal()

    # A save without a nation was never finished: go back to picking one
    if (!is.null(st$offseason) || !is.null(st$job$talks)) mode("career_season")
    else if (nzchar(st$roster$nation %||% "")) enter_career()
    else mode("career_setup")
    showNotification(paste0("Loaded career: ", save_name), type = "message")
  })

  pending_delete <- reactiveVal(NULL)

  observeEvent(input$career_delete_btn, {
    pending_delete(req(input$career_save_pick))
    show_career_modal(
      "Delete Career?",
      tags$p(style = "color: rgba(255,255,255,0.80); font-weight:700;",
             "This will permanently delete the career save:"),
      tags$div(style = "font-weight:950; margin-top:8px; letter-spacing:0.4px;", pending_delete()),
      tags$p(style = "margin-top:12px; color: rgba(255,255,255,0.65); font-weight:700;",
             "This cannot be undone."),
      footer = tagList(
        modal_button("career_delete_cancel",  "Cancel"),
        modal_button("career_delete_confirm", "Yes, delete", "danger")
      )
    )
  })
  observeEvent(input$career_delete_cancel, show_load_modal())

  observeEvent(input$career_delete_confirm, {
    save_name <- req(pending_delete())
    pending_delete(NULL)
    if (delete_career_state(save_name)) {
      showNotification(paste0("Deleted career: ", save_name), type = "message")
    } else {
      showNotification("Delete failed (save may already be missing).", type = "error")
    }
    show_load_modal()
  })

  # ---------------------------------------------------------------
  # Career setup: pick a nation
  # ---------------------------------------------------------------
  output$career_nation_list <- renderUI({
    nation_buttons(unique(combined_df$nation), "career_nat_pick", isolate(selected_nation()))
  })

  observeEvent(input$career_nat_pick, selected_nation(input$career_nat_pick))

  output$career_roster_panel <- renderUI({
    nat <- selected_nation()
    if (is.null(nat)) {
      return(tags$div(class = "bm-empty bm-empty--right", tags$div(class = "bm-h2", "Pick a nation")))
    }
    tags$div(
      class = "bm-roster",
      tags$div(class = "bm-roster__top", tags$div(class = "bm-h2", paste0("Team ", nat))),
      tags$div(
        class = "bm-roster__grid",
        tags$div(class = "bm-roster__col",
                 tags$div(class = "bm-roster__title", "Men"), DTOutput("career_men_roster")),
        tags$div(class = "bm-roster__col",
                 tags$div(class = "bm-roster__title", "Women"), DTOutput("career_women_roster"))
      )
    )
  })

  nation_roster <- reactive({
    combined_df |>
      filter(nation == req(selected_nation())) |>
      mutate(overall_rating = round(overall_rating))
  })

  roster_table <- function(g) {
    renderDT({
      nation_roster() |>
        filter(gender == g) |>
        arrange(desc(overall_rating)) |>
        slice_head(n = 15) |>
        select(Name = fullName, Rating = overall_rating) |>
        DT::datatable(rownames = FALSE, class = "bm-dt",
                      options = list(dom = "t", paging = FALSE, ordering = FALSE))
    }, server = FALSE)
  }
  output$career_men_roster   <- roster_table("M")
  output$career_women_roster <- roster_table("W")

  observeEvent(input$career_create_game_btn, {
    if (is.null(selected_nation())) {
      showNotification("Pick a nation first.", type = "warning")
      return()
    }
    st <- req(career_state())
    st$roster$nation <- selected_nation()
    st <- ensure_goals(ensure_team(first_budgets(ensure_calendar_in_state(st))))
    career_state(st)
    save_career_state(st)

    # The first budget comes before the first season
    mode("career_season")
    showNotification(paste0("Career created with team ", selected_nation(), "."), type = "message")
  })

  list(career_state = career_state)
}
