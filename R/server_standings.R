# Season standings: points and tables.

WC_POINTS <- c(60, 54, 48, 43, 40, 38, 36, 34, 32, 31, 30:1)

points_for_place <- function(place) coalesce(WC_POINTS[place], 0)

# "world_cup_m", "ibu_cup_relay", ... The championships are seeded by the World Cup.
standings_key <- function(info) {
  series <- if (info$series == "IBU Cup") "ibu_cup" else "world_cup"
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

  session$userData$record_race_results <- function(results, info, starters) {
    career_state(record_race(career_state(), results, info, starters))
    session$userData$request_career_save()
  }

  # `line`: list(place, label) draws a line under that place. `earning` nations get
  # a mark while they are above it.
  standings_table <- function(df, is_team, nation = "", line = NULL, earning = character()) {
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
        Athlete = if (is_team) NULL else paste0(
          fullName, ifelse(!is.null(line) & rank <= (line$place %||% 0) & points > 0 & nation %in% earning,
                           "<span class='spot-chip'>World Cup spot</span>", "")
        ),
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
          sprintf(
            "function(row, data, i) {
               if (i < 3) $(row).addClass('bm-standings--top' + (i + 1));
               if (%s.includes(i)) $(row).addClass('highlight-row');
               if (i === %d) $(row).addClass('standings-line').children().eq(2).attr('data-line', '%s');
             }",
            jsonlite::toJSON(which(df$nation == nation) - 1L), (line$place %||% 0L) - 1L, line$label %||% ""
          )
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
    standings_junior_m  = "junior_m",
    standings_junior_w  = "junior_w",
    standings_relay_wc  = "world_cup_relay",
    standings_relay_ibu = "ibu_cup_relay"
  )
  output$standings_nations <- renderUI({
    st <- req(career_state())
    nations_cup_ui(nations_cup(st), norm_code(st$roster$nation))
  })
  output$standings_champs <- renderUI({
    st      <- req(career_state())
    seasons <- sort(unique(c(all_medals(st)$season, if (!is.null(st$calendar$championships)) as.integer(current_season(st)))),
                    decreasing = TRUE)
    if (length(seasons) == 0) return(div(class = "sp-no-results", "No medals yet"))
    mine <- nation_medals(st)
    div(class = "season-grid champs-tab",
        div(lapply(seasons, \(s) season_panel(paste(champs_name(s), s),
                                              medal_table_ui(season_medals(st, s), norm_code(st$roster$nation))))),
        season_panel("Your Medals",
                     if (nrow(mine)) medal_lines(mine) else div(class = "sp-no-results", "No medals yet")))
  })

  standings_of <- function(st, key) if (startsWith(key, "junior_")) junior_standings(st, toupper(sub("junior_", "", key))) else st$standings[[key]]

  iwalk(tables, function(key, id) {
    is_team <- grepl("relay", key)
    output[[id]] <- DT::renderDT({
      st      <- career_state()
      nation  <- norm_code(st$roster$nation)
      g       <- if (grepl("_m$", key)) "M" else "W"
      nations <- filter(nation_pool(st), gender == g)
      ibu     <- startsWith(key, "ibu_cup")
      line    <- if (is_team || startsWith(key, "junior_")) NULL
        else if (ibu) list(place = PROMOTION_PLACE, label = paste("Top", PROMOTION_PLACE, "earns a World Cup spot"))
        else if (nation_spots(nation, g, nations) == 1) list(place = KEEP_PLACE, label = paste("Top", KEEP_PLACE, "keeps your World Cup spot"))
      standings_table(standings_of(st, key), is_team, nation, line, if (ibu) nations$nat[nations$wc_spots == 0])
    })

    # Click a row to open the athlete's profile
    if (!is_team) observeEvent(input[[paste0(id, "_rows_selected")]], {
      row <- input[[paste0(id, "_rows_selected")]]
      session$userData$go_biathlete(standings_of(career_state(), key)$fullName[row])
    })
  })
}
