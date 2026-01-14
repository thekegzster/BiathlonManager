server_career <- function(input, output, session, career_state) {
  
  # Flag to debounce autosaves
  save_pending <- reactiveVal(FALSE)
  
  request_save <- function() {
    save_pending(TRUE)
  }
  
  # Expose request_save so feature modules can trigger it
  session$userData$request_career_save <- request_save
  
  # Manual save button (immediate save)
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
  
  # Debounced autosave (fires after changes settle)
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
