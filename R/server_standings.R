# R/server_standings.R

server_standings <- function(input, output, session, career_state) {

  # --- expose career_state into session$userData so other servers (race) can reliably access it ---
  session$userData$career_state <- career_state

  # --- helpers ---
  norm_gender <- function(g) {
    g <- toupper(trimws(as.character(g %||% "")))
    if (g %in% c("M", "MEN", "MALE")) return("m")
    if (g %in% c("W", "WOMEN", "F", "FEMALE")) return("w")
    return(NA_character_)
  }

  norm_series <- function(s) {
    s <- toupper(trimws(as.character(s %||% "")))
    if (s %in% c("WORLD CUP", "WC", "WORLD_CUP")) return("world_cup")
    if (s %in% c("IBU CUP", "IBU", "IBU_CUP"))   return("ibu_cup")
    return(NA_character_)
  }

  points_for_place <- function(place) {
    pts <- c(
      60,54,48,43,40,38,36,34,32,31,
      30,29,28,27,26,25,24,23,22,21,
      20,19,18,17,16,15,14,13,12,11,
      10, 9, 8, 7, 6, 5, 4, 3, 2, 1
    )
    place <- suppressWarnings(as.integer(place))
    if (is.na(place) || place < 1L || place > length(pts)) return(0)
    pts[[place]]
  }

  ensure_standings <- function(st) {
    st$standings <- st$standings %||% list()

    ensure_one <- function(key) {
      if (is.null(st$standings[[key]]) || !is.data.frame(st$standings[[key]])) {
        st$standings[[key]] <- data.frame(
          rank = integer(),
          nation = character(),
          fullName = character(),
          points = numeric(),
          starts = integer(),
          wins = integer(),
          stringsAsFactors = FALSE
        )
      }
    }

    ensure_one("world_cup_m")
    ensure_one("world_cup_w")
    ensure_one("ibu_cup_m")
    ensure_one("ibu_cup_w")

    st
  }

  # --- core updater (called from server_race) ---
  apply_standings_update <- function(final_df) {
    # Need a current race context to route to the correct standings table
    st <- tryCatch(career_state(), error = function(e) NULL)
    if (is.null(st) || !is.list(st)) return(invisible(NULL))

    st <- ensure_standings(st)

    ctx <- st$calendar$current_race %||% NULL
    if (is.null(ctx)) return(invisible(NULL))

    series_key_base <- norm_series(ctx$series)
    gender_key      <- norm_gender(ctx$gender)
    if (is.na(series_key_base) || is.na(gender_key)) return(invisible(NULL))

    # Do not update athlete standings for relays / mixed team formats
    rt <- toupper(as.character(ctx$race_type %||% ""))
    if (rt %in% c("RL", "MX", "SMX") || identical(toupper(as.character(ctx$gender %||% "")), "X")) {
      return(invisible(NULL))
    }

    if (is.null(final_df) || !is.data.frame(final_df) || nrow(final_df) == 0) {
      return(invisible(NULL))
    }

    # Require athlete-level results
    if (!all(c("rank", "nation", "fullName") %in% names(final_df))) {
      return(invisible(NULL))
    }

    series_key <- paste0(series_key_base, "_", gender_key)
    cur <- st$standings[[series_key]]
    if (is.null(cur) || !is.data.frame(cur)) cur <- data.frame()

    # Normalize results
    res2 <- final_df |>
      transmute(
        fullName = as.character(.data$fullName),
        nation   = as.character(.data$nation),
        place    = suppressWarnings(as.integer(.data$rank)),
        points   = vapply(.data$rank, points_for_place, numeric(1))
      ) |>
      filter(!is.na(.data$place), .data$place >= 1L)

    if (nrow(res2) == 0) return(invisible(NULL))

    # Aggregate (usually 1 row per athlete per race, but safe)
    add <- res2 |>
      group_by(.data$fullName, .data$nation) |>
      summarise(
        add_points  = sum(.data$points, na.rm = TRUE),
        add_starts  = n(),
        add_wins    = sum(.data$place == 1L, na.rm = TRUE),
        .groups = "drop"
      )

    # Ensure cur has expected columns
    if (!is.data.frame(cur) || nrow(cur) == 0) {
      cur <- data.frame(
        rank = integer(),
        nation = character(),
        fullName = character(),
        points = numeric(),
        starts = integer(),
        wins = integer(),
        stringsAsFactors = FALSE
      )
    }

    updated <- cur |>
      select(.data$fullName, .data$nation, .data$points, .data$starts, .data$wins) |>
      full_join(add, by = c("fullName", "nation")) |>
      mutate(
        points  = coalesce(.data$points, 0) + coalesce(.data$add_points, 0),
        starts  = coalesce(.data$starts, 0L) + coalesce(.data$add_starts, 0L),
        wins    = coalesce(.data$wins, 0L) + coalesce(.data$add_wins, 0L)
      ) |>
      select(.data$fullName, .data$nation, .data$points, .data$starts, .data$wins) |>
      arrange(desc(.data$points), desc(.data$wins), .data$fullName) |>
      mutate(rank = row_number()) |>
      select(.data$rank, .data$nation, .data$fullName, .data$points, .data$starts, .data$wins)

    st$standings[[series_key]] <- updated

    # --- advance calendar progress to next race_no within this same series+round (if calendar exists) ---
    if (!is.null(st$calendar$race_calendar) && is.data.frame(st$calendar$race_calendar)) {
      cal <- st$calendar$race_calendar

      if (all(c("series", "round", "race_no", "race_type", "gender") %in% names(cal))) {
        df_sr <- cal |>
          filter(.data$series == ctx$series, .data$round == ctx$round) |>
          arrange(.data$race_no)

        cur_row <- df_sr |>
          filter(.data$race_type == ctx$race_type, .data$gender == ctx$gender)

        if (nrow(cur_row) == 1) {
          current_no <- suppressWarnings(as.integer(cur_row$race_no[[1]]))
          next_no <- df_sr$race_no[df_sr$race_no > current_no]
          next_no <- if (length(next_no)) suppressWarnings(as.integer(next_no[[1]])) else NA_integer_

          st$calendar$progress <- st$calendar$progress %||% list("World Cup" = list(), "IBU Cup" = list())
          st$calendar$progress[[ctx$series]][[as.character(ctx$round)]] <- next_no
        }
      }
    }

    # --- store per-race history for athlete drill-down ---
    race_key <- paste0(ctx$series, "|", as.character(ctx$round), "|",
                       ctx$race_type, "|", ctx$gender)
    race_idx <- data.frame(
      week      = as.integer(st$time$week %||% NA_integer_),
      series    = as.character(ctx$series),
      round     = as.integer(ctx$round),
      venue_id  = as.character(ctx$venue_id %||% ""),
      race_type = as.character(ctx$race_type),
      gender    = as.character(ctx$gender),
      key       = race_key,
      stringsAsFactors = FALSE
    )
    existing_idx <- st$history$races
    if (!is.data.frame(existing_idx) || nrow(existing_idx) == 0 || !"key" %in% names(existing_idx)) {
      st$history$races <- race_idx
    } else if (!race_key %in% existing_idx$key) {
      st$history$races <- dplyr::bind_rows(existing_idx, race_idx)
    }
    stored_res <- final_df |>
      dplyr::select(dplyr::any_of(c("rank", "fullName", "nation", "total_misses", "gap", "race_seconds")))
    st$history$results[[race_key]] <- stored_res

    # write back
    career_state(st)

    # trigger your existing save hook, if present
    if (is.function(session$userData$request_career_save)) {
      session$userData$request_career_save()
    }

    invisible(NULL)
  }

  session$userData$apply_standings_update <- apply_standings_update

  # --- Render helpers ---
  # --- Render helpers ---
  render_standings_dt <- function(df) {
    df <- df %||% data.frame()
    
    if (!is.data.frame(df) || nrow(df) == 0) {
      df <- data.frame(
        rank = integer(),
        nation = character(),
        fullName = character(),
        points = numeric(),
        starts = integer(),
        wins = integer(),
        stringsAsFactors = FALSE
      )
    }
    
    # Prefer your existing project helper if available (common in your codebase)
    flag_cell <- function(nat) {
      nat <- toupper(trimws(as.character(nat %||% "")))
      
      # If you already have flag_img() in your app, use it automatically
      if (exists("flag_img", mode = "function", inherits = TRUE)) {
        # keep it small + consistent
        return(as.character(flag_img(nat, h = 18)))
      }
      
      # Fallback: nice 3-letter badge if the image helper isn't present
      sprintf("<span class='bm-flag-fallback bm-flag-fallback--mini'>%s</span>", nat)
    }
    
    df2 <- df |>
      mutate(
        rk = suppressWarnings(as.integer(.data$rank)),
        pts = suppressWarnings(as.integer(round(.data$points))),
        st  = suppressWarnings(as.integer(.data$starts)),
        wn  = suppressWarnings(as.integer(.data$wins)),
        nation_cell = sprintf(
          "<div class='bm-nationcell'>
             <span class='bm-flag-mini'>%s</span>
             <span class='bm-nationcode'>%s</span>
           </div>",
          vapply(.data$nation, flag_cell, character(1)),
          toupper(trimws(as.character(.data$nation)))
        ),
        rk_badge = sprintf("<span class='bm-rank-badge'>%s</span>", .data$rk)
      ) |>
      transmute(
        `Rank`   = .data$rk_badge,
        `Nation` = .data$nation_cell,
        `Athlete`= as.character(.data$fullName),
        `Pts`    = .data$pts,
        `Starts` = .data$st,
        `Wins`   = .data$wn
      )
    
    # Row highlight (podium effect) via JS
    row_cb <- DT::JS(
      "function(row, data, index){",
      "  // index is 0-based within the displayed table",
      "  if(index === 0) $(row).addClass('bm-standings--top1');",
      "  if(index === 1) $(row).addClass('bm-standings--top2');",
      "  if(index === 2) $(row).addClass('bm-standings--top3');",
      "}"
    )
    
    DT::datatable(
      df2,
      rownames  = FALSE,
      escape    = FALSE,
      class     = "bm-dt bm-standings-dt",
      selection = list(mode = "single", target = "row"),
      options   = list(
        dom       = "t",
        paging    = FALSE,
        ordering  = FALSE,
        info      = FALSE,
        searching = FALSE,
        rowCallback = row_cb,
        columnDefs = list(
          list(targets = 0, width = "70px",  className = "dt-right"),
          list(targets = 1, width = "120px"),
          list(targets = 2, width = "320px"),
          list(targets = 3, width = "90px",  className = "dt-right"),
          list(targets = 4, width = "90px",  className = "dt-right"),
          list(targets = 5, width = "80px",  className = "dt-right")
        )
      )
    )
  }

  # --- Outputs (Men/Women, WC/IBU) ---
  output$standings_wc_m <- DT::renderDT({
    st <- ensure_standings(career_state())
    render_standings_dt(st$standings[["world_cup_m"]])
  })

  output$standings_wc_w <- DT::renderDT({
    st <- ensure_standings(career_state())
    render_standings_dt(st$standings[["world_cup_w"]])
  })

  output$standings_ibu_m <- DT::renderDT({
    st <- ensure_standings(career_state())
    render_standings_dt(st$standings[["ibu_cup_m"]])
  })

  output$standings_ibu_w <- DT::renderDT({
    st <- ensure_standings(career_state())
    render_standings_dt(st$standings[["ibu_cup_w"]])
  })

  # --- Click-through: row selection → Biathlete profile ---
  go_biathlete_from_standings <- function(series_key) {
    function(sel) {
      if (!length(sel)) return()
      st  <- ensure_standings(career_state())
      df  <- st$standings[[series_key]]
      if (!is.data.frame(df) || nrow(df) < sel[1]) return()
      name <- df$fullName[[sel[1]]]
      if (nzchar(name %||% "") && is.function(session$userData$go_biathlete))
        session$userData$go_biathlete(name)
    }
  }

  observeEvent(input$standings_wc_m_rows_selected,
    go_biathlete_from_standings("world_cup_m")(input$standings_wc_m_rows_selected),
    ignoreNULL = TRUE, ignoreInit = TRUE)

  observeEvent(input$standings_wc_w_rows_selected,
    go_biathlete_from_standings("world_cup_w")(input$standings_wc_w_rows_selected),
    ignoreNULL = TRUE, ignoreInit = TRUE)

  observeEvent(input$standings_ibu_m_rows_selected,
    go_biathlete_from_standings("ibu_cup_m")(input$standings_ibu_m_rows_selected),
    ignoreNULL = TRUE, ignoreInit = TRUE)

  observeEvent(input$standings_ibu_w_rows_selected,
    go_biathlete_from_standings("ibu_cup_w")(input$standings_ibu_w_rows_selected),
    ignoreNULL = TRUE, ignoreInit = TRUE)
}
