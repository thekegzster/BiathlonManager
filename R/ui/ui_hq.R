# Career HQ: this week's races on top, the squad and the season below.

# A button that tells the server which race, series or athlete was clicked
hq_button <- function(input, value, class, ...) {
  tags$button(type = "button", class = class, `data-value` = value,
              onclick = sprintf("Shiny.setInputValue('%s', this.dataset.value, {priority: 'event'})", input), ...)
}

hq_section <- function(title, ..., class = "") div(class = paste("hq-section", class), tags$h2(title), ...)

hq_ui <- function(st) {
  nation <- norm_code(st$roster$nation)
  if (in_preseason(st)) return(tagList(div(class = "hq", hq_week(st, nation)), preseason_ui(st)))
  div(
    class = "hq",
    hq_moment(st),
    hq_week(st, nation),
    div(
      class = "hq__below",
      hq_section("Squad", class = "hq-squad", hq_squad(st)),
      div(
        class = "hq__side",
        hq_job(st, nation),
        hq_standings(st, nation),
        hq_section("Goals", lapply(c(comeback_status(st), goals_status(st)), goal_line), hq_record(st)),
        hq_latest(st, nation)
      )
    )
  )
}

# ---- This week ---------------------------------------------------------------

hq_week <- function(st, nation) {
  cal  <- st$calendar$race_calendar
  week <- st$time$week
  now  <- cal[cal$week == week, ]
  # Before the first round there is nothing to race yet, only something to look forward to
  coming <- nrow(now) == 0
  if (coming) now <- cal[cal$week == week + 1L, ]

  pending <- next_own_race(st)
  main <- if (!is.null(pending)) {
    hq_button("upcoming_race_go", pending$series, "hq-go", paste("Start", race_title(pending$race_type, pending$gender)), span(class = "hq-go__arrow", "\u2192"))
  } else {
    tags$button(type = "button", class = "hq-go", onclick = "Shiny.setInputValue('career_advance_week_btn', Date.now(), {priority: 'event'})",
                if (in_preseason(st)) "Start season" else if (week >= season_weeks(st)) "End of season" else if (runs_job(st, "training")) "Continue" else paste("Go to week", week + 1), span(class = "hq-go__arrow", "\u2192"))
  }

  if (can_skip(st) && !in_preseason(st) && !(is.null(pending) && week >= season_weeks(st))) {
    main <- div(class = "hq-go-row", main, hq_button("hq_skip", "go", "hq-skip", "Skip ahead", span(`aria-hidden` = "true", "\u00bb")))
  }

  series <- intersect(SERIES, now$series)
  # The event of the next race comes first
  if (!is.null(pending)) series <- union(pending$series, series)
  tags$header(
    class = paste("hq-week", if (CHAMPS %in% series) "is-champs"),
    lapply(seq_along(series), function(i) {
      event <- now[now$series == series[i], ]
      hq_event(st, event[order(event$race_no), ], nation, main = if (i == 1) main, coming)
    })
  )
}

hq_event <- function(st, event, nation, main, coming) {
  info  <- event[1, ]
  title <- event_name(info, current_season(st)) %||% paste(info$series, info$round)
  if (coming && !in_preseason(st)) title <- paste0(title, ", next week")
  div(
    class = paste("hq-event", if (is.null(main)) "hq-event--second"),
    div(
      class = "hq-event__place",
      div(class = "hq-event__venue", info$venue),
      div(class = "hq-event__name", span(HTML(flag_img(info$country, height = if (is.null(main)) 12 else 15)), title), if (!is.null(main)) hq_countdown(st, info$series),
          if (!is.null(main) && !coming && info$series != CHAMPS && identical(own_peak(st), as.integer(info$round))) span(class = "hq-event__peak", "Peak")),
      main,
      # What is at stake here
      lapply(event_goals(st, info$series, info$round), goal_line)
    ),
    hq_programme(st, event, nation, coming)
  )
}

