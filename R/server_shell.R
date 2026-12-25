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
      class = "bm-modal menu-modal"
    ))
  }

  show_career_menu <- function() {
    show_career_modal(
      "Career Mode",
      tags$div(
        class = "menu-modal__choices",
        actionButton("career_new_btn",  "New Career",  class = "bm-btn bm-btn--primary bm-btn--lg"),
        actionButton("career_load_btn", "Load Career", class = "bm-btn bm-btn--lg")
      ),
      footer = modal_button("career_modal_close", "Close"), easyClose = TRUE
    )
  }

  show_load_modal <- function() {
    saves <- list_career_saves()
    if (nrow(saves) == 0) {
      show_career_modal("Load Career", "No saved careers yet.",
                        footer = modal_button("career_modal_close", "Close"), easyClose = TRUE)
      return()
    }
    choices <- setNames(
      saves$save_name,
      paste0(saves$save_name, "  \u2014  ", trimws(format(saves$modified, "%e %B, %H:%M")))
    )
    show_career_modal(
      "Load Career",
      selectInput("career_save_pick", "Career", choices = choices, width = "100%"),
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
      "New Career",
      textInput("career_player_name", "Your name", width = "100%"),
      textInput("career_save_name", "Save name", width = "100%"),
      checkboxInput("career_allow_overwrite", "Replace an older save with this name", FALSE),
      footer = tagList(
        modal_button("career_menu_back",      "Back"),
        modal_button("career_create_confirm", "Choose Nation \u2192", "primary")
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
      showNotification("Please enter your name.", type = "error")
      return()
    }
    if (file.exists(career_save_path(save_name)) && !input$career_allow_overwrite) {
      showNotification("That save already exists. Choose another name, or tick the box to replace it.", type = "error")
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
      "Delete Career",
      tags$p("Delete ", tags$b(pending_delete()), "? This cannot be undone."),
      footer = tagList(
        modal_button("career_delete_cancel",  "Cancel"),
        modal_button("career_delete_confirm", "Delete", "danger")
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
      return(tags$div(class = "bm-empty bm-empty--right", tags$div(class = "bm-h2", "Pick a nation to see your athletes")))
    }
    squad <- function(g) {
      combined_df |>
        filter(nation == nat, gender == g) |>
        mutate(across(ends_with("rating"), round)) |>
        arrange(desc(overall_rating)) |>
        slice_head(n = 15) |>
        pmap(squad_card)
    }
    tagList(
      tags$div(class = "bm-squad__header", HTML(flag_img(nat, height = 28)), tags$div(class = "bm-h2", nat)),
      tags$div(
        class = "bm-roster__grid",
        tags$div(tags$div(class = "bm-roster__title", "Men"), tags$div(class = "bm-roster__squad", squad("M"))),
        tags$div(tags$div(class = "bm-roster__title", "Women"), tags$div(class = "bm-roster__squad", squad("W")))
      )
    )
  })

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
