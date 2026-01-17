server_career <- function(input, output, session, career_state) {
  
  # -----------------------------
  # Time / week progression
  # -----------------------------
  ensure_time_in_state <- function(st) {
    st <- st %||% list()
    st$time <- st$time %||% list()
    
    if (is.null(st$time$week) || is.na(st$time$week)) st$time$week <- 0
    st$time$week <- as.integer(st$time$week)
    
    # Hard cap for now (Week 0..Week 11)
    if (is.null(st$time$max_week) || is.na(st$time$max_week)) st$time$max_week <- 11
    st$time$max_week <- as.integer(st$time$max_week)
    
    # Clamp to bounds
    st$time$week <- max(0, min(st$time$week, st$time$max_week))
    
    st
  }
  
  ensure_standings_in_state <- function(st) {
    st <- st %||% list()
    st$standings <- st$standings %||% list()
    
    # Placeholder points table (you will replace later)
    # place 1..60; points is placeholder (example shape)
    st$standings$points_table <- st$standings$points_table %||% data.frame(
      place  = 1:60,
      points = pmax(0, 60 - (1:60)),
      stringsAsFactors = FALSE
    )
    
    empty_tbl <- data.frame(
      rank = integer(),
      nation = character(),
      fullName = character(),
      points = numeric(),
      starts = integer(),
      wins = integer(),
      podiums = integer(),
      stringsAsFactors = FALSE
    )
    
    st$standings$world_cup <- st$standings$world_cup %||% empty_tbl
    st$standings$ibu_cup   <- st$standings$ibu_cup   %||% empty_tbl
    
    st
  }
  
  # Initialize week state for existing saves
  observe({
    st <- career_state()
    req(st)
    
    st2 <- ensure_time_in_state(st)
    st2 <- ensure_standings_in_state(st2)
    
    if (!identical(st, st2)) {
      career_state(st2)
    }
  })
  
  output$career_week_banner <- renderUI({
    st <- career_state()
    req(st)
    st <- ensure_time_in_state(st)
    div(class = "bm-week-banner", paste0("Week ", st$time$week))
  })
  
  # Flag to debounce autosaves
  save_pending <- reactiveVal(FALSE)
  
  request_save <- function() {
    save_pending(TRUE)
  }
  
  # Expose request_save so feature modules can trigger it
  session$userData$request_career_save <- request_save
  
  # Manual save button
  observeEvent(input$career_save_btn, {
    st <- career_state()
    req(st)
    
    ok <- tryCatch({
      save_career_state(st)
      TRUE
    }, error = function(e) {
      showNotification(paste("Save failed:", e$message), type = "error")
      FALSE
    })
    
    if (ok) showNotification("Saved.", type = "message", duration = 2)
  }, ignoreInit = TRUE)
  
  #Advance week button
  observeEvent(input$career_advance_week_btn, {
    st <- career_state()
    req(st)
    st <- ensure_time_in_state(st)
    
    if (st$time$week >= st$time$max_week) {
      showNotification("Already at final week.", type = "message", duration = 2)
      return()
    }
    
    st$time$week <- as.integer(st$time$week + 1L)
    
    # Move calendar selection forward with the week (Week 0 -> Round 1)
    st$ui <- st$ui %||% list()
    r <- if (st$time$week >= 1L && st$time$week <= 10L) st$time$week else 1L
    st$ui$calendar_wc_round  <- r
    st$ui$calendar_ibu_round <- r
    
    career_state(st)
    
    # Trigger autosave (debounced)
    request_save()
  }, ignoreInit = TRUE)
  
  
  # Debounced autosave
  observe({
    if (!isTRUE(save_pending())) return()
    
    # debounce window (adjust as desired)
    invalidateLater(800, session)
    
    # Only proceed if still pending after the debounce delay
    if (!isTRUE(save_pending())) return()
    save_pending(FALSE)
    
    st <- career_state()
    req(st)
    
    tryCatch(
      save_career_state(st),
      error = function(e) showNotification(paste("Autosave failed:", e$message), type = "error")
    )
  })
  
  observeEvent(input$career_exit_race_btn, {
    
    showModal(modalDialog(
      title = "Exit race setup?",
      "Are you sure you want to leave this race setup and return to HQ?",
      footer = tagList(
        modalButton("Cancel"),
        actionButton("career_exit_race_confirm", "Leave", class = "btn-primary")
      ),
      easyClose = TRUE,
      class = "bm-modal"
    ))
    
  }, ignoreInit = TRUE)
  
  observeEvent(input$career_exit_race_confirm, {
    removeModal()
    
    # Switch back to Career mode, then navigate to HQ
    if (is.function(session$userData$set_mode)) {
      session$userData$set_mode("career")
    }
    updateTabsetPanel(session, "career_tabs", selected = "HQ")
  }, ignoreInit = TRUE)
  
}
