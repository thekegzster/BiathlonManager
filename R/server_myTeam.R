# R/server_myTeam.R
server_myTeam <- function(input, output, session, career_state, nation_scores, selected_nat = NULL) {

  ui_bump <- reactiveVal(0L)
  
  # --- Helper: pull nation + spots per gender
  my_team_nation <- reactive({
    st <- career_state()
    if (is.null(st)) return(NULL)
    
    # Prefer the roster nation (selected team) for My Team
    nat_roster <- st$roster$nation %||% ""
    nat_roster <- toupper(trimws(nat_roster))
    if (nzchar(nat_roster)) return(nat_roster)
    
    # fallback to view_nat only if roster nation isn't set
    nat_view <- st$ui$view_nat %||% ""
    nat_view <- toupper(trimws(nat_view))
    if (nzchar(nat_view)) return(nat_view)
    
    NULL
  })
  
  request_autosave <- function() {
    fn <- session$userData$request_career_save
    if (is.function(fn)) fn()
  }
  
  # -----------------------------
  # Spots lookup (NEW, robust)
  # -----------------------------
  
  # Clean + validate nation_scores once (reactive-safe)
  spots_table <- reactive({
    ns <- if (is.function(nation_scores)) nation_scores() else nation_scores
    req(is.data.frame(ns))
    req(all(c("nat", "gender", "spots") %in% names(ns)))
    
    ns2 <- ns |>
      transmute(
        nat    = toupper(trimws(.data$nat)),
        gender = toupper(trimws(.data$gender)),
        spots  = suppressWarnings(as.integer(.data$spots))
      ) |>
      filter(nzchar(.data$nat), nzchar(.data$gender)) |>
      distinct(.data$nat, .data$gender, .keep_all = TRUE)
    
    ns2
  })
  
  spots_keyed <- reactive({
    st <- spots_table()
    stats::setNames(st$spots, paste0(st$nat, "|", st$gender))
  })
  
  # Public helper used everywhere else in this module
  spots_for_gender <- function(g) {
    nat <- my_team_nation()
    req(nat)
    
    g <- toupper(trimws(g))
    nat <- toupper(trimws(nat))
    
    key <- paste0(nat, "|", g)
    vec <- spots_keyed()
    
    s <- unname(vec[[key]])
    
    if (is.null(s) || length(s) != 1L || is.na(s)) {
      showNotification(
        paste0("No nation_scores match for nat=", nat, " gender=", g,
               ". Using fallback cap=6. Check nation_scores_2526.csv."),
        type = "warning",
        duration = 6
      )
      s <- 6L
    }
    
    s <- as.integer(s)
    if (is.na(s) || s < 0L) s <- 0L
    s
  }
  
  
  
  # Pull roster data from career_state
  my_team_df <- reactive({
    nat <- my_team_nation()
    req(nat)
    
    st <- career_state()
    df <- NULL
    
    if (!is.null(st$roster$athletes)) {
      df <- st$roster$athletes
    } else {
      req(exists("combined_df", inherits = TRUE))
      df <- get("combined_df", inherits = TRUE) |>
        filter(nation == nat)
    }
    
    req(is.data.frame(df))
    req(all(c("fullName", "gender") %in% names(df)))
    
    # overall_rating must exist; if it doesn't, create NA to avoid crashing
    if (!("overall_rating" %in% names(df))) {
      df$overall_rating <- NA_real_
    }
    
    df |>
      mutate(
        overall_rating = round(as.numeric(overall_rating), 0)
      )
  })
  
  # --- Helper: build the draggable "card" label
  athlete_card <- function(row) {
    tags$div(
      class = "bm-athcard bm-athcard--simple",
      tags$div(class = "bm-athcard__name", row$fullName)
    )
  }
  
  # --- Build lists (ids + labels) for a gender
  labels_for_gender <- function(g) {
    df <- my_team_df() |>
      filter(gender == g) |>
      arrange(desc(overall_rating))
    
    ids <- df$fullName
    labs <- lapply(seq_len(nrow(df)), \(i) athlete_card(df[i, , drop = FALSE]))
    names(labs) <- ids
    list(ids = ids, labels = labs)
  }
  
  # --- Persist assignments inside career_state
  ensure_assignment_state <- function(st, g, all_ids) {
    st$roster$assignments <- st$roster$assignments %||% list()
    
    st$roster$assignments[[g]] <- st$roster$assignments[[g]] %||% list(wc = character(), ibu = character())
    
    wc <- st$roster$assignments[[g]]$wc %||% character()
    ibu <- st$roster$assignments[[g]]$ibu %||% character()
    
    # remove ids not in roster
    wc <- wc[wc %in% all_ids]
    ibu <- ibu[ibu %in% all_ids]
    ibu <- setdiff(ibu, wc)
    
    # put any unassigned into IBU by default
    unassigned <- setdiff(all_ids, c(wc, ibu))
    ibu <- c(ibu, unassigned)
    
    st$roster$assignments[[g]]$wc <- wc
    st$roster$assignments[[g]]$ibu <- ibu
    st
  }
  
  observeEvent(list(my_team_nation(), my_team_df()), {
    nat <- my_team_nation()
    req(nat)
    
    men   <- labels_for_gender("M")
    women <- labels_for_gender("W")
    
    st <- career_state() %||% list(roster = list())
    st <- ensure_assignment_state(st, "M", men$ids)
    st <- ensure_assignment_state(st, "W", women$ids)
    
    # --- ENFORCE CAPS ON NATION CHANGE / RELOAD
    m_cap <- spots_for_gender("M")
    w_cap <- spots_for_gender("W")
    
    m_res <- enforce_capacity(
      g = "M",
      wc_ids  = st$roster$assignments$M$wc,
      ibu_ids = st$roster$assignments$M$ibu,
      cap     = m_cap,
      all_ids = men$ids
    )
    
    w_res <- enforce_capacity(
      g = "W",
      wc_ids  = st$roster$assignments$W$wc,
      ibu_ids = st$roster$assignments$W$ibu,
      cap     = w_cap,
      all_ids = women$ids
    )
    
    st$roster$assignments$M$wc  <- m_res$wc
    st$roster$assignments$M$ibu <- m_res$ibu
    st$roster$assignments$W$wc  <- w_res$wc
    st$roster$assignments$W$ibu <- w_res$ibu
    
    career_state(st)
    ui_bump(ui_bump() + 1L)
  }, ignoreInit = FALSE)
  
  
  # --- UI for drag/drop bins
  output$myteam_assignment_ui <- renderUI({
    ui_bump()
    
    nat <- my_team_nation()
    req(nat)
    
    men <- labels_for_gender("M")
    women <- labels_for_gender("W")
    
    st <- career_state()
    req(!is.null(st))
    st$roster$assignments <- st$roster$assignments %||% list()
    
    m_wc  <- st$roster$assignments$M$wc  %||% character()
    m_ibu <- st$roster$assignments$M$ibu %||% character()
    w_wc  <- st$roster$assignments$W$wc  %||% character()
    w_ibu <- st$roster$assignments$W$ibu %||% character()
    
    m_spots <- spots_for_gender("M")
    w_spots <- spots_for_gender("W")

    tags$div(
      class = "bm-assign",
      tags$div(
        class = "bm-assign__subtitle",
        paste0(
          "Drag athletes into World Cup or IBU. World Cup capacity: Men ",
          m_spots, ", Women ", w_spots, "."
        )
      ),
      
      tags$div(
        class = "bm-assign__grid",
        
        # MEN
        tags$div(
          class = "bm-assign__col",
          tags$div(class = "bm-assign__coltitle", paste0("Men (WC spots: ", m_spots, ")")),
          sortable::bucket_list(
            header = NULL,
            group_name = "myteam_m",
            orientation = "horizontal",
            sortable::add_rank_list(
              text = "World Cup",
              labels = men$labels[m_wc],
              input_id = "myteam_m_wc"
            ),
            sortable::add_rank_list(
              text = "IBU",
              labels = men$labels[m_ibu],
              input_id = "myteam_m_ibu"
            )
          )
        ),
        
        # WOMEN
        tags$div(
          class = "bm-assign__col",
          tags$div(class = "bm-assign__coltitle", paste0("Women (WC spots: ", w_spots, ")")),
          sortable::bucket_list(
            header = NULL,
            group_name = "myteam_w",
            orientation = "horizontal",
            sortable::add_rank_list(
              text = "World Cup",
              labels = women$labels[w_wc],
              input_id = "myteam_w_wc"
            ),
            sortable::add_rank_list(
              text = "IBU",
              labels = women$labels[w_ibu],
              input_id = "myteam_w_ibu"
            )
          )
        )
      )
    )
  })
  
  # --- Capacity enforcement: if WC exceeds spots, spill extras into IBU
  enforce_capacity <- function(g, wc_ids, ibu_ids, cap, all_ids) {
    wc_ids <- wc_ids %||% character()
    ibu_ids <- ibu_ids %||% character()
    
    wc_ids <- wc_ids[wc_ids %in% all_ids]
    ibu_ids <- ibu_ids[ibu_ids %in% all_ids]
    
    # Ensure no duplicates across lists
    ibu_ids <- setdiff(ibu_ids, wc_ids)
    
    if (length(wc_ids) > cap) {
      overflow <- wc_ids[(cap + 1):length(wc_ids)]
      wc_ids <- wc_ids[1:cap]
      ibu_ids <- c(overflow, ibu_ids)
    }
    
    # Everyone must be in one of the two bins
    unassigned <- setdiff(all_ids, c(wc_ids, ibu_ids))
    ibu_ids <- c(ibu_ids, unassigned)
    
    list(wc = wc_ids, ibu = ibu_ids)
  }
  
  observeEvent(input$myteam_m_wc, {
    men <- labels_for_gender("M")
    cap <- spots_for_gender("M")
    
    res <- enforce_capacity(
      g = "M",
      wc_ids = input$myteam_m_wc,
      ibu_ids = input$myteam_m_ibu,
      cap = cap,
      all_ids = men$ids
    )
    
    st <- career_state()
    st <- ensure_assignment_state(st, "M", men$ids)
    st$roster$assignments$M$wc <- res$wc
    st$roster$assignments$M$ibu <- res$ibu
    
    career_state(st)
    request_autosave()
    
    # Re-render UI so bins reflect enforced order/cap
    ui_bump(ui_bump() + 1L)
  }, ignoreInit = TRUE)
  
  observeEvent(input$myteam_w_wc, {
    women <- labels_for_gender("W")
    cap <- spots_for_gender("W")
    
    res <- enforce_capacity(
      g = "W",
      wc_ids = input$myteam_w_wc,
      ibu_ids = input$myteam_w_ibu,
      cap = cap,
      all_ids = women$ids
    )
    
    st <- career_state()
    st <- ensure_assignment_state(st, "W", women$ids)
    st$roster$assignments$W$wc <- res$wc
    st$roster$assignments$W$ibu <- res$ibu
    
    career_state(st)
    request_autosave()
    
    ui_bump(ui_bump() + 1L)
  }, ignoreInit = TRUE)
  
  
  output$myteam_men <- DT::renderDT({
    df <- my_team_df() |>
      filter(gender == "M") |>
      arrange(desc(overall_rating)) |>
      transmute(
        Name = fullName,
        `Ski` = ski_rating,
        `Acc` = shoot_accuracy_rating,
        `Prone %` = paste0(round(prone * 100), "%"),
        `Stand %` = paste0(round(stand * 100), "%"),
        `Speed` = shoot_speed_rating,
        `OVR` = overall_rating
      )
    
    DT::datatable(
      df,
      rownames = FALSE,
      escape = TRUE,
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = TRUE,
        autoWidth = FALSE,
        scrollX = TRUE,
        order = list(list(6, "desc")),
        columnDefs = list(
          list(targets = 0, className = "dt-left"),
          list(targets = c(1, 2, 5, 6), className = "dt-right"),
          list(targets = c(3, 4), className = "dt-center"),
          list(targets = 0, width = "220px"),
          list(targets = c(1, 2, 5, 6), width = "80px"),
          list(targets = c(3, 4), width = "90px")
        )
      ),
      class = "bm-dt bm-dt--myteam"
    ) |>
      # Subtle emphasis on Overall
      DT::formatStyle(
        "OVR",
        fontWeight = "1000"
      )
  }, server = FALSE)
  
  output$myteam_women <- DT::renderDT({
    df <- my_team_df() |>
      filter(gender == "W") |>
      arrange(desc(overall_rating)) |>
      transmute(
        Name = fullName,
        `Ski` = ski_rating,
        `Acc` = shoot_accuracy_rating,
        `Prone %` = paste0(round(prone * 100), "%"),
        `Stand %` = paste0(round(stand * 100), "%"),
        `Speed` = shoot_speed_rating,
        `OVR` = overall_rating
      )
    
    DT::datatable(
      df,
      rownames = FALSE,
      escape = TRUE,
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = TRUE,
        autoWidth = FALSE,
        scrollX = TRUE,
        order = list(list(6, "desc")),
        columnDefs = list(
          list(targets = 0, className = "dt-left"),
          list(targets = c(1, 2, 5, 6), className = "dt-right"),
          list(targets = c(3, 4), className = "dt-center"),
          list(targets = 0, width = "220px"),
          list(targets = c(1, 2, 5, 6), width = "80px"),
          list(targets = c(3, 4), width = "90px")
        )
      ),
      class = "bm-dt bm-dt--myteam"
    ) |>
      # Subtle emphasis on Overall
      DT::formatStyle(
        "OVR",
        fontWeight = "1000"
      )
  }, server = FALSE)
  
  output$myteam_team_header <- renderUI({
    st <- career_state()
    nat <- st$roster$nation %||% ""
    req(nzchar(nat))
    
    flag_src <- paste0("CountryFlags/", nat, ".png")
    
    tags$div(
      class = "bm-myteam__header",
      tags$div(
        class = "bm-myteam__left",
        tags$div(
          class = "bm-myteam__flagwrap",
          tags$img(src = flag_src, class = "bm-flag", alt = nat)
        ),
        tags$div(
          tags$div(class = "bm-myteam__label", "Selected Team"),
          tags$div(class = "bm-myteam__code", nat)
        )
      )
    )
  })
  
}