# The way to the championships, or the medals won there so far
hq_countdown <- function(st, series) {
  weeks <- weeks_to_champs(st)
  if (series == CHAMPS) {
    mine <- medal_table(nation_medals(st, current_season(st)))
    if (nrow(mine) == 0) return(NULL)
    return(span(class = "hq-event__medals", lapply(1:3, \(r) span(medal_dot(r), mine[[c("gold", "silver", "bronze")[r]]]))))
  }
  if (is.na(weeks) || weeks < 1) return(NULL)
  span(class = "hq-event__until", paste(champs_name(current_season(st)), "in", weeks, if (weeks == 1) "week" else "weeks"))
}

# The races of an event, one column per kind of race: how the player's team did,
# or that it's next
hq_programme <- function(st, event, nation, coming) {
  coming_up <- if (!coming) next_own_race(st, event$series[1])
  div(class = "hq-programme", lapply(unique(event$race_type), function(type) {
    div(
      class = "hq-race",
      div(class = "hq-race__type", race_label(type)),
      lapply(which(event$race_type == type), function(i) {
        who     <- switch(event$gender[i], M = "Men", W = "Women", "Teams")
        key     <- race_key(race_info(event[i, ]))
        results <- st$history$results[[key]]
        if (!is.null(results)) {
          best <- suppressWarnings(min(results$rank[norm_code(results$nation) == nation]))
          hq_button("hq_race", key, "hq-race__line is-run", span(who),
                    span(class = paste("hq-race__best", medal_class(best, "is-")), if (is.finite(best)) ordinal(best) else "\u2013"))
        } else if (!is.null(coming_up) && key == race_key(coming_up)) {
          hq_button("upcoming_race_go", event$series[i], "hq-race__line is-next", span(who), span(class = "hq-race__best", "Next"))
        } else {
          div(class = "hq-race__line", span(who))
        }
      })
    )
  }))
}

# ---- Moments -----------------------------------------------------------------

# An athlete, or a coach, with something to say, the player's two answers, then their reaction
hq_moment <- function(st) {
  m <- st$team_life$moment
  if (is.null(m) || !m$who %in% own_athletes(st)$fullName) return(NULL)
  answered <- !is.null(m$reply)
  coach    <- if (!is.null(m$coach)) st$staff[[m$coach]]
  tags$section(
    class = paste("hq-moment", if (answered) "is-answered"), `aria-live` = "polite",
    goal_picture(list(face = m$who)),
    div(
      class = "hq-moment__talk",
      if (!is.null(coach)) div(class = "hq-moment__who is-coach", HTML(flag_img(coach$nation, height = 13)), span(coach$name), span(class = "coach__trait", DEPARTMENTS[[m$coach]])),
      div(class = "hq-moment__who", hq_button("hq_athlete", m$who, "hq-moment__name", m$who), mood_face(get_mood(st, m$who)),
          if (!is.null(m$other)) tagList(hq_button("hq_athlete", m$other, "hq-moment__name is-other", m$other), mood_face(get_mood(st, m$other)))),
      div(class = "hq-moment__text", paste0("\u201c", if (answered) m$reply else m$text, "\u201d"))
    ),
    if (answered) div(class = "hq-moment__answer", m$answer)
    else div(class = "hq-moment__options", lapply(1:2, \(i) {
      tags$button(type = "button", class = "hq-moment__option", onclick = sprintf("Shiny.setInputValue('moment_answer', %d, {priority: 'event'})", i), m$options[[i]]$label)
    }))
  )
}

# ---- Squad -------------------------------------------------------------------

hq_squad <- function(st) {
  team <- current_athletes(own_athletes(st), st)
  if (length(squad_names(st)) == 0) return(div(class = "hq-none", "Pick your squad in My Team"))
  group <- function(gender, key, label) {
    names <- st$roster$assignments[[gender]][[key]]
    rows  <- team[match(intersect(names, team$fullName), team$fullName), ]
    if (nrow(rows) == 0) return(NULL)
    tagList(
      div(class = "hq-squad__group", label),
      pmap(select(rows, fullName, form, energy, setback, mood), function(fullName, form, energy, setback, mood) {
        tired <- if (energy >= TIRED_BELOW) "" else if (energy >= TIRED_BELOW / 2) "is-tired" else "is-spent"
        hq_button("hq_athlete", fullName, paste("hq-athlete", tired),
                  mood_face(mood), span(class = "hq-athlete__name", fullName), form_arrow(form), setback_chip(setback),
                  if (fullName %in% away_now(st)) span(class = "setback setback--1", "Away"),
                  span(class = "hq-athlete__energy", round(energy)))
      })
    )
  }
  div(class = "hq-squad__cols", lapply(c("M", "W"), function(g) {
    div(tags$h3(if (g == "M") "Men" else "Women"), unname(imap(SQUADS, \(label, key) group(g, key, label))))
  }))
}

