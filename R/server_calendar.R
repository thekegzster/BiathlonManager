server_calendar <- function(input, output, session, career_state) {
  
  # ---- Guards / expectations ----
  if (!exists("venue_details", inherits = TRUE)) {
    stop("server_calendar: venue_details not found. Ensure venue_details.R is sourced.")
  }
  
  # These should exist (you pasted them). If you later move them into a utils file,
  # keep these names or update the checks.
  if (!exists("create_venue_schedules", inherits = TRUE)) {
    stop("server_calendar: create_venue_schedules() not found.")
  }
  if (!exists("create_season_race_calendar", inherits = TRUE)) {
    stop("server_calendar: create_season_race_calendar() not found.")
  }
  
  vd <- get("venue_details", inherits = TRUE)
  
  # ---- Small helpers ----
  short_race_label <- function(rt) {
    # Keep concise, game-like
    switch(
      rt,
      SP  = "Sprint",
      PU  = "Pursuit",
      IN  = "Individual",
      RL  = "Relay",
      MS  = "Mass Start",
      M6  = "Mass Start 60",
      MX  = "Mixed Relay",
      SMX = "Single Mixed",
      rt
    )
  }
  
  gender_label <- function(g) {
    switch(g, M = "Men's", W = "Women's", X = "Mixed", g)
  }
  
  ensure_calendar_in_state <- function(st) {
    st <- st %||% list()
    st$calendar <- st$calendar %||% list()
    st$ui <- st$ui %||% list()
    
    # If already generated, do nothing
    if (isTRUE(st$calendar$generated) &&
        is.data.frame(st$calendar$world_cup_stops %||% NULL) &&
        is.data.frame(st$calendar$ibu_cup_stops %||% NULL) &&
        is.data.frame(st$calendar$race_calendar %||% NULL)) {
      return(st)
    }
    
    # Make generation reproducible per save (preferred)
    seed <- st$calendar$seed %||% NULL
    if (is.null(seed)) {
      # deterministic-ish fallback based on save name
      save_name <- st$save_name %||% st$meta$save_name %||% ""
      if (!nzchar(save_name)) {
        seed <- as.integer(stats::runif(1, 1, 1e7))
      } else {
        seed <- sum(utf8ToInt(save_name)) * 101L
      }
      st$calendar$seed <- seed
    }
    
    withr::with_seed(seed, {
      schedules <- create_venue_schedules(vd)
      races <- create_season_race_calendar(schedules)
      
      st$calendar$world_cup_stops <- schedules$world_cup
      st$calendar$ibu_cup_stops   <- schedules$ibu_cup
      st$calendar$race_calendar   <- races
      st$calendar$generated <- TRUE
    })
    
    st
  }
  
  # ---- Initialize calendar when entering Career tabset / when state changes ----
  observe({
    st <- career_state()
    req(st)
    st2 <- ensure_calendar_in_state(st)
    
    # Only write back if we actually generated something new
    if (!isTRUE(st$calendar$generated) && isTRUE(st2$calendar$generated)) {
      career_state(st2)
      
      # Trigger autosave if your save system is wired
      if (!is.null(session$userData$request_career_save)) {
        session$userData$request_career_save()
      }
    }
  })
  
  # ---- Reactive accessors ----
  wc_stops <- reactive({
    st <- career_state(); req(st)
    st$calendar$world_cup_stops
  })
  
  ibu_stops <- reactive({
    st <- career_state(); req(st)
    st$calendar$ibu_cup_stops
  })
  
  race_calendar <- reactive({
    st <- career_state(); req(st)
    st$calendar$race_calendar
  })
  
  # Track which stop is selected (round number), separately for WC/IBU
  selected_wc_round <- reactiveVal(1L)
  selected_ibu_round <- reactiveVal(1L)
  
  # When series tab changes, keep selection stable; if invalid, reset to 1
  observeEvent(input$calendar_series, {
    series <- input$calendar_series %||% "World Cup"
    
    if (identical(series, "World Cup")) {
      max_r <- nrow(wc_stops() %||% data.frame())
      if (is.na(selected_wc_round()) || selected_wc_round() < 1L || selected_wc_round() > max_r) {
        selected_wc_round(1L)
      }
    } else {
      max_r <- nrow(ibu_stops() %||% data.frame())
      if (is.na(selected_ibu_round()) || selected_ibu_round() < 1L || selected_ibu_round() > max_r) {
        selected_ibu_round(1L)
      }
    }
  }, ignoreInit = TRUE)
  
  # ---- Venue list UI builders (left side) ----
  build_venue_list_ui <- function(stops_df, selected_round, click_input_id) {
    if (is.null(stops_df) || !is.data.frame(stops_df) || nrow(stops_df) == 0) {
      return(div(class = "bm-empty", "No venues generated yet."))
    }
    
    div(
      class = "bm-nation-list",
      lapply(seq_len(nrow(stops_df)), function(i) {
        rr <- stops_df[i, , drop = FALSE]
        is_sel <- identical(as.integer(selected_round), as.integer(rr$round))
        
        cls <- paste("bm-nation", if (is_sel) "is-selected" else "")
        
        # Use venue country for flags (your app already uses CountryFlags/<CODE>.png)
        ctry <- rr$country %||% ""
        vnm  <- rr$name %||% ""
        rid  <- rr$round %||% i
        
        tags$button(
          type = "button",
          class = cls,
          onclick = sprintf(
            "Shiny.setInputValue('%s', %d, {priority: 'event'})",
            click_input_id, as.integer(rid)
          ),
          tags$div(
            class = "bm-nation__flagwrap",
            tags$img(
              src = paste0("CountryFlags/", ctry, ".png"),
              class = "bm-flag",
              onerror = "this.style.display='none';"
            )
          ),
          tags$div(
            class = "bm-nation__meta",
            tags$div(class = "bm-nation__code", paste0("R", rid, "  •  ", ctry)),
            tags$div(class = "bm-nation__hint", vnm)
          )
        )
      })
    )
  }
  
  output$calendar_venue_list_wc <- renderUI({
    build_venue_list_ui(
      stops_df = wc_stops(),
      selected_round = selected_wc_round(),
      click_input_id = "calendar_pick_wc_round"
    )
  })
  
  output$calendar_venue_list_ibu <- renderUI({
    build_venue_list_ui(
      stops_df = ibu_stops(),
      selected_round = selected_ibu_round(),
      click_input_id = "calendar_pick_ibu_round"
    )
  })
  
  observeEvent(input$calendar_pick_wc_round, {
    selected_wc_round(as.integer(input$calendar_pick_wc_round))
    # Persist UI preference (optional)
    st <- career_state()
    if (!is.null(st)) {
      st$ui <- st$ui %||% list()
      st$ui$calendar_series <- "World Cup"
      st$ui$calendar_wc_round <- selected_wc_round()
      career_state(st)
    }
  }, ignoreInit = TRUE)
  
  observeEvent(input$calendar_pick_ibu_round, {
    selected_ibu_round(as.integer(input$calendar_pick_ibu_round))
    st <- career_state()
    if (!is.null(st)) {
      st$ui <- st$ui %||% list()
      st$ui$calendar_series <- "IBU Cup"
      st$ui$calendar_ibu_round <- selected_ibu_round()
      career_state(st)
    }
  }, ignoreInit = TRUE)
  
  # ---- Which series + round are “active” for the right-side panel ----
  active_series <- reactive({
    input$calendar_series %||% "World Cup"
  })
  
  active_round <- reactive({
    if (identical(active_series(), "World Cup")) selected_wc_round() else selected_ibu_round()
  })
  
  active_stop <- reactive({
    r <- active_round()
    if (identical(active_series(), "World Cup")) {
      df <- wc_stops(); req(df)
      df[df$round == r, , drop = FALSE]
    } else {
      df <- ibu_stops(); req(df)
      df[df$round == r, , drop = FALSE]
    }
  })
  
  # ---- Right-side header ----
  output$calendar_venue_header <- renderUI({
    rr <- active_stop()
    req(nrow(rr) == 1)
    
    series <- active_series()
    round  <- rr$round %||% ""
    vnm    <- rr$name %||% ""
    ctry   <- rr$country %||% ""
    lvl    <- rr$level %||% ""
    
    div(
      class = "bm-myteam__header",
      div(
        class = "bm-myteam__left",
        div(
          class = "bm-myteam__flagwrap",
          tags$img(
            src = paste0("CountryFlags/", ctry, ".png"),
            class = "bm-flag",
            onerror = "this.style.display='none';"
          )
        ),
        div(
          style = "display:flex; flex-direction:column; gap:2px;",
          div(class = "bm-myteam__label", paste0(series, " — Round ", round)),
          div(class = "bm-sub", paste0(vnm, " (", ctry, ")"))
        )
      )
    )
  })
  
  # ---- Right-side schedule table ----
  output$calendar_venue_schedule <- DT::renderDT({
    rr <- active_stop()
    req(nrow(rr) == 1)
    
    cal <- race_calendar()
    req(is.data.frame(cal), nrow(cal) > 0)
    
    series <- active_series()
    round  <- rr$round
    
    df <- cal |>
      filter(series == !!series, round == !!round) |>
      mutate(
        # Build one human-readable line per race
        display = {
          g_txt <- vapply(gender, gender_label, character(1))
          rt_txt <- vapply(race_type, short_race_label, character(1))
          
          # Pull km from getRaceDetails() when available (race_details.R)
          km_txt <- vapply(seq_len(n()), function(i) {
            g_code <- gender[i]
            rt_code <- race_type[i]
            
            # Mixed races: no km label
            if (identical(g_code, "X")) return("")
            
            # Safely try to get details
            det <- tryCatch(getRaceDetails(rt_code, g_code), error = function(e) NULL)
            if (is.null(det) || is.null(det$ski_length) || is.null(det$ski_laps)) return("")
            
            km <- det$ski_length * det$ski_laps
            paste0(" ", format(round(km, 1), nsmall = ifelse(abs(km - round(km)) < 1e-9, 0, 1)), "km")
          }, character(1))
          
          paste0(g_txt, km_txt, " ", rt_txt)
        }
      ) |>
      select(display)
    
    
    DT::datatable(
      df,
      rownames = FALSE,
      colnames = c("Schedule"),
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE
      ),
      class = "bm-dt"
    )
  }, server = FALSE)
}
