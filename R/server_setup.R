#R/server_setup.R
server_setup <- function(input, output, session,
                         field_events,
                         startlist_roster,
                         sim_time,
                         running,
                         results_shown,
                         race_phase,
                         sprint_results,
                         current_biathlete,
                         career_state = NULL) {
  
  norm_nat <- function(x) {
    toupper(trimws(as.character(x %||% "")))
  }

  # ------------------------------------------------------------
  # Career race mode flag (used by UI conditionalPanel)
  # ------------------------------------------------------------
  is_career_race_mode <- reactive({
    is.function(session$userData$get_mode) &&
      identical(session$userData$get_mode(), "career_race")
  })

  output$is_career_race_mode <- reactive({
    isTRUE(is_career_race_mode())
  })
  outputOptions(output, "is_career_race_mode", suspendWhenHidden = FALSE)

  # --- Spots lookup (copy of My Team logic, made reusable here)
  spots_table <- reactive({
    ns <- if (is.function(nation_scores)) nation_scores() else nation_scores
    req(is.data.frame(ns))
    req(all(c("nat", "gender", "spots") %in% names(ns)))
    
    ns |>
      transmute(
        nat    = toupper(trimws(.data$nat)),
        gender = toupper(trimws(.data$gender)),
        spots  = suppressWarnings(as.integer(.data$spots))
      ) |>
      filter(nzchar(.data$nat), nzchar(.data$gender)) |>
      distinct(.data$nat, .data$gender, .keep_all = TRUE)
  })
  
  spots_keyed <- reactive({
    st <- spots_table()
    stats::setNames(st$spots, paste0(st$nat, "|", st$gender))
  })
  
  spots_for_nat_gender <- function(nat, g, fallback = 6L) {
    nat <- toupper(trimws(nat %||% ""))
    g   <- toupper(trimws(g %||% ""))
    
    if (!nzchar(nat) || !nzchar(g)) return(as.integer(fallback))
    
    key <- paste0(nat, "|", g)
    vec <- spots_keyed()
    
    s <- unname(vec[[key]])
    
    if (is.null(s) || length(s) != 1L || is.na(s)) {
      showNotification(
        paste0("No nation_scores match for nat=", nat, " gender=", g,
               ". Using fallback cap=", fallback, "."),
        type = "warning",
        duration = 6
      )
      s <- fallback
    }
    
    s <- as.integer(s)
    if (is.na(s) || s < 0L) s <- 0L
    s
  }
  
  field_df <- reactive({
    req(input$gender)
    combined_df |> filter(gender == input$gender)
  })

  # ----------------------------
  # Career race: build locked startlist automatically (no need to click Generate Startlist)
  # Also ensures the Favorite Nation dropdown always has valid choices + selection.
  # ----------------------------
  build_career_locked_startlist <- function(series, g, race_type) {
    st <- career_state()
    req(!is.null(st))

    user_nat <- toupper(trimws(st$roster$nation %||% ""))
    req(nzchar(user_nat))

    g <- toupper(trimws(g %||% ""))
    req(nzchar(g))

    st$roster$assignments <- st$roster$assignments %||% list()
    asg <- st$roster$assignments[[g]] %||% list(wc = character(), ibu = character())

    pick <- if (identical(series, "World Cup")) (asg$wc %||% character()) else (asg$ibu %||% character())
    pick <- pick[nzchar(pick)]
    req(length(pick) > 0)

    df_all_gender <- combined_df |> filter(gender == g)
    is_ibu_v1   <- identical(series, "IBU Cup")
    wc_excl_v1  <- if (is_ibu_v1) (st$roster$assignments[[g]] %||% list())$wc %||% character() else character()
    base <- build_base_startlist(df_all_gender, nation_scores, g,
                                 max_spots_cap  = if (is_ibu_v1) 5L else Inf,
                                 is_ibu         = is_ibu_v1,
                                 player_nation  = user_nat,
                                 player_wc_excl = wc_excl_v1)
    base_other <- base |> filter(toupper(nation) != user_nat)

    locked <- df_all_gender |>
      filter(toupper(nation) == user_nat, fullName %in% pick) |>
      mutate(fullName = as.character(fullName)) |>
      mutate(.ord = match(fullName, pick)) |>
      arrange(.ord) |>
      transmute(fullName, nation, gender)

    combined <- bind_rows(locked, base_other) |>
      distinct(fullName, .keep_all = TRUE)

    # Field cap for MS/M6 (never drop locked athletes)
    field_cap <- switch(race_type, "MS" = 30, "M6" = 60, Inf)
    if (is.finite(field_cap) && nrow(combined) > field_cap) {
      n_locked <- nrow(locked)
      others <- combined |>
        filter(!(.data$fullName %in% locked$fullName))
      keep_other_n <- max(0L, as.integer(field_cap) - as.integer(n_locked))
      others_keep <- if (keep_other_n <= 0L) {
        others[0, , drop = FALSE]
      } else {
        others |> slice_sample(n = min(keep_other_n, nrow(others)))
      }
      combined <- bind_rows(locked, others_keep)
    }

    # Randomize globally so nations aren't grouped
    combined <- combined |> slice_sample(n = nrow(combined))

    combined |>
      mutate(order = row_number()) |>
      select(fullName, nation, gender, order)
  }

  observe({
    # Trigger when these inputs are programmatically set on entering the race screen.
    g <- input$gender
    rt <- input$race_type

    if (!isTRUE(is_career_race_mode())) return()
    if (!is.function(career_state)) return()

    roster <- startlist_roster()
    needs_build <- is.null(roster) || !is.data.frame(roster) || nrow(roster) == 0
    if (!needs_build) return()

    info <- last_career_race_info() %||% NULL
    # If we don't have race context yet, wait; it will be set when the user clicks Race.
    if (is.null(info) || !nzchar(info$series %||% "")) return()

    req(nation_scores)

    built <- tryCatch(
      build_career_locked_startlist(info$series, g, rt),
      error = function(e) NULL
    )

    if (!is.null(built) && is.data.frame(built) && nrow(built) > 0) {
      startlist_roster(built)

      # Always select the user's nation for highlight (works even if UI just mounted)
      st <- career_state()
      user_nat <- toupper(trimws(st$roster$nation %||% ""))
      if (nzchar(user_nat)) updateSelectizeInput(session, "fav_nation", selected = user_nat)
    }
  })

  # ----------------------------
  # Setup header: Startlist title
  # ----------------------------
  race_label_from_type <- function(rt, phase) {
    if (identical(rt, 'IN')) {
      'Individual'
    } else if (identical(rt, 'SI')) {
      'Short Individual'
    } else if (identical(rt, 'SP')) {
      'Sprint'
    } else if (identical(rt, 'PU')) {
      'Pursuit'
    } else if (identical(rt, 'MS')) {
      'Mass Start'
    } else if (identical(rt, 'M6')) {
      'Mass Start 60'
    } else if (identical(rt, 'RL')) {
      'Relay'
    } else if (identical(rt, 'SPPU')) {
      if (identical(phase, 'PURSUIT')) 'Pursuit' else 'Sprint'
    } else {
      if (is.null(rt)) '' else as.character(rt)
    }
  }

  output$startlist_title <- renderUI({
    rt    <- input$race_type
    phase <- race_phase()

    race_label <- race_label_from_type(rt, phase)

    # Distance calc (re-uses getRaceDetails())
    distance_km <- NA_real_
    if (!is.null(input$race_type) && !is.null(input$gender) && nzchar(input$gender)) {

      distance_race_type <- if (identical(input$race_type, 'SPPU')) {
        if (identical(race_phase(), 'PURSUIT')) 'PU' else 'SP'
      } else {
        input$race_type
      }

      details <- getRaceDetails(distance_race_type, input$gender)
      distance_km <- round(details$ski_length * details$ski_laps, 1)
    }

    # Venue lookup
    venue_name <- input$venue_id %||% ''
    venue_country <- ''

    if (exists('venue_details', inherits = TRUE) &&
        is.data.frame(venue_details) &&
        nrow(venue_details) > 0 &&
        !is.null(input$venue_id) && nzchar(input$venue_id)) {

      v <- venue_details |> filter(venue_id == input$venue_id) |> slice(1)

      if (nrow(v) == 1) {
        venue_name    <- v$name[[1]]    %||% venue_name
        venue_country <- v$country[[1]] %||% ''
      }
    }

    flag <- if (nzchar(venue_country)) htmltools::HTML(flag_img(venue_country, height = 18)) else NULL

    tags$div(
      class = 'bm-startlist-header',
      tags$div(
        class = 'bm-startlist-header__row',
        tags$div(
          class = 'bm-startlist-header__left',
          tags$span(class = 'bm-startlist-header__label', 'Startlist'),
          tags$span(class = 'bm-startlist-header__sep', '—'),
          tags$span(class = 'bm-startlist-header__flag', flag),
          tags$span(class = 'bm-startlist-header__venue', venue_name)
        ),
        tags$div(
          class = 'bm-startlist-header__right',
          tags$span(
            class = 'bm-startlist-header__race',
            paste0(
              race_label,
              if (!is.na(distance_km)) paste0(' ', distance_km, 'km') else ''
            )
          )
        )
      )
    )
  })

  # ----------------------------
  # Setup: card-based startlist (athletes + ratings)
  # ----------------------------
  output$startlist_cards <- renderUI({
    roster <- startlist_roster()
    sel_nat <- toupper(trimws(input$fav_nation %||% ''))

    if (is.null(roster) || nrow(roster) == 0) {
      return(tags$div(class = 'bm-empty', 'Startlist is empty. Click "Regenerate Startlist".'))
    }

    stats_df <- tryCatch(field_df(), error = function(e) NULL)

    if (!is.data.frame(stats_df) || nrow(stats_df) == 0) {
      out <- roster |>
        mutate(
          nation = toupper(trimws(as.character(nation))),
          order  = as.integer(order)
        )
    } else {
      out <- roster |>
        left_join(
          stats_df |>
            transmute(
              fullName = as.character(fullName),
              nation   = toupper(trimws(as.character(nation))),
              overall_rating,
              ski_rating,
              shoot_accuracy_rating,
              shoot_speed_rating
            ),
          by = c('fullName', 'nation')
        ) |>
        mutate(
          nation = toupper(trimws(as.character(nation))),
          order  = as.integer(order)
        )
    }
    
    # --- Career Pursuit: force bib order from pursuit_seed (Sprint rank) ---
    if (isTRUE(is_career_race_mode()) && identical(input$race_type, "PU")) {
      seed <- pursuit_seed()
      
      if (is.data.frame(seed) && nrow(seed) > 0 && all(c("fullName", "rank") %in% names(seed))) {
        
        seed_ord <- seed |>
          transmute(
            fullName  = as.character(.data$fullName),
            pu_order  = suppressWarnings(as.integer(.data$rank))
          )
        
        out <- out |>
          mutate(fullName = as.character(.data$fullName)) |>
          left_join(seed_ord, by = "fullName") |>
          mutate(
            order = dplyr::coalesce(.data$pu_order, suppressWarnings(as.integer(.data$order)))
          ) |>
          select(-.data$pu_order) |>
          arrange(.data$order)
      }
    }

    fmt_int <- function(x) {
      v <- suppressWarnings(as.integer(round(as.numeric(x), 0)))
      ifelse(is.na(v), '--', v)
    }

    is_relay <- identical(input$race_type, 'RL') && ('leg' %in% names(out))

    if (is_relay) {
      out <- out |> arrange(nation, leg)
    } else {
      out <- out |> arrange(order)
    }

    cards <- lapply(seq_len(nrow(out)), function(i) {
      nm  <- htmltools::htmlEscape(out$fullName[i] %||% '')
      nat <- htmltools::htmlEscape(out$nation[i]   %||% '')

      flag <- tryCatch(flag_img(nat, height = 18), error = function(e) '')

      ovr <- fmt_int(out$overall_rating[i])
      ski <- fmt_int(out$ski_rating[i])
      acc <- fmt_int(out$shoot_accuracy_rating[i])
      spd <- fmt_int(out$shoot_speed_rating[i])

      bib_txt <- if (is_relay && 'leg' %in% names(out)) {
        paste0('L', out$leg[i])
      } else {
        paste0('#', out$order[i])
      }

      is_hi <- nzchar(sel_nat) && identical(toupper(nat), toupper(sel_nat))

      tags$div(
        class = paste('bm-athrow', if (is_hi) 'is-highlight' else ''),
        tags$div(
          class = 'bm-athrow__left',
          tags$div(class = 'bm-athrow__flag', htmltools::HTML(flag)),
          tags$div(
            class = 'bm-athrow__namewrap',
            tags$div(class = 'bm-athrow__name', nm),
            tags$div(class = 'bm-athrow__sub', nat)
          )
        ),
        tags$div(
          class = 'bm-athrow__right',
          tags$span(class = 'bm-pill bm-pill--bib', bib_txt),
          tags$span(class = 'bm-pill bm-pill--ovr', paste0('OVR ', ovr)),
          tags$span(class = 'bm-pill', paste0('Ski ', ski)),
          tags$span(class = 'bm-pill', paste0('Acc ', acc)),
          tags$span(class = 'bm-pill', paste0('Spd ', spd))
        )
      )
    })

    tags$div(class = 'bm-startlist-cards', cards)
  })
  
  pending_career_race_info <- reactiveVal(NULL)
  pending_career_startlist <- reactiveVal(NULL)
  last_career_race_info    <- reactiveVal(NULL)
  simulate_final_df        <- reactiveVal(NULL)
  
  pending_team_pool        <- reactiveVal(NULL)
  pending_team_default     <- reactiveVal(NULL)
  pending_team_cap         <- reactiveVal(NULL)
  pursuit_seed <- reactiveVal(NULL)

  # ----------------------------
  # Career Team Select Screen (revamp: click-to-select, no checkboxes)
  # ----------------------------
  career_team_selected_names <- reactiveVal(character(0))
  career_team_table_data     <- reactiveVal(NULL)

  output$career_team_select_ui <- renderUI({
    info <- pending_career_race_info()
    pool <- pending_team_pool()
    cap  <- pending_team_cap()

    req(!is.null(info), is.data.frame(pool), nrow(pool) > 0, !is.null(cap))

    # Look up venue name + country
    vname    <- info$venue_id %||% ""
    vcountry <- ""
    if (exists("venue_details") && is.data.frame(venue_details)) {
      v <- venue_details |> dplyr::filter(.data$venue_id == (info$venue_id %||% "")) |> dplyr::slice(1)
      if (nrow(v) > 0) {
        vname    <- v$name[1]    %||% vname
        vcountry <- v$country[1] %||% ""
      }
    }

    race_label <- switch(info$race_type %||% "",
      SP = "Sprint", PU = "Pursuit", IN = "Individual", SI = "Short Individual",
      RL = "Relay", MS = "Mass Start", M6 = "Mass Start 60",
      MX = "Mixed Relay", SMX = "Single Mixed", info$race_type %||% ""
    )
    gender_label <- switch(info$gender %||% "", M = "Men's", W = "Women's", X = "Mixed", info$gender %||% "")

    div(
      class = "bm-teamselect",
      # Race info header card
      div(class = "bm-teamselect__raceinfo",
        if (nzchar(vcountry))
          div(class = "bm-teamselect__raceinfo-flag", HTML(flag_img(vcountry, height = 28)))
        else NULL,
        div(class = "bm-teamselect__raceinfo-text",
          div(class = "bm-teamselect__raceinfo-venue", vname),
          div(class = "bm-teamselect__raceinfo-meta",
            paste0(info$series %||% "", "  \u2022  Round ", info$round %||% "",
                   "  \u2022  ", gender_label, " ", race_label)
          )
        )
      ),
      # Selection bar
      div(class = "bm-teamselect__top",
        div(class = "bm-teamselect__hint",
          if (identical(info$race_type, "PU")) {
            HTML(paste0(
              "<span style='color:var(--tier-gold);font-weight:700;'>Pursuit</span>",
              "  \u2022  Only your sprint top-60 qualifiers shown  \u2022  ",
              cap, " qualified"
            ))
          } else {
            paste0("Click a row to select  \u2022  max ", cap, " athletes")
          }
        ),
        div(class = "bm-teamselect__count", textOutput("career_team_count", inline = TRUE))
      ),
      # Athlete table
      div(class = "bm-teamselect__table",
        DT::DTOutput("career_team_table")
      )
    )
  })

  output$career_team_count <- renderText({
    cap <- pending_team_cap()
    sel <- career_team_selected_names() %||% character()
    req(!is.null(cap))
    paste0(length(sel), " / ", cap, " selected")
  })

  output$career_team_table <- DT::renderDT({
    info <- pending_career_race_info()
    pool <- pending_team_pool()
    cap  <- pending_team_cap()
    def  <- pending_team_default()

    req(!is.null(info), is.data.frame(pool), nrow(pool) > 0, !is.null(cap))

    pool2 <- pool |>
      mutate(
        ovr  = suppressWarnings(as.integer(round(as.numeric(overall_rating), 0))),
        ski  = suppressWarnings(as.integer(round(as.numeric(ski_rating), 0))),
        acc  = suppressWarnings(as.integer(round(as.numeric(shoot_accuracy_rating), 0))),
        spd  = suppressWarnings(as.integer(round(as.numeric(shoot_speed_rating), 0))),
        nat  = toupper(trimws(as.character(nation))),
        name = as.character(fullName)
      ) |>
      arrange(desc(.data$ovr), .data$name)

    # Store for observers (map selected row indexes -> athlete names)
    career_team_table_data(pool2)

    # Default selection: names -> row indexes (bounded to cap)
    def2 <- intersect(def %||% character(), pool2$name)
    if (length(def2) > cap) def2 <- def2[seq_len(cap)]
    default_rows <- which(pool2$name %in% def2)

    # Initialize reactive selection (single source of truth)
    career_team_selected_names(def2)

    fmt_stat <- function(x) {
      ifelse(is.na(x), "--", as.character(x))
    }

    card_html <- vapply(seq_len(nrow(pool2)), function(i) {
      nm  <- htmltools::htmlEscape(pool2$name[i] %||% "")
      nat <- htmltools::htmlEscape(pool2$nat[i]  %||% "")

      flag <- tryCatch(flag_img(pool2$nat[i], height = 16), error = function(e) "")

      ovr <- fmt_stat(pool2$ovr[i])
      ski <- fmt_stat(pool2$ski[i])
      acc <- fmt_stat(pool2$acc[i])
      spd <- fmt_stat(pool2$spd[i])

      paste0(
        "<div class='bm-athpick bm-athpick--row'>",
        "  <div class='bm-athpick__left'>",
        "    <div class='bm-athpick__flag'>", flag, "</div>",
        "    <div class='bm-athpick__namewrap'>",
        "      <div class='bm-athpick__name'>", nm, "</div>",
        "      <div class='bm-athpick__nat'>", nat, "</div>",
        "    </div>",
        "  </div>",
        "  <div class='bm-athpick__right'>",
        "    <span class='bm-ovr'>OVR ", ovr, "</span>",
        "    <span class='bm-pill'>Ski ", ski, "</span>",
        "    <span class='bm-pill'>Acc ", acc, "</span>",
        "    <span class='bm-pill'>Spd ", spd, "</span>",
        "  </div>",
        "</div>"
      )
    }, FUN.VALUE = character(1))

    dat <- tibble::tibble(Athlete = card_html)

    DT::datatable(
      dat,
      rownames = FALSE,
      escape = FALSE,
      width = "100%",
      selection = list(mode = "multiple", selected = default_rows, target = "row"),
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        scrollX = FALSE,
        autoWidth = FALSE,
        columnDefs = list(list(targets = 0, className = "dt-left bm-teamselect-col"))
      )
    )
  }, server = FALSE)

  observeEvent(input$career_team_table_rows_selected, {
    cap <- pending_team_cap()
    pool2 <- career_team_table_data()
    req(!is.null(cap), is.data.frame(pool2))

    rows <- input$career_team_table_rows_selected %||% integer(0)

    # Enforce cap by trimming selection
    if (length(rows) > cap) {
      rows <- rows[seq_len(cap)]
      proxy <- DT::dataTableProxy("career_team_table")
      DT::selectRows(proxy, rows)
      showNotification(paste0("Max selections is ", cap, "."), type = "warning", duration = 3)
    }

    sel_names <- pool2$name[rows]
    career_team_selected_names(sel_names)
  }, ignoreInit = TRUE)
  
  # ----------------------------
  # Helper: find top-60 sprint seed for a pursuit.
  # Tries sprint_to_pursuit cache first (two key variants), then falls back
  # to st$history$results which is always stored by apply_standings_update.
  # ----------------------------
  find_sprint_top60 <- function(st, info) {
    # Primary key (includes venue_id for backward compat)
    key_v <- paste0(info$series, "|", as.character(info$round %||% ""), "|",
                    info$venue_id, "|", info$gender)
    # Secondary key (no venue_id — immune to any venue_id mismatch)
    key_nv <- paste0(info$series, "|", as.character(info$round %||% ""), "|",
                     info$gender)

    top60 <- (st$links$sprint_to_pursuit[[key_v]]$top60 %||%
              st$links$sprint_to_pursuit[[key_nv]]$top60) %||% NULL

    # Fallback: pull from race history (key = series|round|SP|gender)
    if (is.null(top60) || !is.data.frame(top60) || nrow(top60) == 0L) {
      hist_key <- paste0(info$series, "|", as.character(info$round %||% ""),
                         "|SP|", info$gender)
      hist_res <- st$history$results[[hist_key]]
      if (is.data.frame(hist_res) && nrow(hist_res) > 0L &&
          all(c("fullName", "rank", "race_seconds") %in% names(hist_res))) {
        top60 <- hist_res |>
          dplyr::filter(!is.na(.data$race_seconds)) |>
          dplyr::arrange(.data$rank) |>
          dplyr::slice_head(n = 60L) |>
          dplyr::transmute(fullName     = as.character(.data$fullName),
                           rank         = as.integer(.data$rank),
                           race_seconds = as.numeric(.data$race_seconds))
      }
    }
    top60
  }

  # ----------------------------
  # Shared launcher: advance button and calendar both use this to start a race
  # ----------------------------
  launch_career_race_from_info_fn <- function(info) {
    if (!is.list(info)) return()
    if (!nzchar(info$venue_id %||% "") || !nzchar(info$race_type %||% "") || !nzchar(info$gender %||% "")) return()

    if (identical(info$gender, "X") || info$race_type %in% c("MX", "SMX")) {
      showNotification("Mixed races not wired to Career Mode yet.", type = "message")
      return()
    }

    st <- career_state()
    if (is.null(st)) return()
    user_nat <- norm_nat(st$roster$nation %||% "")
    if (!nzchar(user_nat)) return()

    g <- toupper(trimws(info$gender))

    # Pursuit: route through team select showing only sprint-qualified athletes
    if (identical(info$race_type, "PU")) {
      top60 <- find_sprint_top60(st, info)
      if (is.null(top60) || !is.data.frame(top60) || nrow(top60) == 0) {
        showNotification("No prior Sprint results found for this Pursuit. Run the Sprint first.", type = "error", duration = 6)
        return()
      }

      top60 <- top60 |>
        mutate(fullName = as.character(fullName),
               rank     = suppressWarnings(as.integer(rank))) |>
        arrange(rank) |> slice_head(n = 60)

      pursuit_seed(top60)  # stored early; used by startlist build + GO

      df_roster <- st$roster$athletes %||% combined_df
      if (!is.data.frame(df_roster) || nrow(df_roster) == 0) df_roster <- combined_df

      eligible <- df_roster |>
        filter(gender == g,
               toupper(as.character(nation)) == user_nat,
               as.character(fullName) %in% top60$fullName) |>
        mutate(fullName = as.character(fullName)) |>
        distinct(fullName, .keep_all = TRUE)

      default_sel <- eligible$fullName
      cap <- max(1L, length(default_sel))

      pending_career_race_info(info)
      pending_team_pool(eligible)
      pending_team_default(default_sel)
      pending_team_cap(cap)
      session$userData$set_mode("career_team_select")
      return()
    }

    # Non-PU: build eligible pool and go to team select
    asg <- (st$roster$assignments %||% list())[[g]] %||% list(wc = character(), ibu = character())
    pick <- if (identical(info$series, "World Cup")) (asg$wc %||% character()) else (asg$ibu %||% character())
    pick <- pick[nzchar(pick)]

    cap <- if (identical(info$series, "World Cup")) spots_for_nat_gender(user_nat, g) else 5L

    df_roster <- st$roster$athletes %||% NULL
    if (!is.data.frame(df_roster) || nrow(df_roster) == 0) {
      df_roster <- combined_df |> filter(gender == g)
    } else {
      df_roster <- df_roster |> filter(gender == g)
    }

    eligible <- df_roster |>
      filter(toupper(nation) == user_nat) |>
      mutate(fullName = as.character(fullName)) |>
      distinct(fullName, .keep_all = TRUE)

    default_sel <- pick[pick %in% eligible$fullName]
    if (length(default_sel) > cap) default_sel <- default_sel[seq_len(cap)]

    pending_career_race_info(info)
    pending_team_pool(eligible)
    pending_team_default(default_sel)
    pending_team_cap(cap)

    session$userData$set_mode("career_team_select")
  }

  session$userData$launch_career_race_from_info <- launch_career_race_from_info_fn

  # export these reactives to the global server environment via parent frame
  .state <- environment()
  assign("field_df", field_df, envir = parent.frame())
  assign("field_events", field_events, envir = parent.frame())
  assign("startlist_roster", startlist_roster, envir = parent.frame())
  assign("sim_time", sim_time, envir = parent.frame())
  assign("running", running, envir = parent.frame())
  assign("results_shown", results_shown, envir = parent.frame())
  
  #Observer for venue
  observe({
    req(exists("venue_details", inherits = TRUE))
    req(nrow(venue_details) > 0)
    
    venue_choices <- stats::setNames(
      venue_details$venue_id,
      paste0(venue_details$name, " (", venue_details$country, ")")
    )
    
    # If user hasn't picked yet, default to OST (or first venue)
    default_vid <- if ("OST" %in% venue_details$venue_id) "OST" else venue_details$venue_id[1]
    
    updateSelectInput(
      session,
      "venue_id",
      choices = venue_choices,
      selected = isolate(input$venue_id %||% default_vid)
    )
  })
  
  #Race from career mode
  observeEvent(input$career_race_click, {
    info <- input$career_race_click
    req(is.list(info))
    req(nzchar(info$venue_id %||% ""), nzchar(info$race_type %||% ""), nzchar(info$gender %||% ""))

    # Only handle non-mixed races (M/W) here.
    if (identical(info$gender, "X") || info$race_type %in% c("MX", "SMX")) {
      showNotification("Mixed races not wired to Career Mode yet (step 2).", type = "message")
      return()
    }
    
    st <- career_state()
    req(!is.null(st))
    
    user_nat <- norm_nat(st$roster$nation %||% "")
    req(nzchar(user_nat))
    
    g <- toupper(trimws(info$gender))
    
    # Pursuit: route through team select showing only sprint-qualified athletes
    if (identical(info$race_type, "PU")) {
      top60 <- find_sprint_top60(st, info)
      if (is.null(top60) || !is.data.frame(top60) || nrow(top60) == 0) {
        showNotification("No prior Sprint results found for this Pursuit. Run the Sprint first.", type = "error", duration = 6)
        return()
      }

      top60 <- top60 |>
        mutate(fullName = as.character(fullName),
               rank     = suppressWarnings(as.integer(rank))) |>
        arrange(rank) |> slice_head(n = 60)

      pursuit_seed(top60)   # stored early; used by startlist build + GO

      df_roster <- st$roster$athletes %||% combined_df
      if (!is.data.frame(df_roster) || nrow(df_roster) == 0) df_roster <- combined_df

      eligible <- df_roster |>
        filter(gender == g,
               toupper(as.character(nation)) == user_nat,
               as.character(fullName) %in% top60$fullName) |>
        mutate(fullName = as.character(fullName)) |>
        distinct(fullName, .keep_all = TRUE)

      default_sel <- eligible$fullName
      cap <- max(1L, length(default_sel))

      pending_career_race_info(info)
      pending_team_pool(eligible)
      pending_team_default(default_sel)
      pending_team_cap(cap)
      session$userData$set_mode("career_team_select")
      return()
    }
    
    # Pull My Team picks for this gender + series
    st$roster$assignments <- st$roster$assignments %||% list()
    asg <- st$roster$assignments[[g]] %||% list(wc = character(), ibu = character())
    
    pick <- if (identical(info$series, "World Cup")) (asg$wc %||% character()) else (asg$ibu %||% character())
    pick <- pick[nzchar(pick)]
    
    wc_cap <- spots_for_nat_gender(user_nat, g)
    
    cap <- if (identical(info$series, "World Cup")) {
      wc_cap
    } else {
      6
    }

    # Eligible athletes = user's nation + gender from career roster if present
    df_roster <- st$roster$athletes %||% NULL
    if (!is.data.frame(df_roster) || nrow(df_roster) == 0) {
      df_roster <- combined_df |> filter(gender == g)
    } else {
      df_roster <- df_roster |> filter(gender == g)
    }
    
    eligible <- df_roster |>
      filter(toupper(nation) == user_nat) |>
      mutate(fullName = as.character(fullName)) |>
      distinct(fullName, .keep_all = TRUE)
    
    default_sel <- pick[pick %in% eligible$fullName]
    if (length(default_sel) > cap) default_sel <- default_sel[seq_len(cap)]
    
    pending_career_race_info(info)
    pending_team_pool(eligible)
    pending_team_default(default_sel)
    pending_team_cap(cap)
    
    session$userData$set_mode("career_team_select")
    
  }, ignoreInit = TRUE)
  
  observeEvent(input$career_team_back, {
    # Clear pending team selection state
    pending_team_pool(NULL)
    pending_team_default(NULL)
    pending_team_cap(NULL)
    pending_career_race_info(NULL)

    # Clear DT-based selection state
    career_team_selected_names(character(0))
    career_team_table_data(NULL)
    
    # Return to Career calendar view
    session$userData$set_mode("career")
    
    # If your UI uses a tabset for Career, select Calendar here
    # updateTabsetPanel(session, "career_tabs", selected = "Calendar")
  }, ignoreInit = TRUE)
  
  # -------------------------------------------------------------------
  # Inline helper: build pursuit startlist from sprint top-60
  # Called by both career_team_race and career_team_simulate when PU
  # -------------------------------------------------------------------
  build_pursuit_locked_field <- function(sel, g, user_nat) {
    seed <- pursuit_seed()
    if (is.null(seed) || !is.data.frame(seed) || nrow(seed) == 0) return(NULL)
    seed60 <- seed |>
      mutate(fullName = as.character(fullName),
             rank     = suppressWarnings(as.integer(rank))) |>
      arrange(rank) |> slice_head(n = 60)
    q_names  <- seed60$fullName
    rank_lkp <- setNames(seed60$rank, seed60$fullName)
    all_g <- combined_df |>
      filter(gender == g) |>
      mutate(fullName = as.character(fullName))
    locked_pu <- all_g |>
      filter(toupper(nation) == user_nat, fullName %in% sel, fullName %in% q_names) |>
      distinct(fullName, .keep_all = TRUE) |>
      transmute(fullName, nation = as.character(nation), gender = as.character(gender))
    rest_pu <- all_g |>
      filter(toupper(nation) != user_nat, fullName %in% q_names) |>
      distinct(fullName, .keep_all = TRUE) |>
      transmute(fullName, nation = as.character(nation), gender = as.character(gender))
    bind_rows(locked_pu, rest_pu) |>
      distinct(fullName, .keep_all = TRUE) |>
      mutate(order = as.integer(vapply(fullName,
               \(nm) rank_lkp[[nm]] %||% 999L, numeric(1)))) |>
      arrange(order)
  }

  observeEvent(input$career_team_race, {
    info <- pending_career_race_info()
    pool <- pending_team_pool()
    cap  <- pending_team_cap()
    sel  <- career_team_selected_names() %||% character()

    req(!is.null(info), is.data.frame(pool), nrow(pool) > 0, !is.null(cap))

    if (length(sel) == 0) {
      showNotification("Select at least one athlete.", type = "warning", duration = 3)
      return()
    }
    if (length(sel) > cap) sel <- sel[seq_len(cap)]

    st <- career_state()
    req(!is.null(st))

    user_nat <- toupper(trimws(st$roster$nation %||% ""))
    g <- toupper(trimws(info$gender))

    # Pursuit: build from sprint top-60 (sprint-rank order, no randomisation)
    if (identical(info$race_type, "PU")) {
      combined_pu <- build_pursuit_locked_field(sel, g, user_nat)
      if (is.null(combined_pu) || nrow(combined_pu) == 0) {
        showNotification("Sprint seed missing. Cannot build pursuit startlist.", type = "error")
        return()
      }
      session$userData$set_mode("career_race")
      updateTabsetPanel(session, "career_race_tabs", selected = "Setup")
      updateSelectInput(session, "venue_id",  selected = info$venue_id)
      updateSelectInput(session, "race_type", selected = "PU")
      updateSelectInput(session, "gender",    selected = info$gender)
      if (nzchar(user_nat)) updateSelectizeInput(session, "fav_nation", selected = user_nat)
      startlist_roster(combined_pu)
      last_career_race_info(info)
      session$userData$career_last_race_info <- info
      pending_team_pool(NULL); pending_team_default(NULL)
      pending_team_cap(NULL); pending_career_race_info(NULL)
      return()
    }

    # Build world field (everyone else) — IBU Cup excludes WC athletes
    df_all_gender <- combined_df |> filter(gender == g)
    is_ibu_go  <- identical(info$series, "IBU Cup")
    wc_excl_go <- if (is_ibu_go) (st$roster$assignments[[g]] %||% list())$wc %||% character() else character()
    base <- build_base_startlist(df_all_gender, nation_scores, g,
                                 standings      = st$standings,
                                 race_history   = st$history,
                                 max_spots_cap  = if (is_ibu_go) 5L else Inf,
                                 is_ibu         = is_ibu_go,
                                 player_nation  = user_nat,
                                 player_wc_excl = wc_excl_go)
    base_other <- base |> filter(toupper(nation) != user_nat)
    
    # Locked = selected athletes from the eligible pool, preserve order of sel
    locked <- pool |>
      filter(fullName %in% sel) |>
      mutate(.ord = match(fullName, sel)) |>
      arrange(.ord) |>
      transmute(fullName, nation, gender)
    
    combined <- bind_rows(locked, base_other) |>
      distinct(fullName, .keep_all = TRUE)
    
    # Field cap for MS/M6 (never drop locked athletes)
    field_cap <- switch(info$race_type, "MS" = 30, "M6" = 60, Inf)
    if (is.finite(field_cap) && nrow(combined) > field_cap) {
      n_locked <- nrow(locked)

      others <- combined |>
        filter(!(.data$fullName %in% locked$fullName))

      keep_other_n <- max(0L, as.integer(field_cap) - as.integer(n_locked))

      others_keep <- if (keep_other_n <= 0L) {
        others[0, , drop = FALSE]
      } else {
        others |> slice_sample(n = min(keep_other_n, nrow(others)))
      }

      combined <- bind_rows(locked, others_keep)
    }

    # Randomize the full startlist so nations aren't grouped together
    combined <- combined |> slice_sample(n = nrow(combined))
    
    combined <- combined |>
      mutate(order = row_number()) |>
      select(fullName, nation, gender, order)
    
    # Now do the SAME navigation and prefill you already do on confirm :contentReference[oaicite:13]{index=13}
    session$userData$set_mode("career_race")
    updateTabsetPanel(session, "career_race_tabs", selected = "Setup")
    updateSelectInput(session, "venue_id", selected = info$venue_id)
    updateSelectInput(session, "race_type", selected = info$race_type)
    updateSelectInput(session, "gender", selected = info$gender)
    
    if (nzchar(user_nat)) updateSelectizeInput(session, "fav_nation", selected = user_nat)
    
    startlist_roster(combined)
    last_career_race_info(info)
    session$userData$career_last_race_info <- info

    # Clear intermediate state
    pending_team_pool(NULL)
    pending_team_default(NULL)
    pending_team_cap(NULL)
    pending_career_race_info(NULL)
  }, ignoreInit = TRUE)

  # ----------------------------
  # Simulate: instant simulation, show full results modal
  # ----------------------------
  observeEvent(input$career_team_simulate, {
    info <- pending_career_race_info()
    pool <- pending_team_pool()
    cap  <- pending_team_cap()
    sel  <- career_team_selected_names() %||% character()

    req(!is.null(info), is.data.frame(pool), nrow(pool) > 0, !is.null(cap))

    if (length(sel) == 0) {
      showNotification("Select at least one athlete.", type = "warning", duration = 3)
      return()
    }
    if (length(sel) > cap) sel <- sel[seq_len(cap)]

    st <- career_state()
    req(!is.null(st))
    user_nat <- toupper(trimws(st$roster$nation %||% ""))
    g <- toupper(trimws(info$gender))

    # Pursuit simulate: build from sprint top-60 (ordered by sprint rank)
    if (identical(info$race_type, "PU")) {
      combined_sim_pu <- build_pursuit_locked_field(sel, g, user_nat)
      if (is.null(combined_sim_pu) || nrow(combined_sim_pu) == 0) {
        showNotification("Sprint seed missing. Cannot simulate pursuit.", type = "error")
        return()
      }
      # Override combined_sim binding used below
      combined_sim <- combined_sim_pu
      # Skip normal field-building and jump straight to simulation
      race_df <- apply_venue_to_field(combined_df |> filter(gender == g), info$venue_id)
      ev <- tryCatch(
        simulateFieldEvents(race_df, info$race_type,
          names = combined_sim |> arrange(order) |> pull(fullName)),
        error = function(e) NULL
      )
      if (is.null(ev)) {
        showNotification("Pursuit simulation failed.", type = "error")
        return()
      }
      # Reuse finishers logic below by jumping to the shared section
    } else {
    # Normal (non-pursuit) field build ----
    # Build field — IBU Cup excludes WC athletes (minor league separation)
    df_all_gender <- combined_df |> filter(gender == g)
    is_ibu_sim  <- identical(info$series, "IBU Cup")
    wc_excl_sim <- if (is_ibu_sim) (st$roster$assignments[[g]] %||% list())$wc %||% character() else character()
    base <- build_base_startlist(df_all_gender, nation_scores, g,
                                  standings      = st$standings,
                                  race_history   = st$history,
                                  max_spots_cap  = if (is_ibu_sim) 5L else Inf,
                                  is_ibu         = is_ibu_sim,
                                  player_nation  = user_nat,
                                  player_wc_excl = wc_excl_sim)
    base_other <- base |> filter(toupper(nation) != user_nat)

    locked <- pool |>
      filter(fullName %in% sel) |>
      mutate(.ord = match(fullName, sel)) |>
      arrange(.ord) |>
      transmute(fullName, nation, gender)

    combined_sim <- bind_rows(locked, base_other) |>
      distinct(fullName, .keep_all = TRUE) |>
      slice_sample(n = nrow(bind_rows(locked, base_other) |> distinct(fullName, .keep_all = TRUE))) |>
      mutate(order = row_number()) |>
      select(fullName, nation, gender, order)

    race_df <- apply_venue_to_field(
      combined_df |> filter(gender == g),
      info$venue_id
    )

    ev <- tryCatch(
      simulateFieldEvents(race_df, info$race_type,
        names = combined_sim |> arrange(order) |> pull(fullName)),
      error = function(e) NULL
    )

    if (is.null(ev)) {
      showNotification("Simulation failed.", type = "error")
      return()
    }
    }  # end else (non-pursuit)

    # Compute final results
    finishers <- ev |>
      dplyr::group_by(fullName, nation, start_offset) |>
      dplyr::summarise(finish_time_abs = max(t_end), .groups = "drop") |>
      dplyr::mutate(race_seconds = finish_time_abs - start_offset)

    shoot_misses <- ev |>
      dplyr::filter(checkpoint_type == "SHOOT") |>
      dplyr::group_by(fullName) |>
      dplyr::summarise(
        total_misses = sum(replace_na(misses, 0L), na.rm = TRUE),
        .groups = "drop"
      )

    leader_time <- min(finishers$race_seconds, na.rm = TRUE)

    final_df <- finishers |>
      dplyr::left_join(shoot_misses, by = "fullName") |>
      dplyr::mutate(total_misses = replace_na(total_misses, 0L)) |>
      dplyr::arrange(race_seconds) |>
      dplyr::mutate(
        rank        = dplyr::row_number(),
        gap_seconds = race_seconds - leader_time,
        gap         = ifelse(rank == 1, "\u2014", paste0("+", formatMS(gap_seconds))),
        country     = flag_img(nation, height = 16)
      ) |>
      dplyr::select(rank, country, nation, fullName, total_misses, gap, race_seconds)

    # Set current_race context so apply_standings_update can route + advance progress
    st2 <- career_state() %||% list()
    st2$calendar <- st2$calendar %||% list()
    st2$calendar$current_race <- info
    career_state(st2)

    # Apply standings (also advances calendar progress)
    if (is.function(session$userData$apply_standings_update)) {
      session$userData$apply_standings_update(final_df)
    }

    # Persist sprint results so the subsequent Pursuit can use them
    if (identical(info$race_type, "SP")) {
      # Store under two key variants so find_sprint_top60 always finds it
      key_v  <- paste0(info$series, "|", as.character(info$round %||% ""), "|",
                       info$venue_id, "|", info$gender)
      key_nv <- paste0(info$series, "|", as.character(info$round %||% ""), "|",
                       info$gender)
      sr60 <- final_df |>
        dplyr::arrange(.data$rank) |>
        dplyr::slice_head(n = 60) |>
        dplyr::transmute(
          fullName     = as.character(.data$fullName),
          rank         = as.integer(.data$rank),
          race_seconds = as.numeric(.data$race_seconds)
        )
      if (nrow(sr60) > 0) {
        st2 <- career_state() %||% list()
        st2$links <- st2$links %||% list()
        st2$links$sprint_to_pursuit <- st2$links$sprint_to_pursuit %||% list()
        entry <- list(created_at = as.character(Sys.time()), sprint_info = info, top60 = sr60)
        st2$links$sprint_to_pursuit[[key_v]]  <- entry
        st2$links$sprint_to_pursuit[[key_nv]] <- entry
        career_state(st2)
      }
    }

    # Store results and show modal
    simulate_final_df(final_df)

    venue_label <- if (exists("venue_details", inherits = TRUE) && is.data.frame(venue_details)) {
      v <- venue_details |> dplyr::filter(.data$venue_id == info$venue_id) |> dplyr::slice(1)
      if (nrow(v) > 0) v$venue[1] else info$venue_id
    } else { info$venue_id }

    race_label <- switch(info$race_type,
      "SP" = "Sprint", "PU" = "Pursuit", "IN" = "Individual",
      "MS" = "Mass Start", "RL" = "Relay", info$race_type
    )
    gender_label <- if (toupper(info$gender) == "M") "Men's" else "Women's"
    modal_title  <- paste0(gender_label, " ", race_label, " \u2014 ", venue_label,
                           " (", info$series, ")")

    showModal(modalDialog(
      title = modal_title,
      size  = "l",
      easyClose = FALSE,
      div(
        style = "margin-bottom:10px;",
        actionButton("simulate_to_hq_top", "Back to HQ \u2192",
                     class = "bm-btn bm-btn--primary bm-btn--sm")
      ),
      DT::DTOutput("simulate_results_dt"),
      footer = actionButton("simulate_to_hq", "Back to HQ \u2192",
                            class = "bm-btn bm-btn--primary")
    ))
  }, ignoreInit = TRUE)

  output$simulate_results_dt <- DT::renderDT({
    df <- simulate_final_df()
    req(!is.null(df), nrow(df) > 0)
    sel <- isolate(input$fav_nation %||% "")

    df_out <- df |>
      dplyr::mutate(highlight = (sel != "" & .data$nation == sel)) |>
      dplyr::transmute(
        rank          = .data$rank,
        country       = .data$country,
        name          = .data$fullName,
        total_misses  = .data$total_misses,
        gap           = .data$gap,
        highlight     = .data$highlight
      )

    DT::datatable(
      df_out,
      rownames  = FALSE,
      escape    = FALSE,
      colnames  = c("Rank", "Country", "Name", "Misses", "Gap", "highlight"),
      options   = list(
        dom      = "t",
        paging   = FALSE,
        ordering = FALSE,
        columnDefs = list(list(targets = 5, visible = FALSE)),
        rowCallback = DT::JS(
          "function(row, data) {",
          "  if (data[5] === true) { $(row).addClass('highlight-row'); }",
          "}"
        )
      )
    )
  })

  navigate_after_simulate <- function() {
    removeModal()
    simulate_final_df(NULL)
    pending_team_pool(NULL); pending_team_default(NULL)
    pending_team_cap(NULL); pending_career_race_info(NULL)
    career_team_selected_names(character(0)); career_team_table_data(NULL)
    session$userData$set_mode("career")
    if (is.function(session$userData$go_career_tab)) session$userData$go_career_tab("HQ")
  }

  observeEvent(input$simulate_to_hq,     navigate_after_simulate(), ignoreInit = TRUE)
  observeEvent(input$simulate_to_hq_top, navigate_after_simulate(), ignoreInit = TRUE)

  # Observer for favorite nation dropdown
  observe({
    nations <- combined_df |>
      distinct(nation) |>
      filter(!is.na(nation), nation != "") |>
      arrange(nation) |>
      pull(nation)
    
    choices <- c("— None —" = "", stats::setNames(nations, nations))
    
    current <- isolate(input$fav_nation %||% "")
    selected <- if (identical(current, "") || current %in% nations) current else ""
    
    updateSelectizeInput(session, "fav_nation", choices = choices, selected = selected)
  })
  
  #My Team UI
  output$my_team <- renderDT({
    sel <- input$fav_nation %||% ""
    roster <- startlist_roster()
    
    # Empty states
    if (sel == "") {
      return(DT::datatable(
        setNames(tibble("Select a nation"), ""),
        rownames = FALSE,
        options = list(dom = "t", paging = FALSE, ordering = FALSE)
      ))
    }
    
    if (is.null(roster) || nrow(roster) == 0) {
      return(DT::datatable(
        setNames(tibble("Startlist is empty"), ""),
        rownames = FALSE,
        options = list(dom = "t", paging = FALSE, ordering = FALSE)
      ))
    }
    
    team <- roster |>
      arrange(order) |>
      filter(nation == sel)
    
    if (nrow(team) == 0) {
      return(DT::datatable(
        setNames(tibble("No athletes from your selected nation are in the startlist"), ""),
        rownames = FALSE,
        options = list(dom = "t", paging = FALSE, ordering = FALSE)
      ))
    }
    
    out <- team |>
      transmute(
        Country = flag_img(nation, height = 16),
        Bib = paste0("<span class='pill pill-bib'>#", order, "</span>"),
        Name = fullName
      )
    
    DT::datatable(
      out,
      rownames = FALSE,
      escape = FALSE,
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        autoWidth = TRUE
      )
    )
  })
  
  output$startlist_editor <- DT::renderDT({
    roster <- startlist_roster()
    sel <- input$fav_nation %||% ""
    
    # Empty state
    if (is.null(roster) || nrow(roster) == 0) {
      return(
        DT::datatable(
          tibble(
            Country   = character(),
            Bib       = character(),
            Name      = character(),
            highlight = logical()
          ),
          rownames = FALSE,
          escape = FALSE,
          options = list(
            dom = "t",
            paging = FALSE,
            ordering = FALSE,
            columnDefs = list(list(targets = 3, visible = FALSE)),
            rowCallback = JS(
              "function(row, data) {",
              "  if (data[3] === true) {",
              "    $(row).addClass('highlight-row');",
              "  }",
              "}"
            )
          )
        )
      )
    }
    
    out <- roster |> arrange(order)
    
    # Relay display: team header + indented legs
    if (identical(input$race_type, "RL") && all(c("nation","fullName","leg") %in% names(out))) {
      
      disp <- out |>
        group_by(nation) |>
        arrange(leg, .by_group = TRUE) |>
        summarise(
          rows = list(tibble(
            Country = c(flag_img(first(nation), height = 14), rep("", n())),
            Bib     = c("", paste0("<span class='pill pill-bib'>L", leg, "</span>")),
            Name    = c(
              paste0("<span style='font-weight:800;'>", first(nation), "</span>"),
              paste0("<span style='padding-left:18px; display:inline-block;'>", fullName, "</span>")
            ),
            nation_code = c(first(nation), rep(first(nation), n())),
            .groups = "drop"
          )),
          .groups = "drop"
        ) |>
        pull(rows) |>
        bind_rows()
      
      disp <- disp |>
        mutate(highlight = (sel != "" & nation_code == sel)) |>
        select(Country, Bib, Name, highlight)
      
      return(DT::datatable(
        disp,
        rownames = FALSE,
        escape = FALSE,
        selection = "none",
        options = list(
          dom = "t",
          paging = FALSE,
          ordering = FALSE,
          columnDefs = list(list(targets = 3, visible = FALSE)),
          rowCallback = JS(
            "function(row, data) {",
            "  if (data[3] === true) {",
            "    $(row).addClass('highlight-row');",
            "  }",
            "}"
          )
        )
      ))
    }
    
    # -------------------------
    # Default (NON-RELAY) display
    # -------------------------
    disp <- out |>
      transmute(
        Country   = flag_img(nation, height = 16),
        Bib       = paste0("<span class='pill pill-bib'>#", order, "</span>"),
        Name      = fullName,
        highlight = (sel != "" & nation == sel)
      )
    
    DT::datatable(
      disp,
      rownames = FALSE,
      escape = FALSE,
      selection = "single",
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(list(targets = 3, visible = FALSE)),
        rowCallback = JS(
          "function(row, data) {",
          "  if (data[3] === true) {",
          "    $(row).addClass('highlight-row');",
          "  }",
          "}"
        )
      )
    )
  })
  
  # ------------------------------------------------------------
  # Career races: build a locked startlist automatically
  # - Used on first entry so the user never has to click Generate
  # - Re-used by manual regen (outside career) and protects My Team
  # ------------------------------------------------------------
  build_career_locked_startlist <- function(info, g, race_type) {
    req(!is.null(info), nzchar(info$series %||% ""))

    st <- career_state()
    req(!is.null(st))

    user_nat <- toupper(trimws(st$roster$nation %||% ""))
    req(nzchar(user_nat))

    g <- toupper(trimws(g))

    st$roster$assignments <- st$roster$assignments %||% list()
    asg <- st$roster$assignments[[g]] %||% list(wc = character(), ibu = character())

    pick <- if (identical(info$series, "World Cup")) (asg$wc %||% character()) else (asg$ibu %||% character())
    pick <- pick[nzchar(pick)]

    req(nation_scores)
    is_ibu_v2   <- identical(info$series, "IBU Cup")
    wc_excl_v2  <- if (is_ibu_v2) (st$roster$assignments[[g]] %||% list())$wc %||% character() else character()
    base <- build_base_startlist(
      field_df(), nation_scores, g,
      standings      = st$standings,
      race_history   = st$history,
      max_spots_cap  = if (is_ibu_v2) 5L else Inf,
      is_ibu         = is_ibu_v2,
      player_nation  = user_nat,
      player_wc_excl = wc_excl_v2
    )
    base_other <- base |> filter(toupper(nation) != user_nat)

    locked <- field_df() |>
      filter(toupper(nation) == user_nat, fullName %in% pick) |>
      mutate(fullName = as.character(fullName)) |>
      mutate(.ord = match(fullName, pick)) |>
      arrange(.ord) |>
      transmute(fullName, nation, gender)

    combined <- bind_rows(locked, base_other) |>
      distinct(fullName, .keep_all = TRUE)

    field_cap <- switch(race_type, "MS" = 30, "M6" = 60, Inf)

    if (is.finite(field_cap) && nrow(combined) > field_cap) {
      n_locked <- nrow(locked)

      others <- combined |>
        filter(!(.data$fullName %in% locked$fullName))

      keep_other_n <- max(0L, as.integer(field_cap) - as.integer(n_locked))

      others_keep <- if (keep_other_n <= 0L) {
        others[0, , drop = FALSE]
      } else {
        others |> slice_sample(n = min(keep_other_n, nrow(others)))
      }

      combined <- bind_rows(locked, others_keep)
    }

    # Randomize globally so nations aren't grouped
    combined <- combined |> slice_sample(n = nrow(combined))

    combined |>
      mutate(order = row_number()) |>
      select(fullName, nation, gender, order)
  }

  # Auto-generate startlist for Career races when entering Setup.
  observe({
    if (!isTRUE(is_career_race_mode())) return()
    req(input$gender, input$race_type)
    
    # Career Pursuit: startlist was built by career_team_race/career_team_simulate.
    # If it's already set (came from team select confirm), just keep it.
    # Fallback: build here using combined_df in case of edge cases.
    if (identical(input$race_type, "PU")) {
      existing <- startlist_roster()
      if (is.data.frame(existing) && nrow(existing) > 0 &&
          !any(is.na(existing$nation) | existing$nation == "")) return()

      st   <- career_state()
      req(!is.null(st))
      info <- last_career_race_info() %||% NULL
      req(is.list(info), nzchar(info$series %||% ""), nzchar(info$gender %||% ""))

      seed <- pursuit_seed()
      if (is.null(seed) || !is.data.frame(seed) || nrow(seed) == 0L) {
        seed <- find_sprint_top60(st, info)
        if (is.null(seed) || !is.data.frame(seed) || nrow(seed) == 0L) {
          showNotification("No prior Sprint results found for this Pursuit. Run the Sprint first.",
                           type = "error", duration = 6)
          return()
        }
        pursuit_seed(seed)
      }

      seed60 <- seed |>
        mutate(fullName = as.character(fullName),
               rank     = suppressWarnings(as.integer(rank))) |>
        arrange(rank) |> slice_head(n = 60)

      # Use combined_df (always available) — not field_df() (stale on first render)
      df_g <- combined_df |>
        filter(gender == toupper(trimws(input$gender))) |>
        mutate(fullName = as.character(fullName))

      roster_pu <- df_g |>
        filter(fullName %in% seed60$fullName) |>
        inner_join(seed60 |> transmute(fullName, order = rank), by = "fullName") |>
        arrange(order) |>
        transmute(fullName, nation = as.character(nation),
                  gender = as.character(gender), order)

      startlist_roster(roster_pu)
      return()
    }
    
    # If we already have a startlist, do nothing.
    roster <- startlist_roster()
    if (is.data.frame(roster) && nrow(roster) > 0) return()

    info <- last_career_race_info() %||% NULL
    if (is.null(info)) return()

    # Relay remains separate logic
    if (identical(input$race_type, "RL")) {
      base <- build_relay_startlist(field_df(), input$gender)
      startlist_roster(base)
      return()
    }

    st <- career_state()
    req(!is.null(st))
    user_nat <- toupper(trimws(st$roster$nation %||% ""))

    combined <- build_career_locked_startlist(info, input$gender, input$race_type)
    startlist_roster(combined)

    if (nzchar(user_nat)) {
      # Ensure the dropdown both has choices and has a selected value
      updateSelectizeInput(session, "fav_nation", selected = user_nat)
    }
  })

  # Regenerate Startlist
  observeEvent(input$regen_startlist, {
    req(field_df())
    req(input$gender)
    req(input$race_type)

    # Disabled in career races (startlist is auto-built and locked)
    if (isTRUE(is_career_race_mode())) {
      showNotification("Startlist editing is disabled in Career races.", type = "message", duration = 3)
      return()
    }
    
    # Relay stays as-is
    if (identical(input$race_type, "RL")) {
      base <- build_relay_startlist(field_df(), input$gender)
      startlist_roster(base)
      return()
    }
    
    # ---- Career race mode: re-apply My Team lock so regen doesn't randomize away the user's picks ----
    in_career_race <- is.function(session$userData$get_mode) &&
      identical(session$userData$get_mode(), "career_race") &&
      is.function(career_state)
    
    if (isTRUE(in_career_race)) {
      info <- last_career_race_info() %||% NULL
      
      # If we don't know the series (WC/IBU) yet, fall back to normal behavior
      if (!is.null(info) && nzchar(info$series %||% "")) {
        st <- career_state()
        req(!is.null(st))
        
        user_nat <- toupper(trimws(st$roster$nation %||% ""))
        req(nzchar(user_nat))
        
        g <- toupper(trimws(input$gender))
        
        st$roster$assignments <- st$roster$assignments %||% list()
        asg <- st$roster$assignments[[g]] %||% list(wc = character(), ibu = character())
        
        pick <- if (identical(info$series, "World Cup")) (asg$wc %||% character()) else (asg$ibu %||% character())
        pick <- pick[nzchar(pick)]
        
        if (length(pick) == 0) {
          showNotification("Your My Team bin is empty for this race series; cannot regenerate locked startlist.", type = "warning")
          return()
        }
        
        req(nation_scores)
        is_ibu_regen  <- identical(info$series, "IBU Cup")
        wc_excl_regen <- if (is_ibu_regen) (st$roster$assignments[[g]] %||% list())$wc %||% character() else character()
        base <- build_base_startlist(field_df(), nation_scores, g,
                                     standings      = st$standings,
                                     race_history   = st$history,
                                     max_spots_cap  = if (is_ibu_regen) 5L else Inf,
                                     is_ibu         = is_ibu_regen,
                                     player_nation  = user_nat,
                                     player_wc_excl = wc_excl_regen)

        base_other <- base |> filter(toupper(nation) != user_nat)

        locked <- field_df() |>
          filter(toupper(nation) == user_nat, fullName %in% pick) |>
          mutate(fullName = as.character(fullName)) |>
          mutate(.ord = match(fullName, pick)) |>
          arrange(.ord) |>
          transmute(fullName, nation, gender)

        combined <- bind_rows(locked, base_other) |>
          distinct(fullName, .keep_all = TRUE)
        
        field_cap <- switch(input$race_type, "MS" = 30, "M6" = 60, Inf)
        
        if (is.finite(field_cap) && nrow(combined) > field_cap) {
          n_locked <- nrow(locked)

          others <- combined |>
            filter(!(.data$fullName %in% locked$fullName))

          keep_other_n <- max(0L, as.integer(field_cap) - as.integer(n_locked))

          others_keep <- if (keep_other_n <= 0L) {
            others[0, , drop = FALSE]
          } else {
            others |> slice_sample(n = min(keep_other_n, nrow(others)))
          }

          combined <- bind_rows(locked, others_keep)
        }

        # Randomize the full startlist so nations aren't grouped together
        combined <- combined |> slice_sample(n = nrow(combined))
        
        combined <- combined |>
          mutate(order = row_number()) |>
          select(fullName, nation, gender, order)
        
        startlist_roster(combined)
        
        # Keep highlight on user's nation
        updateSelectizeInput(session, "fav_nation", selected = user_nat)
        return()
      }
    }
    
    # ---- Default behavior (non-career or no race context): your original random startlist ----
    req(nation_scores)
    base <- build_base_startlist(field_df(), nation_scores, input$gender)
    
    field_cap <- switch(input$race_type, "MS" = 30, "M6" = 60, Inf)
    
    base <- base[sample.int(nrow(base)), , drop = FALSE]
    
    if (is.finite(field_cap) && nrow(base) > field_cap) {
      base <- base[seq_len(field_cap), , drop = FALSE]
    }
    
    base <- base |> slice_sample(n = nrow(base)) |> mutate(order = row_number())
    startlist_roster(base)
  })
  
  #Clear Startlist
  observeEvent(input$clear_startlist, {
    if (isTRUE(is_career_race_mode())) {
      showNotification("Startlist editing is disabled in Career races.", type = "message", duration = 3)
      return()
    }
    startlist_roster(tibble(fullName = character(), nation = character(), gender = character(), order = integer()))
  })
  
  #Remove selected from Startlist
  observeEvent(input$remove_selected, {
    if (isTRUE(is_career_race_mode())) {
      showNotification("Startlist editing is disabled in Career races.", type = "message", duration = 3)
      return()
    }
    sel <- input$startlist_editor_rows_selected
    roster <- startlist_roster()
    if (length(sel) == 0 || nrow(roster) == 0) return()
    
    roster2 <- roster |> arrange(order)
    roster2 <- roster2[-sel, , drop = FALSE] |> mutate(order = row_number())
    startlist_roster(roster2)
  })
  
  #Add athlete to startlist
  observeEvent(input$add_athlete_btn, {
    if (isTRUE(is_career_race_mode())) {
      showNotification("Startlist editing is disabled in Career races.", type = "message", duration = 3)
      return()
    }
    req(input$add_athlete)
    
    if (identical(input$race_type, "RL")) {
      showModal(modalDialog(
        title = "Relay startlist",
        "For relay races, use 'Regenerate Startlist' (teams are created automatically). Manual adds will be enabled after team editing is implemented.",
        easyClose = TRUE,
        footer = modalButton("Close")
      ))
      return()
    }
    
    roster <- startlist_roster()
    df1 <- field_df() |> filter(fullName == input$add_athlete) |> slice(1)
    if (nrow(df1) == 0) return()
    if (df1$fullName %in% roster$fullName) return()
    
    new_row <- tibble(fullName = df1$fullName, nation = df1$nation, gender = df1$gender, order = nrow(roster) + 1L)
    roster <- bind_rows(roster, new_row)
    
    # Relay ordering
    if (input$race_type == "RL") {
      roster <- roster |>
        group_by(nation) |>
        arrange(nation, order, .by_group = TRUE) |>
        ungroup() |>
        mutate(order = row_number())
    }
    
    startlist_roster(roster)
  })
  
  #Clear startlist when gender changes
  observeEvent(input$gender, {
    req(input$gender)
    
    nations <- combined_df |>
      distinct(nation) |>
      filter(!is.na(nation), nation != "") |>
      arrange(nation) |>
      pull(nation)
    
    choices <- c("— None —" = "", stats::setNames(nations, nations))
    
    # Preserve current selection if user already picked something
    current <- isolate(input$fav_nation %||% "")
    
    updateSelectizeInput(
      session,
      "fav_nation",
      choices  = choices,
      selected = if (current %in% c("", nations)) current else ""
    )

    # In Career races we do NOT clear/reset the startlist on input updates.
    if (isTRUE(is_career_race_mode())) return()
    
    field_events(NULL)
    startlist_roster(
      tibble(
        fullName = character(),
        nation   = character(),
        gender   = character(),
        order    = integer()
      )
    )
    sim_time(0)
    running(FALSE)
    results_shown(FALSE)
    race_phase("SINGLE")
    sprint_results(NULL)
    updateActionButton(session, "start_pause", label = "Start")
    current_biathlete(NULL)
    updateSelectizeInput(session, "bio_search", selected = "")
    
  }, ignoreInit = FALSE)
  
  #Observe for hitting the GO Button
  observeEvent(input$go, {
    roster <- startlist_roster()
    req(nrow(roster) > 0)
    
    venue_id <- input$venue_id %||% ""
    race_df <- apply_venue_to_field(field_df(), venue_id)
    
    race_to_run <- if (input$race_type == "SPPU") "SP" else input$race_type
    race_phase(
      if (identical(input$race_type, "SPPU")) "SPRINT"
      else if (identical(input$race_type, "PU")) "PURSUIT"
      else "SINGLE"
    )
    sprint_results(NULL)
    
    if (identical(race_to_run, "RL")) {
      if (!("leg" %in% names(roster))) {
        roster <- build_relay_startlist(field_df(), input$gender)
        startlist_roster(roster)
      }
      
      ev <- simulateRelayFieldEvents(race_df, roster)
      
    } else {
      
      # NEW: Career Pursuit uses sprint-based offsets
      if (identical(race_to_run, "PU") && isTRUE(is_career_race_mode())) {
        
        sr <- pursuit_seed()
        req(is.data.frame(sr), nrow(sr) > 0)
        
        leader_time <- sr$race_seconds[1]
        offsets <- pmax(0, sr$race_seconds - leader_time)
        
        ev <- simulateFieldEventsWithOffsets(
          race_df,
          race_type = "PU",
          names = sr$fullName,
          start_offsets_sec = offsets
        )
        
      } else {
        
        start_int <- if (input$race_type %in% c("MS", "M6")) 0 else 30
        
        field_cap <- switch(race_to_run, "MS" = 30, "M6" = 60, Inf)
        if (is.finite(field_cap) && nrow(roster) > field_cap) {
          roster <- roster |>
            arrange(order) |>
            slice_head(n = field_cap) |>
            mutate(order = row_number())
        }
        
        ev <- simulateFieldEvents(
          race_df,
          race_to_run,
          start_interval_sec = start_int,
          names = roster |> arrange(order) |> pull(fullName)
        )
      }
    }
    
    field_events(ev)
    sim_time(0)
    results_shown(FALSE)
    removeModal()

    running(FALSE)
    updateActionButton(session, "start_pause", label = "Start")

    tab_id <- "new_game_tabs"
    if (is.function(session$userData$get_mode) && identical(session$userData$get_mode(), "career_race")) {
      tab_id <- "career_race_tabs"
    }
    updateTabsetPanel(session, tab_id, selected = "Race")
  })
  
  output$add_athlete_ui <- renderUI({
    req(field_df())
    choices <- field_df() |>
      arrange(nation, fullName) |>
      transmute(label = paste0(nation, " — ", fullName), value = fullName)
    
    selectizeInput(
      "add_athlete",
      "Add athlete:",
      choices = stats::setNames(choices$value, choices$label),
      selected = NULL,
      options = list(placeholder = "Search athlete...")
    )
  })
}