# ---- Season ------------------------------------------------------------------

# "Tommaso Giacomel" -> "T. Giacomel"
short_name <- function(name) sub("^(\\S)\\S*\\s+", "\\1. ", name)

# Best of the overall standings, and the player's best athlete if further down
hq_standings <- function(st, nation) {
  medals <- season_medals(st)
  if (champs_on(st) && nrow(medals) > 0) return(hq_section("Medals", medal_table_ui(medals, nation, n = 5)))

  # Teams without World Cup places follow the IBU Cup, and the line they have to reach
  spots  <- map_int(c(m = "M", w = "W"), \(g) nation_spots(nation, g, nation_pool(st)))
  series <- ifelse(spots > 0, "world_cup", "ibu_cup")
  both   <- n_distinct(series) == 1
  label  <- c(world_cup = "World Cup", ibu_cup = "IBU Cup")
  ours   <- nation
  column <- function(gender, title) {
    all <- st$standings[[paste(series[[gender]], gender, sep = "_")]]
    if (NROW(all) == 0) return(NULL)
    own <- which(norm_code(all$nation) == nation & all$points > 0)[1]
    top <- all[union(1:5, own[!is.na(own)]), ]
    line <- if (spots[[gender]] == 0) PROMOTION_PLACE else if (spots[[gender]] == 1) KEEP_PLACE
    if (!both) title <- paste0(title, ", ", label[[series[[gender]]]])
    div(tags$h3(title), pmap(select(top, rank, fullName, nation, points), function(rank, fullName, nation, points) {
      hq_button("hq_athlete", fullName, paste("hq-line", if (norm_code(nation) == ours) "is-mine"),
                span(class = "hq-line__place", rank), HTML(flag_img(nation, height = 12)), span(class = "hq-line__name", short_name(fullName)),
                span(class = "hq-line__right", points))
    }), if (!is.null(line)) div(class = "hq-spot", span("World Cup spot"), span(paste("Top", line))))
  }
  cols <- compact(list(column("m", "Men"), column("w", "Women")))
  if (length(cols) == 0) return(NULL)
  hq_section(if (both) paste(label[[series[[1]]]], "overall") else "Overall", div(class = "hq-standings", cols))
}

# "2 wins, 7 podiums and 15 top 10s"
hq_record <- function(st) {
  ranks <- unlist(map(setdiff(SERIES, JUNIOR), \(s) own_finishes(st, s)[["rank"]]))
  if (length(ranks) == 0) return(NULL)
  count <- function(n, what) paste(n, if (n == 1) what else paste0(what, "s"))
  div(class = "hq-record", paste0(count(sum(ranks == 1), "win"), ", ", count(sum(ranks <= 3), "podium"), ", ",
                                  count(sum(ranks <= 10), "top 10"), " this season"))
}

# The last race: its podium and the player's best
hq_latest <- function(st, nation) {
  races <- st$history$races
  if (NROW(races) == 0) return(NULL)
  last    <- slice_tail(arrange(races, week), n = 1)
  results <- st$history$results[[last$key]]
  results <- results[order(results$rank), ]
  ours    <- nation
  own     <- which(norm_code(results$nation) == ours)[1]
  rows    <- results[union(1:3, own[!is.na(own)]), ]
  if (!"fullName" %in% names(rows)) rows$fullName <- rows$nation
  hq_section(
    paste0(race_title(last$race_type, last$gender), ", ", venue_info(last$venue_id)$name),
    hq_button("hq_race", last$key, "hq-latest", pmap(select(rows, rank, fullName, nation, gap), function(rank, fullName, nation, gap) {
      span(class = paste("hq-line", if (norm_code(nation) == ours) "is-mine"),
           span(class = "hq-line__place", rank), HTML(flag_img(nation, height = 12)), span(class = "hq-line__name", fullName),
           span(class = "hq-line__right", gap))
    }))
  )
}
