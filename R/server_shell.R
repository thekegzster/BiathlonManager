server_shell <- function(input, output, session, reset_new_game = NULL, reset_career = NULL) {
  
  mode <- reactiveVal("home")  # "home" | "new_game" | "career"
  active_save_name <- reactiveVal(NULL)
  career_state <- reactiveVal(NULL)
  career_selected_nation <- reactiveVal(NULL)
  pending_delete_save <- reactiveVal(NULL)
  
  career_loaded <- reactive({
    !is.null(career_state())
  })
  
  output$app_shell <- renderUI({
    switch(
      mode(),
      home     = home_screen_ui(),
      new_game = new_game_ui(),
      career_setup = career_team_select_ui(),
      career   = career_ui(),
      career_race = career_race_ui(),
      career_team_select = career_team_select_screen_ui()
    )
  })
  
  session$userData$set_mode <- function(new_mode) {
    mode(new_mode)
  }
  
  session$userData$get_mode <- function() mode()
  
  show_career_main_modal <- function() {
    showModal(htmltools::tagAppendAttributes(modalDialog(
      title = "Career Mode",
      easyClose = TRUE,
      footer = tagList(
        actionButton(
          "career_modal_close",
          "Close",
          class = "bm-btn bm-btn--ghost",
          onclick = "Shiny.removeModal();"
        )
      ),
      tags$div(
        style = "display:flex; gap:12px; flex-wrap:wrap;",
        actionButton("career_new_btn",  "New Career",  class = "bm-btn bm-btn--primary bm-btn--lg"),
        actionButton("career_load_btn", "Load Career", class = "bm-btn bm-btn--lg")
      )
    ), class = "bm-modal"))
  }
  
  # -------------------------
  # Home -> New Game
  # -------------------------
  observeEvent(input$home_new_game, {
    mode("new_game")
    updateTabsetPanel(session, "new_game_tabs", selected = "Setup")
  }, ignoreInit = TRUE)
  
  # -------------------------
  # Home -> Career
  # -------------------------
  observeEvent(input$home_career, {
    show_career_main_modal()
  }, ignoreInit = TRUE)
  
  # -------------------------
  # Back & Cancel Buttons
  # -------------------------
  observeEvent(input$career_new_back, {
    removeModal()
    show_career_main_modal()
  }, ignoreInit = TRUE)
  
  observeEvent(input$career_load_back, {
    removeModal()
    show_career_main_modal()
  }, ignoreInit = TRUE)
  
  observeEvent(input$career_modal_close, {
    removeModal()
    mode("home")
  }, ignoreInit = TRUE)
  
  # -------------------------
  # Career -> New Game
  # -------------------------
  observeEvent(input$career_new_btn, {
    removeModal()
    
    showModal(htmltools::tagAppendAttributes(modalDialog(
      title = "Start New Career",
      easyClose = FALSE,
      footer = tagList(
        actionButton(
          "career_new_back",
          "Back",
          class = "bm-btn bm-btn--ghost"
        ),
        actionButton(
          "career_create_confirm",
          "Create",
          class = "bm-btn bm-btn--primary"
        )
      ),
      textInput("career_save_name", "Save name", placeholder = "e.g., Charlie_2026"),
      textInput("career_player_name", "Manager name", placeholder = "e.g., Charlie"),
      checkboxInput("career_allow_overwrite", "Allow overwrite if save exists", FALSE),
      tags$div(
        style="margin-top:10px; color: rgba(255,255,255,0.65); font-weight:700;",
        "Tip: letters/numbers/spaces/underscore/dash are allowed."
      )
    ), class = "bm-modal"))
    
  }, ignoreInit = TRUE)
  
  observeEvent(input$career_create_confirm, {
    save_name_raw <- input$career_save_name %||% ""
    player_name_raw <- input$career_player_name %||% ""
    
    save_name <- sanitize_save_name(save_name_raw)
    player_name <- trimws(player_name_raw)
    
    if (!nzchar(save_name)) {
      showNotification("Please enter a save name.", type = "error")
      return()
    }
    if (!nzchar(player_name)) {
      showNotification("Please enter a manager name.", type = "error")
      return()
    }
    
    path <- career_save_path(save_name)
    if (file.exists(path) && !isTRUE(input$career_allow_overwrite)) {
      showNotification("That save already exists. Enable overwrite or choose a different name.", type = "error")
      return()
    }
    
    # Create a fresh state and persist
    st <- default_career_state(player_name = player_name, save_name = save_name)
    save_career_state(st)
    
    # Activate in memory and enter career
    active_save_name(save_name)
    
    st$ui <- st$ui %||% list()
    if (!nzchar(st$ui$view_nat %||% "")) {
      if (nzchar(st$roster$nation %||% "")) {
        st$ui$view_nat <- st$roster$nation
      }
    }
    
    career_state(st)
    
    career_selected_nation(NULL)
    removeModal()
    mode("career_setup")
    
    showNotification(paste0("Career created: ", save_name), type = "message")
  }, ignoreInit = TRUE)
  
  # Are You Sure Delete Button
  observeEvent(input$career_delete_btn, {
    req(input$career_save_pick)
    save_name <- sanitize_save_name(input$career_save_pick)
    
    pending_delete_save(save_name)
    
    showModal(htmltools::tagAppendAttributes(modalDialog(
      title = "Delete Career?",
      easyClose = FALSE,
      footer = tagList(
        actionButton(
          "career_delete_cancel",
          "Cancel",
          class = "bm-btn bm-btn--ghost",
          onclick = "Shiny.removeModal();"
        ),
        actionButton(
          "career_delete_confirm",
          "Yes, delete",
          class = "bm-btn bm-btn--danger"
        )
      ),
      tags$p(style="color: rgba(255,255,255,0.80); font-weight:700;",
             "This will permanently delete the career save:"),
      tags$div(style = "font-weight:950; margin-top:8px; letter-spacing:0.4px;", save_name),
      tags$p(style="margin-top:12px; color: rgba(255,255,255,0.65); font-weight:700;",
             "This cannot be undone.")
    ), class = "bm-modal"))
    
  }, ignoreInit = TRUE)
  
  observeEvent(input$career_delete_confirm, {
    save_name <- pending_delete_save()
    req(save_name)
    
    ok <- tryCatch(
      delete_career_state(save_name),
      error = function(e) FALSE
    )
    
    pending_delete_save(NULL)
    removeModal()  # closes the confirmation modal
    
    if (!ok) {
      showNotification("Delete failed (save may already be missing).", type = "error")
      return()
    }
    
    showNotification(paste0("Deleted career: ", save_name), type = "message")
    
    # If the deleted save is currently loaded, clear it
    if (identical(active_save_name(), save_name)) {
      active_save_name(NULL)
      career_state(NULL)
      career_selected_nation(NULL)
      mode("home")
    }
    
    # Re-open / refresh the Load modal with updated choices
    saves <- list_career_saves()
    if (nrow(saves) == 0) {
      showModal(htmltools::tagAppendAttributes(modalDialog(
        title = "Load Career",
        "No saved careers found yet.",
        footer = tagList(
          actionButton(
            "career_modal_close",
            "Close",
            class = "bm-btn bm-btn--ghost"
          )
        ),
        easyClose = TRUE
      ), class = "bm-modal"))
      return()
    }
    
    choices <- stats::setNames(
      saves$save_name,
      paste0(saves$save_name, "  —  ", format(saves$modified, "%Y-%m-%d %H:%M"))
    )
    
    showModal(htmltools::tagAppendAttributes(modalDialog(
      title = "Load Career",
      easyClose = FALSE,
      footer = tagList(
        actionButton(
          "career_load_back",
          "Back",
          class = "bm-btn bm-btn--ghost"
        ),
        actionButton(
          "career_delete_btn",
          "Delete",
          class = "bm-btn bm-btn--danger"
        ),
        actionButton(
          "career_load_confirm",
          "Load",
          class = "bm-btn bm-btn--primary"
        )
      ),
      selectInput("career_save_pick", "Choose a save", choices = choices)
    ), class = "bm-modal"))
  }, ignoreInit = TRUE)
  
  # -------------------------
  # Career -> Load Game
  # -------------------------
  observeEvent(input$career_load_btn, {
    removeModal()
    
    saves <- list_career_saves()
    
    if (nrow(saves) == 0) {
      showModal(htmltools::tagAppendAttributes(modalDialog(
        title = "Load Career",
        "No saved careers found yet.",
        footer = tagList(
          actionButton(
            "career_modal_close",
            "Close",
            class = "bm-btn bm-btn--ghost",
            onclick = "Shiny.removeModal();"
          )
        ),
        easyClose = TRUE
      ), class = "bm-modal"))
      return()
    }
    
    choices <- stats::setNames(
      saves$save_name,
      paste0(saves$save_name, "  —  ", format(saves$modified, "%Y-%m-%d %H:%M"))
    )
    
    showModal(htmltools::tagAppendAttributes(modalDialog(
      title = "Load Career",
      easyClose = FALSE,
      footer = tagList(
        actionButton(
          "career_load_back",
          "Back",
          class = "bm-btn bm-btn--ghost",
          onclick = "Shiny.removeModal();"
        ),
        actionButton(
          "career_delete_btn",
          "Delete",
          class = "bm-btn bm-btn--danger"
        ),
        actionButton(
          "career_load_confirm",
          "Load",
          class = "bm-btn bm-btn--primary"
        )
      ),
      selectInput("career_save_pick", "Choose a save", choices = choices)
    ), class = "bm-modal"))
  }, ignoreInit = TRUE)
  
  observeEvent(input$career_load_confirm, {
    req(input$career_save_pick)
    save_name <- sanitize_save_name(input$career_save_pick)
    
    st <- tryCatch(
      load_career_state(save_name),
      error = function(e) {
        showNotification(paste("Failed to load save:", e$message), type = "error")
        NULL
      }
    )
    if (is.null(st)) return()
    
    active_save_name(save_name)
    career_state(st)
    
    removeModal()
    # If no nation set, force the team-select setup screen
    if (is.null(st$roster$nation) || !nzchar(st$roster$nation)) {
      career_selected_nation(NULL)
      mode("career_setup")
    } else {
      career_selected_nation(st$roster$nation)
      mode("career")
    }
    
    showNotification(paste0("Loaded career: ", save_name), type = "message")
  }, ignoreInit = TRUE)
  
  # -------------------------
  # New Game -> Home
  # -------------------------
  observeEvent(input$back_to_home_from_new, {
    if (!is.null(reset_new_game)) reset_new_game()
    mode("home")
  }, ignoreInit = TRUE)
  
  # -------------------------
  # Career -> Home
  # -------------------------
  observeEvent(input$back_to_home_from_career, {
    if (!is.null(reset_career)) reset_career()
    
    active_save_name(NULL)
    career_state(NULL)
    
    mode("home")
  }, ignoreInit = TRUE)
  
  # -------------------------
  # Setup -> Home
  # -------------------------
  observeEvent(input$back_to_home_from_career_setup, {
    active_save_name(NULL)
    career_state(NULL)
    career_selected_nation(NULL)
    mode("home")
  }, ignoreInit = TRUE)
  
  # -------------------------
  # Career Setup
  # -------------------------
  career_field_df <- reactive({
    req(exists("combined_df", inherits = TRUE))
    get("combined_df", inherits = TRUE)
  })
  
  # Build list of nations
  career_nations <- reactive({
    df <- career_field_df()
    ns <- sort(unique(df$nation))
    ns[nzchar(ns)]
  })
  
  # Render the left list of nations with flags
  output$career_nation_list <- renderUI({
    ns <- career_nations()
    sel <- career_selected_nation()
    
    tags$div(
      class = "bm-nation-list",
      lapply(ns, function(nat) {
        btn_id <- paste0("pick_nat_", nat)
        cls <- paste("bm-nation", if (identical(sel, nat)) "is-selected" else "")
        
        tags$button(
          id = btn_id,
          type = "button",
          class = cls,
          onclick = sprintf(
            "Shiny.setInputValue('%s', '%s', {priority: 'event'})",
            btn_id, nat
          ),
          tags$div(
            class = "bm-nation__flagwrap",
            tags$img(
              src = paste0("CountryFlags/", nat, ".png"),
              class = "bm-flag",
              onerror = "this.style.display='none';"
            )
          ),
          tags$div(
            class = "bm-nation__meta",
            tags$div(class = "bm-nation__code", nat)
          )
        )
      })
    )
  })
  
  # When any nation button is clicked, store selection
  observe({
    ns <- career_nations()
    lapply(ns, function(nat) {
      btn_id <- paste0("pick_nat_", nat)
      observeEvent(input[[btn_id]], {
        career_selected_nation(nat)
        
        # Store the viewed nation in career_state so other modules can read it
        st <- career_state()
        if (!is.null(st)) {
          st$ui <- st$ui %||% list()
          st$ui$view_nat <- nat
          career_state(st)
        }
      }, ignoreInit = TRUE)
    })
  })
  
  # Right panel: roster tables for selected nation
  output$career_roster_panel <- renderUI({
    nat <- career_selected_nation()
    
    if (is.null(nat) || !nzchar(nat)) {
      return(tags$div(
        class = "bm-empty bm-empty--right",
        tags$div(class="bm-h2", "Pick a nation")
      ))
    }
    
    tags$div(
      class = "bm-roster",
      tags$div(class = "bm-roster__top",
               tags$div(class="bm-h2", paste0("Team ", nat))
      ),
      tags$div(
        class = "bm-roster__grid",
        tags$div(class="bm-roster__col",
                 tags$div(class="bm-roster__title", "Men"),
                 DT::DTOutput("career_men_roster")
        ),
        tags$div(class="bm-roster__col",
                 tags$div(class="bm-roster__title", "Women"),
                 DT::DTOutput("career_women_roster")
        )
      )
    )
  })
  
  career_roster_for_nation <- reactive({
    nat <- career_selected_nation()
    req(nat)
    
    df <- career_field_df() |>
      filter(nation == nat)

    df <- df |>
      mutate(overall_rating = round(as.numeric(overall_rating), 0))
    
    
    df
  })
  
  output$career_men_roster <- renderDT({
    df <- career_roster_for_nation() |>
      filter(gender == "M") |>
      arrange(desc(overall_rating)) |> 
      transmute(
        Name = fullName,
        Rating = overall_rating
      ) |> 
      slice_head(n=15)
    
    DT::datatable(
      df,
      rownames = FALSE,
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE
      ),
      class = "bm-dt"
    )
  }, server = FALSE)
  
  output$career_women_roster <- renderDT({
    df <- career_roster_for_nation() |>
      filter(gender == "W") |>
      arrange(desc(overall_rating)) |> 
      transmute(
        Name = fullName,
        Rating = overall_rating
      ) |> 
      slice_head(n=15)
    
    DT::datatable(
      df,
      rownames = FALSE,
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE
      ),
      class = "bm-dt"
    )
  }, server = FALSE)
  
  
  # Create Game: write chosen nation + roster into career_state and save
  observeEvent(input$career_create_game_btn, {
    req(career_state())
    nat <- career_selected_nation()
    req(nat)
    
    st <- career_state()
    
    df_nat <- career_roster_for_nation()
    
    st$roster$nation <- nat
    st$roster$athletes <- df_nat
    st$ui <- st$ui %||% list()
    st$ui$view_nat <- nat
    
    career_state(st)
    save_career_state(st)
    
    mode("career")
    showNotification(paste0("Career created with team ", nat, "."), type = "message")
  }, ignoreInit = TRUE)
  
  # If your career server logic lives elsewhere (e.g., server_career.R),
  # you can assign these handles into parent.frame() so other modules can use them.
  .state <- environment()
  assign("career_state", career_state, envir = parent.frame())
  assign("career_loaded", career_loaded, envir = parent.frame())
  assign("active_save_name", active_save_name, envir = parent.frame())
  assign("career_selected_nation", career_selected_nation, envir = parent.frame())
}
