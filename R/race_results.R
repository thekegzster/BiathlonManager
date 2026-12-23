# Final results: calculation plus the widgets shared by the live race results
# screen and the instant "Simulate" results screen.

# One row per athlete, or per nation for relays. In a pursuit, places are decided
# by who crosses the line first, so the start gap counts.
compute_results <- function(events, race_type, is_pursuit = FALSE) {
  shooting <- events |>
    filter(checkpoint_type == "SHOOT") |>
    mutate(extra = pmax(0L, lengths(shot_times) - 5L))

  if (is_team_race(race_type)) {
    totals <- shooting |>
      group_by(nation) |>
      summarise(penalty_loops = sum(misses), extra_rounds = sum(extra), .groups = "drop")

    events |>
      group_by(nation) |>
      summarise(finish_time_abs = max(t_end), .groups = "drop") |>
      left_join(totals, by = "nation") |>
      arrange(finish_time_abs) |>
      mutate(
        rank     = row_number(),
        country  = flag_img(nation),
        shooting = paste0(penalty_loops, "+", extra_rounds),
        gap      = format_gap(rank, finish_time_abs - min(finish_time_abs))
      ) |>
      select(rank, country, nation, shooting, penalty_loops, extra_rounds, gap, finish_time_abs)
  } else {
    totals <- shooting |>
      group_by(fullName) |>
      summarise(shooting = paste(misses, collapse = "+"), total_misses = sum(misses), .groups = "drop")

    events |>
      filter(is_finish) |>
      left_join(totals, by = "fullName", suffix = c("", ".y")) |>
      mutate(race_seconds = if (is_pursuit) t_end else t_end - start_offset) |>
      arrange(race_seconds) |>
      mutate(
        rank    = row_number(),
        country = flag_img(nation),
        gap     = format_gap(rank, race_seconds - min(race_seconds))
      ) |>
      select(rank, country, nation, fullName, shooting, total_misses, gap, race_seconds)
  }
}

# DataTables options for a plain list whose hidden `highlight` column (0-based
# index `highlight_col`) marks the player's rows.
highlight_options <- function(highlight_col, hidden = highlight_col, ...) {
  list(
    dom = "t", paging = FALSE, ordering = FALSE,
    columnDefs = list(list(targets = as.list(hidden), visible = FALSE)),
    rowCallback = DT::JS(sprintf(
      "function(row, data) { $(row).toggleClass('highlight-row', data[%d] === true); }",
      highlight_col
    )),
    ...
  )
}

results_datatable <- function(results, highlight_nation = "", selection = "multiple") {
  is_team <- !"fullName" %in% names(results)
  out <- results |>
    mutate(highlight = highlight_nation != "" & nation == highlight_nation) |>
    select(Rank = rank, Country = country,
           any_of(c(Name = "fullName", if (is_team) c(Team = "nation"))),
           any_of(if (is_team) c("PL+ER" = "shooting") else c(Shooting = "shooting")),
           any_of(c("Total Misses" = "total_misses")),
           Gap = gap, highlight)

  DT::datatable(out, rownames = FALSE, escape = FALSE, selection = selection,
                options = highlight_options(ncol(out) - 1L))
}

results_title <- function(race_type, gender, venue_id) {
  venue <- venue_info(venue_id)$name
  div(
    class = "bm-results-title",
    tags$span("Final Results"),
    tags$span(style = "color:var(--text-muted); margin:0 6px;", "\u2014"),
    tags$span(race_title(race_type, gender)),
    if (nzchar(venue))
      tags$span(style = "color:var(--text-dim); margin-left:8px; font-weight:400;", venue)
  )
}

# Left column of the results screen: how the player's nation did.
results_team_panel <- function(results, events, race_type, nation_code) {
  section <- function(title, ...) {
    div(
      class = "bm-results-team-section",
      if (!is.null(title)) div(
        class = "bm-results-section-label",
        HTML(paste0(flag_img(nation_code, height = 12), "&nbsp;", nation_code, " ", title))
      ),
      ...
    )
  }
  empty <- function(text) div(class = "bm-results-team-empty", text)

  if (!nzchar(nation_code)) {
    return(section(NULL, empty("Select a nation to see your team results.")))
  }

  mine <- results[results$nation == nation_code, ]

  if (is_team_race(race_type)) {
    title <- paste(race_label(race_type), "Team")
    if (nrow(mine) == 0) {
      return(section(title, empty(paste(nation_code, "did not finish the relay."))))
    }

    legs <- events |>
      filter(nation == nation_code) |>
      group_by(leg, fullName) |>
      summarise(
        misses   = sum(misses, na.rm = TRUE),
        extras   = sum(pmax(0L, lengths(shot_times) - 5L)),
        leg_time = sum(segment_seconds),
        .groups  = "drop"
      )

    return(section(
      title,
      div(
        class = "bm-results-relay-header",
        div(class = paste0("bm-results-team-rank", medal_class(mine$rank, " ")), paste0("#", mine$rank)),
        div(class = "bm-results-team-gap", mine$gap),
        div(class = "bm-results-team-shoot", paste0("PL+ER: ", mine$shooting))
      ),
      div(
        class = "bm-results-leg-table",
        div(class = "bm-results-leg-head",
            div("Leg"), div("Athlete"), div("Shooting"), div("Leg Time")),
        pmap(legs, function(leg, fullName, misses, extras, leg_time) {
          div(
            class = "bm-results-leg-row",
            div(class = "bm-results-leg-num", paste0("L", leg)),
            div(class = "bm-results-leg-name", fullName),
            div(class = paste0("bm-results-leg-shoot", if (misses > 0) " miss"), paste0(misses, "+", extras)),
            div(class = "bm-results-leg-time", formatMS(leg_time))
          )
        })
      )
    ))
  }

  if (nrow(mine) == 0) {
    return(section("Athletes", empty(paste("No", nation_code, "athletes in results."))))
  }

  section(
    "Athletes",
    div(
      class = "bm-results-ath-list",
      pmap(mine, function(rank, fullName, shooting, total_misses, gap, race_seconds, ...) {
        div(
          class = "bm-results-ath-card",
          div(class = paste0("bm-results-ath-rank", medal_class(rank, " ")), paste0("#", rank)),
          div(
            class = "bm-results-ath-info",
            div(class = "bm-results-ath-name", fullName),
            div(
              class = "bm-results-ath-meta",
              tags$span(class = "bm-results-ath-time", formatHMS(race_seconds)),
              tags$span(class = "bm-results-ath-sep", "\u00b7"),
              tags$span(
                class = if (total_misses > 0) "bm-shoot-miss" else "bm-shoot-clean",
                paste0(shooting, "  (", total_misses, " miss", if (total_misses != 1) "es", ")")
              )
            )
          ),
          div(class = "bm-results-ath-gap", gap)
        )
      })
    )
  )
}

# Top 60 of a sprint, i.e. the pursuit field and its start gaps.
sprint_top60 <- function(results) {
  results |>
    arrange(rank) |>
    slice_head(n = 60) |>
    select(fullName, rank, race_seconds)
}
