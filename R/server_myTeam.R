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
    ovr <- as.integer(round(as.numeric(row$overall_rating %||% 0)))
    ski <- as.integer(round(as.numeric(row$ski_rating %||% 0)))
    acc <- as.integer(round(as.numeric(row$shoot_accuracy_rating %||% 0)))

    ovr_cls <- if (ovr >= 90) "mt-card__ovr--plat"
               else if (ovr >= 80) "mt-card__ovr--gold"
               else if (ovr >= 70) "mt-card__ovr--silver"
               else if (ovr >= 60) "mt-card__ovr--bronze"
               else "mt-card__ovr--gray"

    ski_pct <- paste0(min(100L, max(0L, ski)), "%")
    acc_pct <- paste0(min(100L, max(0L, acc)), "%")

    tags$div(
      class = "mt-card",
      tags$div(
        class = "mt-card__top",
        tags$div(class = paste("mt-card__ovr", ovr_cls), as.character(ovr)),
        tags$div(class = "mt-card__name", row$fullName)
      ),
      tags$div(
        class = "mt-card__stats",
        tags$div(
          class = "mt-card__stat",
          tags$span(class = "mt-card__stat-lbl", "SKI"),
          tags$div(class = "mt-card__bar",
            tags$div(class = "mt-card__bar-fill mt-card__bar-fill--ski",
                     style = paste0("width:", ski_pct))
          ),
          tags$span(class = "mt-card__stat-val", as.character(ski))
        ),
        tags$div(
          class = "mt-card__stat",
          tags$span(class = "mt-card__stat-lbl", "ACC"),
          tags$div(class = "mt-card__bar",
            tags$div(class = "mt-card__bar-fill mt-card__bar-fill--acc",
                     style = paste0("width:", acc_pct))
          ),
          tags$span(class = "mt-card__stat-val", as.character(acc))
        )
      )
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

    # capacity fill %
    m_pct <- min(100L, round(length(m_wc) / max(1L, m_spots) * 100L))
    w_pct <- min(100L, round(length(w_wc) / max(1L, w_spots) * 100L))
    m_full <- length(m_wc) >= m_spots
    w_full <- length(w_wc) >= w_spots

    tags$div(
      class = "mt-assign",
      tags$div(
        class = "mt-assign__info",
        tags$span(class = "mt-assign__tip",
          "Drag athletes between World Cup and IBU squads. World Cup capacity is enforced automatically."
        )
      ),

      tags$div(
        class = "mt-assign__grid",

        # ── MEN ──────────────────────────────────────────────────
        tags$div(
          class = "mt-assign__col",
          tags$div(
            class = "mt-assign__col-header",
            tags$div(class = "mt-assign__col-title", "Men"),
            tags$div(
              class = "mt-assign__col-cap",
              tags$span(class = "mt-cap__label",
                paste0(length(m_wc), " / ", m_spots, " WC spots")
              ),
              tags$div(class = "mt-cap__bar",
                tags$div(
                  class = paste("mt-cap__fill",
                                if (m_full) "mt-cap__fill--full" else "mt-cap__fill--ok"),
                  style = paste0("width:", m_pct, "%")
                )
              )
            )
          ),
          sortable::bucket_list(
            header = NULL,
            group_name = "myteam_m",
            orientation = "horizontal",
            class = "mt-bucket",
            sortable::add_rank_list(
              text = "World Cup",
              labels = men$labels[m_wc],
              input_id = "myteam_m_wc"
            ),
            sortable::add_rank_list(
              text = "IBU Cup",
              labels = men$labels[m_ibu],
              input_id = "myteam_m_ibu"
            )
          )
        ),

        # ── WOMEN ────────────────────────────────────────────────
        tags$div(
          class = "mt-assign__col",
          tags$div(
            class = "mt-assign__col-header",
            tags$div(class = "mt-assign__col-title", "Women"),
            tags$div(
              class = "mt-assign__col-cap",
              tags$span(class = "mt-cap__label",
                paste0(length(w_wc), " / ", w_spots, " WC spots")
              ),
              tags$div(class = "mt-cap__bar",
                tags$div(
                  class = paste("mt-cap__fill",
                                if (w_full) "mt-cap__fill--full" else "mt-cap__fill--ok"),
                  style = paste0("width:", w_pct, "%")
                )
              )
            )
          ),
          sortable::bucket_list(
            header = NULL,
            group_name = "myteam_w",
            orientation = "horizontal",
            class = "mt-bucket",
            sortable::add_rank_list(
              text = "World Cup",
              labels = women$labels[w_wc],
              input_id = "myteam_w_wc"
            ),
            sortable::add_rank_list(
              text = "IBU Cup",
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
  
  
  # Shared DT renderer for a gender
  render_squad_dt <- function(g) {
    DT::renderDT({
      st    <- career_state()
      asg_g <- st$roster$assignments[[g]] %||% list(wc = character(), ibu = character())
      wc_ids <- asg_g$wc %||% character()

      df <- my_team_df() |>
        filter(gender == g) |>
        arrange(desc(overall_rating)) |>
        transmute(
          Squad  = ifelse(fullName %in% wc_ids, "WC", "IBU"),
          Name   = fullName,
          Ski    = ski_rating,
          Acc    = shoot_accuracy_rating,
          Prone  = paste0(round(prone  * 100L), "%"),
          Stand  = paste0(round(stand  * 100L), "%"),
          Speed  = shoot_speed_rating,
          OVR    = overall_rating
        )

      DT::datatable(
        df,
        rownames  = FALSE,
        escape    = TRUE,
        selection = list(mode = "single", target = "row"),
        options   = list(
          dom       = "t",
          paging    = FALSE,
          ordering  = TRUE,
          autoWidth = FALSE,
          scrollX   = TRUE,
          order     = list(list(7L, "desc")),
          columnDefs = list(
            list(targets = 0L, className = "dt-center", width = "48px"),
            list(targets = 1L, className = "dt-left",   width = "200px"),
            list(targets = c(2L, 3L, 6L, 7L), className = "dt-right", width = "54px"),
            list(targets = c(4L, 5L),          className = "dt-center", width = "68px")
          )
        ),
        class = "bm-dt bm-dt--myteam bm-dt--squad"
      ) |>
        DT::formatStyle(
          "Squad",
          backgroundColor = DT::styleEqual(
            c("WC", "IBU"),
            c("rgba(212,170,58,0.15)", "rgba(56,189,248,0.10)")
          ),
          color = DT::styleEqual(
            c("WC", "IBU"),
            c("#D4AA3A", "#38bdf8")
          ),
          fontWeight   = "700",
          fontSize     = "11px",
          borderRadius = "4px"
        ) |>
        DT::formatStyle(
          "OVR",
          backgroundColor = DT::styleInterval(
            c(60, 70, 80, 90),
            c("rgba(74,85,104,0.22)",
              "rgba(192,112,48,0.20)",
              "rgba(184,192,200,0.16)",
              "rgba(212,170,58,0.18)",
              "rgba(104,197,234,0.18)")
          ),
          color = DT::styleInterval(
            c(60, 70, 80, 90),
            c("#6B7A8D", "#C07030", "#B8C0C8", "#D4AA3A", "#B8E6FF")
          ),
          fontWeight = "800",
          textAlign  = "center"
        ) |>
        DT::formatStyle(
          "Ski",
          color = DT::styleInterval(
            c(60, 70, 80, 90),
            c("#6B7A8D", "#C07030", "#B8C0C8", "#D4AA3A", "#B8E6FF")
          )
        ) |>
        DT::formatStyle(
          "Acc",
          color = DT::styleInterval(
            c(60, 70, 80, 90),
            c("#6B7A8D", "#C07030", "#B8C0C8", "#D4AA3A", "#B8E6FF")
          )
        ) |>
        DT::formatStyle(
          "Speed",
          color = DT::styleInterval(
            c(60, 70, 80, 90),
            c("#6B7A8D", "#C07030", "#B8C0C8", "#D4AA3A", "#B8E6FF")
          )
        )
    }, server = FALSE)
  }

  output$myteam_men   <- render_squad_dt("M")
  output$myteam_women <- render_squad_dt("W")

  # --- Click row in My Team → go to Biathlete profile ---
  observeEvent(input$myteam_men_rows_selected, {
    sel <- input$myteam_men_rows_selected
    if (!length(sel)) return()
    df <- my_team_df() |> dplyr::filter(gender == "M") |> dplyr::arrange(dplyr::desc(overall_rating))
    if (nrow(df) >= sel[1]) {
      name <- df$fullName[[sel[1]]]
      if (nzchar(name %||% "") && is.function(session$userData$go_biathlete))
        session$userData$go_biathlete(name)
    }
  }, ignoreNULL = TRUE, ignoreInit = TRUE)

  observeEvent(input$myteam_women_rows_selected, {
    sel <- input$myteam_women_rows_selected
    if (!length(sel)) return()
    df <- my_team_df() |> dplyr::filter(gender == "W") |> dplyr::arrange(dplyr::desc(overall_rating))
    if (nrow(df) >= sel[1]) {
      name <- df$fullName[[sel[1]]]
      if (nzchar(name %||% "") && is.function(session$userData$go_biathlete))
        session$userData$go_biathlete(name)
    }
  }, ignoreNULL = TRUE, ignoreInit = TRUE)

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
          tags$div(class = "bm-myteam__label", "My Team"),
          tags$div(class = "bm-myteam__code", nat)
        )
      )
    )
  })
  
}
