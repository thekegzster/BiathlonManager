# Season standings: recording race results and showing the tables.

WC_POINTS <- c(60, 54, 48, 43, 40, 38, 36, 34, 32, 31, 30:1)

points_for_place <- function(place) coalesce(WC_POINTS[place], 0)

# "world_cup_m", "ibu_cup_relay", ...
standings_key <- function(info) {
  series <- if (info$series == "World Cup") "world_cup" else "ibu_cup"
  paste0(series, "_", if (is_team_race(info$race_type)) "relay" else tolower(info$gender))
}

# Add one race to a standings table. `id_cols` identify a row in that table.
add_to_standings <- function(standings, results, id_cols) {
  race <- results |>
    transmute(across(all_of(id_cols)), points = points_for_place(rank),
              starts = 1L, wins = as.integer(rank == 1L))

  bind_rows(standings, race) |>
    group_by(across(all_of(id_cols))) |>
    summarise(across(c(points, starts, wins), sum), .groups = "drop") |>
    arrange(desc(points), desc(wins), across(all_of(id_cols))) |>
    mutate(rank = row_number()) |>
    select(rank, all_of(rev(id_cols)), points, starts, wins)
}

# Points won so far in this event's individual races, by athlete (NULL if none
# were held). They decide the last places in a mass start.
event_points <- function(st, info) {
  keys  <- map_chr(c("IN", "SI", "SP", "PU"), \(type) race_key(info, type))
  races <- bind_rows(st$history$results[intersect(keys, names(st$history$results))])
  if (nrow(races) == 0) return(NULL)
  tapply(points_for_place(races$rank), races$fullName, sum)
}

server_standings <- function(input, output, session, career_state) {

  # Store a finished race: standings, calendar progress and history
  session$userData$record_race_results <- function(results, info, starters) {
    st  <- apply_race_effects(career_state(), results, starters)
    key <- standings_key(info)
    ids <- if (is_team_race(info$race_type)) "nation" else c("fullName", "nation")
    st$standings[[key]] <- add_to_standings(st$standings[[key]], results, ids)

    cal  <- st$calendar$race_calendar
    nos  <- cal$race_no[cal$series == info$series & cal$round == info$round]
    this <- cal$race_no[cal$series == info$series & cal$round == info$round &
                          cal$race_type == info$race_type & cal$gender == info$gender]
    left <- nos[nos > this]
    st$calendar$progress[[info$series]][[as.character(info$round)]] <-
      if (length(left)) min(left) else NA_integer_   # NA = round complete

    id <- race_key(info)
    st$history$races <- bind_rows(
      st$history$races,
      tibble(week = as.integer(st$time$week), series = info$series, round = info$round,
             venue_id = info$venue_id, race_type = info$race_type, gender = info$gender, key = id)
    )
    st$history$results[[id]] <- select(results, -country, -any_of(c("penalty_loops", "extra_rounds")))

    career_state(st)
    session$userData$request_career_save()
  }

  standings_table <- function(df, is_team) {
    if (is.null(df)) {
      df <- tibble(rank = integer(), nation = character(), fullName = character(),
                   points = numeric(), starts = integer(), wins = integer())
    }
    out <- df |>
      transmute(
        Rank   = sprintf("<span class='bm-rank-badge'>%s</span>", rank),
        Nation = sprintf(
          "<div class='bm-nationcell'><span class='bm-flag-mini'>%s</span><span class='bm-nationcode'>%s</span></div>",
          flag_img(nation, height = 18), nation
        ),
        Athlete = if (is_team) NULL else fullName,
        Pts     = as.integer(points),
        Starts  = starts,
        Wins    = wins
      )
    right <- which(names(out) %in% c("Rank", "Pts", "Starts", "Wins")) - 1

    DT::datatable(
      out,
      rownames = FALSE, escape = FALSE, class = "bm-dt bm-standings-dt",
      selection = if (is_team) "none" else "single",
      options = list(
        dom = "t", paging = FALSE, ordering = FALSE,
        rowCallback = DT::JS(
          "function(row, data, i) { if (i < 3) $(row).addClass('bm-standings--top' + (i + 1)); }"
        ),
        columnDefs = list(list(targets = as.list(right), width = "85px", className = "dt-right"))
      )
    )
  }

  tables <- c(
    standings_wc_m      = "world_cup_m",
    standings_wc_w      = "world_cup_w",
    standings_ibu_m     = "ibu_cup_m",
    standings_ibu_w     = "ibu_cup_w",
    standings_relay_wc  = "world_cup_relay",
    standings_relay_ibu = "ibu_cup_relay"
  )
  iwalk(tables, function(key, id) {
    is_team <- grepl("relay", key)
    output[[id]] <- DT::renderDT(standings_table(career_state()$standings[[key]], is_team))

    # Click a row to open the athlete's profile
    if (!is_team) observeEvent(input[[paste0(id, "_rows_selected")]], {
      row <- input[[paste0(id, "_rows_selected")]]
      session$userData$go_biathlete(career_state()$standings[[key]]$fullName[row])
    })
  })
}
