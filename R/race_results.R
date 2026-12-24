# Final results: calculation plus the widgets shared by the live race results
# screen and the instant "Simulate" results screen.

# Each relay team's legs, by nation: who skied, their shooting stage by stage (as
# penalties+spare rounds) and how far behind the leaders they handed over.
relay_leg_results <- function(events, shooting) {
  shot <- shooting |>
    arrange(checkpoint_index) |>
    summarise(shooting = paste0(misses, "+", extra, collapse = "  "), .by = c(nation, leg))
  legs <- events |>
    summarise(t = max(t_end), out = !any(is_finish), .by = c(nation, leg, fullName)) |>
    left_join(shot, by = c("nation", "leg")) |>
    mutate(shooting = coalesce(shooting, ""), t = if_else(out, NA, t)) |>
    mutate(gap = if_else(out, "LAP", format_gap(rank(t, ties.method = "first"), t - min(t, na.rm = TRUE))), .by = leg) |>
    arrange(leg)
  split(select(legs, fullName, shooting, gap), legs$nation)
}

# One row per athlete, or per nation for relays. In a pursuit, places are decided
# by who crosses the line first, so the start gap counts. Whoever was lapped comes after
# those who finished, by how far they got; they have no time.
compute_results <- function(events, race_type, is_pursuit = FALSE) {
  attr(events, "engine") <- NULL  # only needed while racing; results go into the save
  events   <- mutate(events, id = race_ids(events))
  far      <- events |>
    filter(!lapped) |>
    slice_max(checkpoint_index, n = 1, by = id) |>
    transmute(id, far = checkpoint_index, far_at = t_end)
  out      <- names(lapped_at(events))
  shooting <- events |>
    filter(checkpoint_type == "SHOOT") |>
    mutate(extra = pmax(0L, lengths(shot_times) - 5L))

  if (is_team_race(race_type)) {
    totals <- shooting |>
      group_by(nation) |>
      summarise(penalty_loops = sum(misses), extra_rounds = sum(extra), .groups = "drop")
    legs <- relay_leg_results(events, shooting)

    events |>
      group_by(nation) |>
      summarise(finish_time_abs = if_else(nation[1] %in% out, NA, max(t_end)), .groups = "drop") |>
      left_join(totals, by = "nation") |>
      left_join(far, by = c(nation = "id")) |>
      arrange(finish_time_abs, desc(far), far_at) |>
      mutate(
        rank     = row_number(),
        country  = flag_img(nation),
        across(c(penalty_loops, extra_rounds), \(x) coalesce(x, 0L)),
        shooting = paste0(penalty_loops, "+", extra_rounds),
        gap      = if_else(is.na(finish_time_abs), "LAP", format_gap(rank, finish_time_abs - min(finish_time_abs, na.rm = TRUE))),
        legs     = unname(.env$legs[nation])
      ) |>
      select(rank, country, nation, shooting, penalty_loops, extra_rounds, gap, finish_time_abs, legs)
  } else {
    totals <- shooting |>
      group_by(fullName) |>
      summarise(shooting = paste(misses, collapse = "+"), total_misses = sum(misses), .groups = "drop")

    ski <- events |>
      filter(checkpoint_type != "SHOOT") |>
      summarise(ski_seconds = sum(segment_seconds), .by = fullName)

    events |>
      distinct(fullName, .keep_all = TRUE) |>
      select(fullName, nation, start_offset) |>
      left_join(filter(events, is_finish) |> select(fullName, t_end), by = "fullName") |>
      left_join(far, by = c(fullName = "id")) |>
      left_join(totals, by = "fullName") |>
      left_join(ski, by = "fullName") |>
      mutate(race_seconds = if (is_pursuit) t_end else t_end - start_offset) |>
      arrange(race_seconds, desc(far), far_at) |>
      mutate(
        rank    = row_number(),
        country = flag_img(nation),
        shooting     = coalesce(shooting, ""),
        total_misses = coalesce(total_misses, 0L),
        ski_seconds  = if_else(is.na(race_seconds), NA, ski_seconds),
        gap     = if_else(is.na(race_seconds), "LAP", format_gap(rank, race_seconds - min(race_seconds, na.rm = TRUE)))
      ) |>
      select(rank, country, nation, fullName, shooting, total_misses, gap, race_seconds, ski_seconds)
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

# The legs of one relay team, opened under its row in the results
leg_details <- function(legs) {
  as.character(div(
    class = "leg-details",
    div(class = "leg-details__line leg-details__head", span("Leg"), span("Athlete"), span("Shooting"), span("Behind first")),
    pmap(mutate(legs, leg = row_number()), \(fullName, shooting, gap, leg)
      div(class = "leg-details__line", span(leg), span(fullName), span(shooting), span(gap)))
  ))
}

# Clicking a team opens and closes its legs
TOGGLE_LEGS <- DT::JS("
  table.on('click', 'tbody tr', function() {
    var row = table.row(this), data = row.data();
    if (!data) return;
    var open = !row.child.isShown();
    if (open) row.child(data[data.length - 1]).show(); else row.child.hide();
    $(this).toggleClass('is-open', open).find('.team-toggle').attr('aria-expanded', open);
  });")

results_datatable <- function(results, highlight_nation = "", selection = "multiple") {
  is_team <- !"fullName" %in% names(results)
  out <- results |>
    mutate(highlight = highlight_nation != "" & nation == highlight_nation) |>
    select(Rank = rank, Country = country,
           any_of(c(Name = "fullName", if (is_team) c(Team = "nation"))),
           any_of(if (is_team) c("PL+ER" = "shooting") else c(Shooting = "shooting")),
           any_of(c("Total Misses" = "total_misses")),
           Gap = gap, highlight)

  # Races saved before legs were kept can't be opened
  if ("legs" %in% names(results)) {
    out <- mutate(out,
                  Team = paste0('<button type="button" class="team-toggle" aria-expanded="false">', Team, "</button>"),
                  legs = map_chr(results$legs, leg_details))
    return(DT::datatable(out, rownames = FALSE, escape = FALSE, selection = "none", callback = TOGGLE_LEGS, class = "display relay-results",
                         options = highlight_options(ncol(out) - 2L, hidden = ncol(out) - 1:2)))
  }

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
        leg_time = if (any(is_finish)) sum(segment_seconds) else NA_real_,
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
            div(class = "bm-results-leg-time", if (is.na(leg_time)) "LAP" else formatMS(leg_time))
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
              if (!is.na(race_seconds)) tagList(tags$span(class = "bm-results-ath-time", formatHMS(race_seconds)),
                                                tags$span(class = "bm-results-ath-sep", "\u00b7")),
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
