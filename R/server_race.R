# Live race screen: playback, leaderboard, range feed, commentary and results.

TICK_MS <- 500

# Standings at checkpoint `k` at race time `t`. `events` needs an `id` (athlete,
# or nation in relays) and `race_time` (the time that decides the ranking).
# In a relay it is about the athletes on their leg, and about the teams when they change over
# or finish.
leaderboard_at <- function(events, k, t) {
  done <- events[events$t_end <= t & !events$lapped, ]
  at_k <- arrange(done[done$checkpoint_index == k, ], race_time)
  if (nrow(at_k) == 0) return(NULL)

  shots  <- done[done$checkpoint_type == "SHOOT" & done$checkpoint_index <= k, ]
  relay  <- "leg" %in% names(events)
  who    <- if (relay && at_k$is_finish[1]) "nation" else "fullName"
  count  <- function(x) as.integer(tapply(x, factor(shots[[who]], at_k[[who]]), sum, default = 0L))
  totals <- count(shots$misses)
  # Penalty loops + spare rounds
  if (relay) totals <- paste0(totals, "+", count(pmax(0L, lengths(shots$shot_times) - 5L)))

  # Places gained or lost since the previous checkpoint
  prev  <- done[done$checkpoint_index == k - 1, ]
  moved <- rank(prev$race_time[match(at_k$id, prev$id)], ties.method = "first") - seq_len(nrow(at_k))
  arrow <- if (k == 1) "" else case_when(
    moved > 0 ~ paste0("<span style='color:var(--green);'>\u25B2 ", moved, "</span>"),
    moved < 0 ~ paste0("<span style='color:var(--red);'>\u25BC ", -moved, "</span>"),
    TRUE      ~ ""
  )

  at_k |>
    mutate(
      rank_now = row_number(),
      rank = paste0(
        "<span style='display:inline-flex; align-items:center; gap:4px; min-width:50px; white-space:nowrap;'>",
        "<span>", rank_now, "</span>", arrow, "</span>"
      ),
      split        = formatHMS(segment_seconds),
      cumulative   = formatHMS(race_time),
      gap          = format_gap(rank_now, race_time - race_time[1]),
      misses_cp    = coalesce(misses, 0L),
      misses_total = totals,
      label        = .data[[who]]
    )
}

# One target with the bullets that were aimed at it. `x`, `y`: where they landed, in
# target radii; those far off are drawn at the edge.
target_svg <- function(hit, x = numeric(), y = numeric(), hits = logical(), class = "", penalty = FALSE) {
  far <- pmax(1, sqrt(x^2 + y^2) / 1.42)
  tags$svg(
    class = paste("target", class), viewBox = "-1.6 -1.6 3.2 3.2",
    tags$circle(class = paste("target__disc", if (isTRUE(hit)) "is-hit" else if (isFALSE(hit)) "is-miss", if (penalty) "is-penalty"), r = 1),
    tags$g(class = "target__shots", lapply(seq_along(x), \(i) {
      tags$circle(class = paste("bullet", if (hits[i]) "is-hit" else "is-miss"), r = 0.17,
                  cx = round(x[i] / far[i], 2), cy = round(-y[i] / far[i], 2))
    }))
  )
}

# Which of the five targets each shot was aimed at: spares go to the first one left.
aimed_at <- function(hits) {
  open <- which(!hits[1:5])
  at   <- 1:5
  for (s in seq_along(hits)[-(1:5)]) {
    at <- c(at, open[1])
    if (hits[s]) open <- open[-1]
  }
  at
}

# A flag that shows where the wind blows and how hard
wind_flag <- function(w) {
  level <- wind_level(w)
  long  <- 8 + 20 * abs(w)
  side  <- if (w < 0) -1 else 1
  span(class = paste0("wind wind--", tolower(level)),
       tags$svg(viewBox = "0 0 64 26",
                tags$line(x1 = 32, x2 = 32, y1 = 2, y2 = 25),
                tags$path(d = sprintf("M32 3 L%.1f %.1f L32 13 Z", 32 + side * long, 8 + 12 * (1 - abs(w))^2))),
       level)
}

# Snow with its colour, which skis made for it share
snow_name  <- function(snow, label = snow) span(class = paste0("snow snow--", tolower(snow)), label)
snow_label <- function(skis, i) {
  tagList(snow_name(skis$snow[i]), span(class = "snow-temp", paste0(sub("-", "\u2212", skis$temp[i]), "\u00b0")))
}

# What the five targets look like at time `t`: "pending" (not shot yet), TRUE
# (hit), "spare" (missed, but there are spare rounds to clear it) or FALSE (penalty).
target_states <- function(times, hits, t_start, t) {
  fired  <- sum(t >= t_start + cumsum(times))
  first5 <- hits[1:5]
  missed <- which(!first5 & seq_len(5) <= fired)
  spares_hit <- if (fired > 5) sum(hits[6:fired]) else 0L

  states <- as.list(first5)
  states[seq_len(5) > fired] <- "pending"
  states[missed] <- if (length(hits) > 5 && fired < length(hits)) "spare" else FALSE
  states[head(missed, spares_hit)] <- TRUE
  states
}

server_race <- function(input, output, session, race, race_ctx, race_athletes, career_state) {

  race_view    <- reactiveVal("race")   # "race" | "results"
  speed_factor <- reactiveVal("auto")   # "auto" or a number
  answered     <- reactiveVal(character()) # coaching calls that were made
  call         <- reactiveVal(NULL)     # the calls to make now; the race waits for them
  viewer_name  <- reactiveVal("")       # athlete shown next to the startlist

  output$race_view <- reactive(race_view())
  outputOptions(output, "race_view", suspendWhenHidden = FALSE)

  in_career  <- function() identical(session$userData$get_mode(), "career_race")
  is_team    <- reactive(is_team_race(race_ctx()$race_type))
  is_pursuit <- reactive(race_ctx()$race_type == "PU" && !is.null(race$sprint_seed()))

  # First across the line wins, as opposed to an interval start
  first_wins <- reactive(is_team() || is_pursuit() || is_mass_start(race_ctx()$race_type))

  # Events of the loaded race, plus what the leaderboard needs. Runs once per race.
  events <- reactive({
    req(race$coached() %||% race$events()) |>
      mutate(
        id        = if (isolate(is_team())) nation else fullName,
        race_time = if (isolate(is_team() || is_pursuit())) t_end else t_end - start_offset
      )
  })
  end_time <- reactive(max(events()$t_end))
  shoots   <- reactive({
    events() |>
      filter(checkpoint_type == "SHOOT") |>
      group_by(fullName, start_offset) |>
      mutate(
        stage     = row_number(),
        shoot_end = t_start + vapply(shot_times, sum, numeric(1)) + RANGE_EXIT_SEC
      ) |>
      ungroup() |>
      mutate(mat = assign_mats(pick(everything()), first_wins()), short = short_names(fullName), relay = is_team())
  })
  # Everyone who has a turn, also those whose team is out before it
  turns  <- reactive(imap(engine()$draws, \(d, leg) mutate(d$athletes, leg = leg)) |> bind_rows())
  status <- reactive(deriveState(events(), turns(), race$sim_time()))

  # A new race always opens on the live view
  observeEvent(race$events(), {
    race_view("race")
    viewer_name("")
    answered(character())
    call(NULL)
  }, ignoreNULL = FALSE)

  # ---------------------------------------------------------------
  # Playback
  # ---------------------------------------------------------------
  observe({
    req(race$running())
    invalidateLater(TICK_MS, session)
    isolate({
      now   <- race$sim_time()
      speed <- speed_factor()
      stop  <- end_time()
      if (speed == "auto") {
        auto  <- auto_speed(events(), shoots(), race_ctx()$nation, leaders(), now)
        speed <- auto$speed
        stop  <- min(stop, auto$until)
      }
      then <- min(stop, now + TICK_MS / 1000 * speed)

      # The race waits for the player at a coaching call
      due <- next_stop(filter(calls(), !key %in% answered()))
      if (!is.null(due) && due$at <= then) {
        then <- max(now, due$at)
        race$running(FALSE)
        call(due$calls)
      }
      race$sim_time(then)
    })
  })

  observeEvent(input$start_pause, {
    req(race$events(), race$sim_time() < end_time())
    if (!is.null(call())) return(carry_on())
    zero_sights()
    race$running(!race$running())
  })
  observeEvent(race$running(), {
    updateActionButton(session, "start_pause", label = if (race$running()) "Pause" else "Start")
  })

  engine  <- reactive(attr(req(race$coached() %||% race$events()), "engine"))
  wind    <- reactive(round(wind_at(engine()$wind, race$sim_time()) * 10) / 10)
  snow    <- reactive(snow_at(engine()$skis, race$sim_time()))
  output$wind <- renderUI(tagList(snow_label(engine()$skis, snow()), wind_flag(wind())))

  calls   <- reactive(coach_calls(events(), race_ctx()$nation))
  leaders <- reactive(leaders_shooting(shoots(), race_ctx()$nation, first_wins()))

  observeEvent(input$speed_auto, {
    speed_factor("auto")
    session$sendCustomMessage("set_speed_active", "auto")
  })
  for (s in c(1, 5, 15)) local({
    s <- s
    observeEvent(input[[paste0("speed_", s, "x")]], {
      speed_factor(s)
      session$sendCustomMessage("set_speed_active", paste0(s, "x"))
    })
  })

  observeEvent(input$skip_to_finish, {
    zero_sights()
    race$running(FALSE)
    call(NULL)
    race$sim_time(end_time())
  })

  output$clock_ui <- renderUI({
    tags$div(
      class = paste("race-clock", if (race$running()) "is-running" else "is-paused"),
      tags$div(class = "race-clock__label", "RACE TIME"),
      tags$div(class = "race-clock__time", formatHMS(race$sim_time()))
    )
  })

  # Flips once per race, when the last athlete crosses the line
  finished <- reactiveVal(FALSE)
  observe(finished(!is.null(race$events()) && race$sim_time() >= end_time()))
  observeEvent(finished(), {
    if (!finished()) return()
    race$running(FALSE)
    race_view("results")
  })

  # ---------------------------------------------------------------
  # Startlist and leaderboard tables. Rendered once; afterwards only their data
  # is replaced, and only when it changed.
  # ---------------------------------------------------------------
  live_table <- function(id, columns, data, ...) {
    n     <- length(columns)
    proxy <- DT::dataTableProxy(id)
    shown <- reactiveVal(NULL)

    output[[id]] <- DT::renderDT({
      DT::datatable(
        as_tibble(setNames(rep(list(character()), n + 2), c(names(columns), "highlight", "name"))),
        rownames = FALSE, escape = FALSE, selection = "single",
        colnames = c(unname(columns), "highlight", "name"),
        options  = highlight_options(n, hidden = c(n, n + 1), ...),
        callback = DT::JS(sprintf(
          "table.on('dblclick', 'tbody tr', function() {
             var d = table.row(this).data();
             if (d && d[%d]) Shiny.setInputValue('open_biathlete', d[%d], {priority: 'event'});
           });", n + 1, n + 1))
      )
    })
    # Stay live while another tab is in front
    outputOptions(output, id, suspendWhenHidden = FALSE)

    observe({
      d <- select(data(), all_of(names(columns)), highlight, name)
      if (identical(d, isolate(shown()))) return()
      shown(d)
      DT::replaceData(proxy, d, resetPaging = FALSE, rownames = FALSE)
    })

    observeEvent(input[[paste0(id, "_rows_selected")]], {
      name <- shown()$name[input[[paste0(id, "_rows_selected")]]]
      if (length(name) && nzchar(name)) {
        viewer_name(name)
        session$sendCustomMessage("showAthleteTab", list())
      }
    })
  }

  startlist_data <- reactive({
    st     <- status()
    nation <- race_ctx()$nation
    rows   <- st |>
      transmute(nation_code = nation, nation = flag_img(nation, height = 14),
                athlete = fullName, status, name = fullName)

    if (is_team()) {
      # A header row per nation followed by its legs
      legs_of <- turns() |> summarise(first = min(leg), all = paste0("L", leg, collapse = " "), .by = fullName)
      legs_of <- legs_of[match(rows$name, legs_of$fullName), ]
      legs    <- mutate(rows, nation = "", leg = legs_of$first)
      legs$athlete <- paste0(
        "<span style='padding-left:18px; display:inline-block;'>",
        "<span class='pill pill-bib'>", legs_of$all, "</span> ", legs$name, "</span>"
      )
      headers <- distinct(legs, nation_code) |>
        mutate(nation = flag_img(nation_code, height = 14), status = "", name = "", leg = 0,
               athlete = paste0("<span style='font-weight:800;'>", nation_code, "</span>"))
      rows <- arrange(bind_rows(headers, legs), nation_code, leg)
    }
    mutate(rows, highlight = nation_code == !!nation)
  })
  live_table("startlist", c(nation = "", athlete = "Name", status = "Status"),
             startlist_data, scrollY = "calc(100vh - 330px)", scrollCollapse = TRUE)

  # The standings on screen. "live" shows those that matter most to the player's
  # athletes, and stays with one for a while before moving on.
  following <- reactive((input$checkpoint_view %||% "live") == "live")
  focus     <- reactiveVal(list(k = 1L, name = ""))
  FOCUS_TICKS <- 8
  focus_age <- Inf
  observe({
    now <- focus_checkpoint(events(), race_ctx()$nation, first_wins(), race$sim_time())
    focus_age <<- focus_age + 1
    if (identical(now, isolate(focus())) || (isolate(race$running()) && focus_age < FOCUS_TICKS)) return()
    focus_age <<- 0
    focus(now)
  })
  checkpoint <- reactive(if (following()) focus()$k else as.integer(input$checkpoint_view))

  output$leaderboard_title <- renderText(checkpoint_name(events(), checkpoint()))

  leaderboard_data <- reactive({
    lb   <- leaderboard_at(events(), checkpoint(), race$sim_time())
    ours <- race_ctx()$nation
    if (is.null(lb)) {
      return(tibble(rank = "\u2014", athlete = if (is_team()) "No teams yet" else "No athletes yet",
                    gap = "\u2014", misses_total = "\u2014", highlight = FALSE, name = ""))
    }
    star <- if (following()) focus()$name else ""
    lb <- mutate(lb, name = fullName, highlight = nation == ours,
                 athlete = paste0(flag_img(nation, height = 14), " &nbsp;",
                                  if_else(fullName == star, "<b class='lb-focus'>", "<b>"), label, "</b>"))
    # Lapped: the player's own, and everyone in the standings at the finish
    gone <- lapped_by(events(), race$sim_time())
    if (checkpoint() < max(events()$checkpoint_index)) gone <- intersect(gone, events()$id[events()$nation == ours])
    gone_in <- events()$nation[match(gone, events()$id)]
    lb   <- bind_rows(
      mutate(lb, across(c(rank, gap, misses_total), as.character)),
      tibble(rank = "\u2014", gap = "LAP", misses_total = "\u2014", highlight = gone_in == ours, name = if (is_team()) "" else gone, label = gone,
             is_finish = lb$is_finish[1], athlete = paste0(flag_img(gone_in, height = 14), " &nbsp;<b>", gone, "</b>"))[seq_along(gone), ] |>
        filter(!label %in% lb$label, !(is_team() & gone_in %in% lb$nation))
    )
    if (!following()) return(lb)

    # Live: the player's athletes who are still to come stay in sight at the end
    own     <- filter(events(), nation == ours, checkpoint_index == checkpoint(), !lapped)
    waiting <- setdiff(if (is_team() && lb$is_finish[1]) own$nation else own$fullName, lb$label)
    bind_rows(
      lb,
      tibble(rank = "\u2014", gap = "\u2014", misses_total = "\u2014", highlight = TRUE, name = if (identical(waiting, ours)) "" else waiting,
             athlete = paste0(flag_img(ours, height = 14), " &nbsp;<b>", waiting, "</b>"))[seq_along(waiting), ]
    )
  })
  live_table("leaderboard", c(rank = "Place", athlete = "Name", gap = "Gap", misses_total = "Misses"), leaderboard_data)

  observeEvent(race$events(), {
    cps <- sort(unique(events()$checkpoint_index))
    updateSelectInput(session, "checkpoint_view", selected = "live",
                      choices = c(Live = "live", setNames(cps, checkpoint_name(events(), cps))))
  })

  # ---------------------------------------------------------------
  # Course view
  # ---------------------------------------------------------------
  on_course <- reactive(course_positions(events(), race$sim_time()))

  output$course_lap <- renderText({
    here <- on_course()
    if (nrow(here) == 0) return("")
    mine <- here[here$nation == race_ctx()$nation, ]
    if (nrow(mine) == 0) mine <- here
    lead <- which.max(mine$lap)
    paste0("Lap ", mine$lap[lead], " / ", mine$laps[lead])
  })

  # The best rated rivals, followed until the race has leaders of its own
  favourites <- reactive({
    pool <- race_athletes()
    events() |>
      distinct(id, nation, fullName) |>
      filter(nation != race_ctx()$nation) |>
      mutate(rating = pool$overall_rating[match(fullName, pool$fullName)]) |>
      summarise(rating = mean(rating, na.rm = TRUE), .by = id) |>
      slice_max(rating, n = if (first_wins()) 10 else 6, with_ties = FALSE) |>
      pull(id)
  })
  rivals <- reactive(rivals_to_follow(events(), race_ctx()$nation, favourites(), first_wins(), race$sim_time()))

  # Place and gap of these athletes: where they are now if the first across the line
  # wins, otherwise at the last checkpoint they passed
  places_now <- function(names) {
    places <- latest_places(events(), names, race$sim_time())
    if (!first_wins()) return(places)
    now <- live_places(events(), race$sim_time()) |> filter(fullName %in% names) |> select(-id)
    bind_rows(now, filter(places, !fullName %in% now$fullName))
  }

  # The player's athletes and the rivals. In a pack only the front three rivals are
  # named; in interval starts all of them, as long as there is room.
  observe({
    here   <- on_course()
    ours   <- race_ctx()$nation
    # In a relay the whole field is on the map
    shown  <- here[is_team() | here$nation == ours | here$id %in% rivals(), ]
    lines  <- if (is_team()) match(shown$id, sort(unique(events()$id))) %% 5 - 2 else rep(0, nrow(shown))
    places <- places_now(shown$fullName)
    session$sendCustomMessage("course", lapply(seq_len(nrow(shown)), function(i) {
      place <- places$place[match(shown$fullName[i], places$fullName)]
      name  <- if (is_team()) shown$nation[i] else word(shown$fullName[i], -1)
      if (first_wins() && shown$nation[i] != ours && (isTRUE(place > 3) || is_team() && is.na(place))) name <- ""
      list(id = shown$id[i], who = shown$fullName[i], nation = shown$nation[i], x = round(shown$x[i], 4), own = shown$nation[i] == ours,
           side = if (shown$nation[i] == ours) 0 else lines[i], small = is_team() && shown$nation[i] != ours,
           minor = name == "" || !first_wins() && shown$nation[i] != ours,
           label = if (is_team() && name == "") "" else trimws(if (is.na(place)) name else paste(place, name)))
    }))
  })

  # ---------------------------------------------------------------
  # Coaching calls: the race stops, the player chooses, the race goes on
  # ---------------------------------------------------------------
  given <- reactiveVal(list())  # by athlete: the order that counts now, for their card
  observeEvent(race$events(), given(list()), ignoreNULL = FALSE)

  # Clicks on the sights wait in the browser until the call is answered, whichever way
  clicks_for <- function(waiting, name) {
    asked <- input$coach_clicks
    key   <- waiting$key[waiting$name == name]
    if (!identical(asked$key[[name]], key)) return(c(x = 0, y = 0))
    xy <- suppressWarnings(as.integer(c(asked$x[[name]], asked$y[[name]])))
    setNames(pmax(-15L, pmin(15L, coalesce(xy, 0L))), c("x", "y"))
  }
  give_order <- function(waiting, name, orders) {
    clicks <- if (waiting$kind[1] == "shoot") clicks_for(waiting, name) else c(x = 0, y = 0)
    if (any(clicks != 0)) orders <- c(orders, list(click_x = clicks[["x"]], click_y = clicks[["y"]]))
    if (length(orders) > 0) race$coached(order_athlete(race$coached() %||% race$events(), name, orders, race$sim_time()))
  }

  # Go on without a word to those who are left
  carry_on <- function() {
    waiting <- call()
    walk(waiting$name, function(name) {
      if (waiting$kind[1] == "shoot") return(give_order(waiting, name, list()))
      usual <- filter(options_for(waiting, name), id == "hold")
      if (usual$speed != 0 || usual$drain != 0) give_order(waiting, name, ski_order(usual))
    })
    answered(c(answered(), waiting$key))
    call(NULL)
    race$running(TRUE)
  }

  # For the course: a table, see ski_options()
  options_for <- function(waiting, name) {
    if (waiting$kind[1] == "moment") medal_options() else ski_options(events(), name, race$sim_time(), first_wins())
  }
  ski_order <- \(option) list(tactic = option$tactic, target = option$target, label = option$label)

  # The last target: where the bullets went, and buttons to click the sights
  sights_pad <- function(waiting, name) {
    t    <- race$sim_time()
    last <- filter(shoots(), fullName == name, t_end <= t) |> tail(1)
    if (nrow(last) == 0) return(NULL)
    click_pad(waiting, name, last$shot_x[[1]], last$shot_y[[1]], last$shot_hits[[1]],
              STANCE_SCALE[[if (grepl("prone", last$checkpoint_label)) "prone" else "stand"]],
              div(class = "sights__wind", wind_flag(wind_at(engine()$wind, last$t_start))))
  }
  click_pad <- function(waiting, name, x, y, hits, scale, ...) {
    clicks <- clicks_for(waiting, name)
    pad    <- function(dir, sign) {
      tags$button(type = "button", class = paste0("sight-btn sight-btn--", dir), onclick = sprintf("clickSights(this, '%s')", dir),
                  `aria-label` = paste("One click", dir), sign)
    }
    div(
      class = "sights", `data-name` = name, `data-key` = waiting$key[waiting$name == name],
      `data-x` = clicks[["x"]], `data-y` = clicks[["y"]], `data-step` = CLICK * scale,
      pad("up", "\u25b2"), pad("left", "\u25c0"),
      target_svg(NULL, x, y, hits, class = "target--group"),
      pad("right", "\u25b6"), pad("down", "\u25bc"), ...
    )
  }

  # ---------------------------------------------------------------
  # Skis: before the start the player tests pairs against each other, picks one and
  # chooses its finish
  # ---------------------------------------------------------------
  duels  <- reactiveVal(list())  # every test so far: list(a, b, ahead)
  waiting_pair <- reactiveVal(NULL)  # chosen for a test, but without an opponent
  observeEvent(race$events(), { duels(list()); waiting_pair(NULL) }, ignoreNULL = FALSE)
  before_start <- reactive(!is.null(race$events()) && race$sim_time() == 0 && !race$running() && is.null(call()) && length(answered()) == 0)
  can_prepare  <- function() before_start() && !is.null(engine()$skis$test_off)

  # Then every athlete zeroes: five shots, and their sights are clicked before the start
  at_range <- reactiveVal(FALSE)
  observeEvent(race$events(), at_range(FALSE), ignoreNULL = FALSE)
  observeEvent(input$to_range, at_range(isTRUE(input$to_range)))
  zeroing <- reactive({
    names <- unique(unlist(map(attr(req(race$events()), "engine")$draws, \(d) d$athletes$fullName[d$mine])))
    tibble(name = names, key = paste(names, "zero", sep = "|"), kind = "shoot")
  })
  zero_sights <- function() {
    if (can_prepare()) walk(zeroing()$name, \(name) give_order(zeroing(), name, list()))
  }
  zero_room <- function() {
    isolate(div(
      class = "ski-room",
      div(class = "ski-room__top",
          span(class = "call__title", "Zeroing"),
          tags$button(type = "button", class = "bm-btn bm-btn--sm ski-room__back",
                      onclick = "Shiny.setInputValue('to_range', false, {priority: 'event'})", "\u2190 Skis")),
      div(class = "zero-pads", lapply(zeroing()$name, function(name) {
        shots <- zero_shots(engine(), name)
        div(class = "zero-pad", div(class = "zero-pad__name", name),
            click_pad(zeroing(), name, shots$x, shots$y, shots$hits, STANCE_SCALE[["prone"]]))
      })),
      # The only Start button until the race is on, so none of this is missed
      tags$button(type = "button", class = "bm-btn bm-btn--primary ski-room__start",
                  onclick = "document.getElementById('start_pause').click()", "Start Race \u2192")
    ))
  }

  output$ski_room <- renderUI({
    if (!can_prepare()) return(NULL)
    if (at_range()) return(zero_room())
    skis <- engine()$skis
    done <- duels()
    left <- skis$runs - length(done)
    mine <- skis$coached
    send <- function(id, value) sprintf("event.stopPropagation(); Shiny.setInputValue('%s', %s, {priority: 'event'})", id, value)
    pair <- function(i) snow_name(skis$kinds[i], skis$pairs[i])
    div(
      class = "ski-room",
      div(class = "ski-room__top",
          span(class = "call__title", "Skis"),
          snow_label(skis, 1),
          span(class = "forecast", if (skis$risk == 0) "Stable" else tagList("\u2192 ", snow_name(skis$snow[2]), sprintf("%d%%", round(100 * skis$risk)))),
          span(class = "ski-room__runs", `aria-label` = paste(left, "tests left"),
               lapply(seq_len(skis$runs), \(i) span(class = paste("run-pip", if (i <= left) "is-left"))))),
      div(class = "ski-room__pairs", lapply(seq_along(skis$pairs), function(i) {
        waits <- identical(waiting_pair(), i)
        div(
          class = paste("ski-pair", if (skis$pick[[mine]] == i) "is-picked"), role = "button", tabindex = 0,
          onclick = send("ski_pick", i), onkeydown = "if (event.key === 'Enter' && event.target === this) this.click()",
          div(class = "ski-pair__name", pair(i)),
          tags$button(type = "button", class = paste("call-btn", if (waits) "is-waiting"), disabled = if (left == 0) NA,
                      `aria-pressed` = if (waits) "true" else "false", onclick = send("ski_test", i),
                      if (is.null(waiting_pair()) || waits) "Test" else "vs")
        )
      })),
      if (length(done)) div(class = "ski-duels", lapply(rev(seq_along(done)), function(k) {
        d     <- done[[k]]
        first <- if (d$ahead >= 0) d$a else d$b
        far   <- abs(d$ahead)
        track <- function(i, behind) {
          div(class = "ski-duel__track", span(class = "ski-duel__name", pair(i)),
              span(class = "ski-duel__hill", span(class = "ski-duel__glide", style = sprintf("width:%.0f%%", 100 - 3.5 * min(behind, 24)))))
        }
        div(class = paste("ski-duel", if (k == length(done)) "is-new"),
            div(class = "ski-duel__pairs", track(first, 0), track(if (first == d$a) d$b else d$a, far)),
            span(class = "ski-duel__gap", if (far == 0) "=" else paste0("+", far, " m")))
      })),
      div(class = "ski-finishes", lapply(names(FINISHES), function(name) {
        laps   <- finish_outlook(skis, name, race_ctx()$race_type)
        height <- 13 * laps / FINISH_GAIN
        tags$button(
          type = "button", class = paste("ski-finish", if (skis$finish[[mine]] == name) "is-picked"),
          `aria-pressed` = if (skis$finish[[mine]] == name) "true" else "false", onclick = send("ski_finish", sprintf("'%s'", name)),
          name,
          # One bar per lap: up is faster than an even finish, down is slower
          HTML(sprintf("<svg viewBox='0 0 %d 32' aria-hidden='true'><line x1='0' x2='%d' y1='16' y2='16'/>%s</svg>", 12 * length(laps), 12 * length(laps),
                       paste(sprintf("<rect class='%s' x='%d' y='%.1f' width='8' height='%.1f'/>", if_else(height >= 0, "is-up", "is-down"),
                                     12L * seq_along(laps) - 10L, 16 - pmax(height, 0), abs(height)), collapse = "")))
        )
      })),
      tags$button(type = "button", class = "bm-btn bm-btn--primary ski-room__start",
                  onclick = "Shiny.setInputValue('to_range', true, {priority: 'event'})", "To the Range \u2192")
    )
  })
  # The first pair waits for an opponent; the second starts the test
  observeEvent(input$ski_test, {
    req(can_prepare(), length(duels()) < engine()$skis$runs, input$ski_test %in% 1:6)
    pair  <- as.integer(input$ski_test)
    other <- waiting_pair()
    if (is.null(other)) return(waiting_pair(pair))
    waiting_pair(NULL)
    if (other != pair) {
      duels(c(duels(), list(list(a = other, b = pair, ahead = ski_duel(engine()$skis, other, pair, length(duels()) + 1)))))
    }
  })
  observeEvent(input$ski_pick, {
    req(can_prepare(), input$ski_pick %in% 1:6)
    race$coached(choose_skis(race$coached() %||% race$events(), pair = as.integer(input$ski_pick)))
  })
  observeEvent(input$ski_finish, {
    req(can_prepare(), input$ski_finish %in% names(FINISHES))
    race$coached(choose_skis(race$coached() %||% race$events(), finish = input$ski_finish))
  })

  # One athlete out on the course: who is around them, their legs, and three ways to go on
  ski_call <- function(waiting, name, a, note) {
    around  <- others_around(events(), name, race$sim_time(), first_wins())
    options <- options_for(waiting, name)
    lap     <- waiting$lap[waiting$name == name][1]
    turn    <- filter(events(), fullName == name, t_end > race$sim_time())
    shoots_next <- any(turn$checkpoint_type == "SHOOT" & turn$lap == lap & turn$start_offset == turn$start_offset[1])
    div(
      class = "ski-call",
      div(class = "ski-call__top",
          span(class = "call__name", name),
          if (nzchar(note)) span(class = "call__note", note)
          else if (!is.na(a$place)) tagList(span(class = "call__place", paste0("#", a$place)), if (a$place > 1) span(paste0("+", formatMS(a$gap)))),
          if (!is.na(a$legs)) legs_bar(a$legs, a$spare)),
      gap_strip(around, race_ctx()$nation),
      div(class = "ski-call__options", lapply(seq_len(nrow(options)), \(i) option_button(options[i, ], name, shoots_next)))
    )
  }

  output$coach_call <- renderUI({
    waiting <- call()
    if (is.null(waiting)) return(NULL)
    isolate({
      team <- team_rows()
      div(
        class = paste("call", if (nrow(waiting) > 2) "is-many"),
        div(class = "call__top", span(class = "call__title", waiting$title[1]),
            if (waiting$kind[1] == "shoot") wind_flag(wind()),
            actionLink("call_skip", "Leave it to them", class = "call__skip")),
        lapply(waiting$name, function(name) {
          a    <- team[team$fullName == name, ]
          note <- waiting$note[waiting$name == name]
          if (waiting$kind[1] != "shoot") return(ski_call(waiting, name, a, note))
          div(
            class = "call__row",
            div(class = "call__who",
                div(class = "call__facts",
                    span(class = "call__name", name),
                    if (nzchar(note)) span(class = "call__note", note),
                    if (!nzchar(note) && !is.na(a$place)) span(class = "call__place", paste0("#", a$place)),
                    if (!nzchar(note) && !is.na(a$place) && a$place > 1) span(paste0("+", formatMS(a$gap))),
                    span(a$shots)),
                feeling_line(a$level, a$feeling)),
            sights_pad(waiting, name),
            div(class = "call__options", lapply(names(STYLES), function(choice) {
              tags$button(type = "button", class = "call-btn", `data-name` = name, `data-choice` = choice,
                          onclick = "Shiny.setInputValue('coach_order', Object.assign({}, this.dataset), {priority: 'event'})", choice)
            }))
          )
        })
      )
    })
  })
  observeEvent(input$call_skip, if (!is.null(call())) carry_on())

  observeEvent(input$coach_order, {
    waiting <- req(call())
    name    <- intersect(input$coach_order$name, waiting$name)
    kind    <- waiting$kind[1]
    req(length(name) == 1)
    choices <- if (kind == "shoot") tibble(id = names(STYLES), label = id) else options_for(waiting, name)
    choice  <- filter(choices, id %in% input$coach_order$choice)
    req(nrow(choice) == 1)

    now <- race$sim_time()
    give_order(waiting, name, if (kind == "shoot") list(shoot = STYLES[[choice$id]]) else ski_order(choice))

    # Counts until the end of the shooting or lap it was for
    mine  <- filter(events(), fullName == name, t_end > now, (checkpoint_type == "SHOOT") == (kind == "shoot"))
    until <- if (kind == "shoot") mine$t_end[1] else max(mine$t_end[mine$lap == mine$lap[1] & mine$start_offset == mine$start_offset[1]])
    orders <- given()
    orders[[name]] <- list(label = if (!choice$label %in% c("Own pace", "Normal")) choice$label, until = until)
    given(orders)

    if (nrow(waiting) == 1) {
      answered(c(answered(), waiting$key))
      call(NULL)
      return(race$running(TRUE))
    }
    answered(c(answered(), waiting$key[waiting$name == name]))
    call(waiting[waiting$name != name, ])
  })

  # ---------------------------------------------------------------
  # Athlete viewer and Biathlete tab
  # ---------------------------------------------------------------
  output$biathlete_viewer <- renderUI({
    a <- filter(race_athletes(), fullName == viewer_name())
    div(
      class = "bm-bio bm-bio--compact",
      if (nrow(a) == 0) div(class = "bio-wrap", div(class = "bio-empty", "No athlete selected"))
      else session$userData$athlete_panel(a)
    )
  })

  # The race so far of one athlete changes only when they pass a checkpoint; the
  # places can still change behind them
  passed_now <- reactive(if (!is.null(race$events())) sum(events()$t_end <= race$sim_time()))
  session$userData$athlete_panel <- function(a) {
    passed_now()
    athlete_panel(a, if (in_career()) career_state(), if (!is.null(race$events())) events(), isolate(race$sim_time()))
  }

  # A click on one of the player's athletes, or on someone on the map
  observeEvent(input$view_athlete, {
    viewer_name(input$view_athlete)
    session$sendCustomMessage("showAthleteTab", list())
  })

  observeEvent(input$open_biathlete, {
    race$biathlete(input$open_biathlete)
    updateTabsetPanel(session, if (in_career()) "career_race_tabs" else "new_game_tabs", selected = "Biathlete")
  })

  # ---------------------------------------------------------------
  # Range feed
  # ---------------------------------------------------------------
  on_range <- reactive(range_now(shoots(), race$sim_time()))

  # The player's athletes: big targets with every bullet, and the place they are
  # heading for
  own_shooting <- reactiveVal(NULL)
  observe({
    t   <- race$sim_time()
    own <- filter(on_range(), nation == race_ctx()$nation) |> arrange(t_start)
    own_shooting(pmap(own, function(fullName, stage, checkpoint_label, shot_times, shot_hits, shot_x, shot_y, t_start, shoot_end, fired, place, ...) {
      list(name = fullName, stance = if (grepl("prone", checkpoint_label)) "Prone" else "Standing", place = place, fired = fired,
           at = aimed_at(shot_hits), hits = shot_hits, x = shot_x, y = shot_y, times = shot_times)
    }))
  })

  # The whole range on a screen of its own
  output$range_title <- renderText(paste(venue_info(race_ctx()$venue_id)$name, "range"))
  output$range_wind  <- renderUI(wind_flag(wind()))
  mats_sent <- NULL
  observe({
    if (!isTRUE(input$range_open) || is.null(race$events())) return(mats_sent <<- NULL)
    now <- range_mats(on_range(), race_ctx()$nation, race$sim_time())
    if (identical(now, mats_sent)) return()
    mats_sent <<- now
    session$sendCustomMessage("range_mats", now)
  })
  shot_time <- function(a, i) {
    span(class = "shot-time", if (i <= a$fired) tagList(sprintf("%.1f", a$times[i]), span(class = "unit", "sec")))
  }
  output$own_range <- renderUI({
    now <- own_shooting()
    if (length(now) == 0) return(NULL)
    # The whole shooting, from the mat to the last shot
    total <- \(a) div(class = "shot-total", if (a$fired == length(a$times)) sprintf("%.1f sec", sum(round(a$times, 1))))
    div(class = paste("big-ranges", if (length(now) > 1) "is-shared", if (length(now) > 3) "is-many"), lapply(now, function(a) {
      shot <- seq_len(a$fired)
      div(
        class = "big-range",
        div(class = "big-range__top", span(class = "big-range__name", a$name), span(class = "big-range__stance", a$stance),
            span(class = "big-range__place", ordinal(a$place))),
        # Before each target the seconds that shot took
        div(
          class = "big-range__targets",
          lapply(1:5, function(i) {
            here <- shot[a$at[shot] == i]
            hit  <- if (length(here)) any(a$hits[here])
            tagList(shot_time(a, i), target_svg(hit, a$x[here], a$y[here], a$hits[here], penalty = isFALSE(hit) && (length(a$times) == 5 || a$fired == length(a$times))))
          }),
          if (!is_team()) total(a)
        ),
        # A relay has a line of its own for the spare rounds
        if (is_team()) div(
          class = "big-range__spares", spare_rounds(spares_left(a$fired)),
          if (a$fired > 5) lapply(6:a$fired, \(i) shot_time(a, i)), total(a)
        )
      )
    }))
  })

  # A small list: the leading rivals, or in interval starts everyone who is shooting
  output$range_feed <- renderUI({
    t      <- race$sim_time()
    active <- arrange(on_range(), t_start)
    if (first_wins()) active <- active |> filter(id %in% rivals()) |> slice_min(place, n = 6, with_ties = FALSE) |> arrange(t_start)
    if (nrow(active) == 0) return(NULL)
    div(class = paste("rival-range", if (!first_wins()) "is-compact"), lapply(seq_len(nrow(active)), function(i) {
      a <- active[i, ]
      make_range_row(
        if (first_wins()) a$fullName else paste0(substr(a$fullName, 1, 1), ". ", word(a$fullName, -1)), a$nation,
        target_states(a$shot_times[[1]], a$shot_hits[[1]], a$t_start, t),
        shoot_stage = a$stage,
        highlight   = a$nation == race_ctx()$nation,
        shoot_type  = if (grepl("prone", a$checkpoint_label)) "prone" else "stand",
        spares      = if (a$relay) spares_left(a$fired)
      )
    }))
  })

  # ---------------------------------------------------------------
  # Live feed: what happened to the player's athletes and in the race for the win
  # ---------------------------------------------------------------
  story <- reactive({
    nation <- race_ctx()$nation
    bind_rows(ski_story(events(), engine()$skis, nation, race_ctx()$race_type),
              move_story(events(), engine()$moves, nation),
              race_story(events(), nation, head(favourites(), 3), first_wins())) |>
      arrange(t)
  })
  told  <- reactiveVal(NULL)
  observe(told(tail(filter(story(), t <= race$sim_time()), 12)))

  output$live_feed <- renderUI({
    lines <- told()
    if (is.null(lines)) return(NULL)
    lapply(rev(seq_len(nrow(lines))), function(i) {
      l <- lines[i, ]
      div(
        class = paste("feed-item", if (nzchar(l$tone)) paste0("is-", l$tone), if (l$own) "is-own", if (i == nrow(lines)) "is-new"),
        if (nzchar(l$nation)) tags$img(src = paste0("CountryFlags/", l$nation, ".png"), alt = l$nation),
        div(div(class = "feed-item__name", l$name), div(class = "feed-item__text", l$text))
      )
    })
  })

  # ---------------------------------------------------------------
  # Your athletes 
  # ---------------------------------------------------------------
  output$your_team_col_title <- renderUI({
    nation <- race_ctx()$nation
    if (!nzchar(nation)) return(tags$span("Your Athletes"))
    HTML(paste0(flag_img(nation, height = 13), "&nbsp;<strong>", nation, "</strong> Athletes"))
  })

  feeling_line <- function(level, text) {
    if (nzchar(text)) div(class = paste0("feeling feeling--", level), paste0("\u201c", text, "\u201d"))
  }

  now_out <- function(ev, t) unique(ev$fullName[ev$t_start <= t & ev$t_end > t])

  # What the cards show; a render only follows when something in it changed
  team_rows <- reactive({
    nation <- race_ctx()$nation
    team   <- filter(status(), nation == !!nation)
    if (nrow(team) == 0) return(NULL)
    t      <- race$sim_time()
    front  <- if (first_wins()) live_places(events(), t)
    ev     <- events()
    ev     <- ev[ev$nation == nation, ]
    feel   <- map(team$fullName, \(n) if (n %in% now_out(ev, t)) athlete_feeling(race$coached() %||% race$events(), n, t))
    shot   <- ev[ev$checkpoint_type == "SHOOT" & ev$t_end <= t, ]
    now    <- ev[ev$t_start <= t & ev$t_end > t, ]
    at     <- match(team$fullName, now$fullName)
    order  <- map_chr(team$fullName, \(n) if (t < (given()[[n]]$until %||% -1)) given()[[n]]$label %||% "" else "")
    team |>
      left_join(places_now(team$fullName), by = "fullName") |>
      mutate(
        shooting = coalesce(now$checkpoint_type[at] == "SHOOT", FALSE),
        where    = case_when(shooting ~ "On the range", now$lap[at] == max(ev$lap) ~ "Last lap",
                             TRUE ~ paste("Lap", now$lap[at], "of", now$laps[at])),
        misses   = map_int(fullName, \(n) as.integer(sum(shot$misses[shot$fullName == n]))),
        spares   = map_int(fullName, \(n) sum(pmax(0L, lengths(shot$shot_times[shot$fullName == n]) - 5L))),
        shots    = if (is_team()) paste0(misses, "+", spares) else map_chr(misses, misses_text),
        order    = order,
        level    = map_chr(feel, \(f) f$level %||% ""),
        feeling  = map_chr(feel, \(f) f$text %||% ""),
        legs     = map_dbl(feel, \(f) round((f$legs %||% NA_real_) * 50) / 50),
        spare    = map_dbl(feel, \(f) round((f$spare %||% NA_real_) * 50) / 50),
        # The leader is about to lap them; in steps of five seconds
        margin   = map_dbl(if (is_team()) nation else fullName, \(who) if (first_wins()) lap_margin(events(), front, who, t) else Inf),
        margin   = if_else(margin < 60, pmax(5, round(margin / 5) * 5), Inf),
        gap      = round(gap)
      )
  })
  shown_team <- reactiveVal(NULL)
  observe(shown_team(team_rows()))

  output$your_athletes_panel <- renderUI({
    team <- shown_team()
    if (is.null(team)) return(NULL)
    gap_text <- function(place, gap) if (place == 1) "Leader" else paste0("+", formatMS(gap))
    line <- function(fullName, note, place, class) {
      div(class = paste("ath-line", class), `data-athlete` = fullName, role = "button", tabindex = 0, span(class = "ath-line__name", fullName), span(class = "ath-line__note", note),
          if (!is.na(place)) span(class = "ath-card__place", paste0("#", place)))
    }
    tags$div(
      class = "your-athletes-panel",
      pmap(filter(team, status == "On course"), function(fullName, where, shots, order, shooting, place, gap, level, feeling, legs, spare, margin, ...) {
        div(
          class = paste("ath-card", if (shooting) "is-shooting"), `data-athlete` = fullName, role = "button", tabindex = 0,
          div(class = "ath-card__top",
              span(class = "ath-card__name", fullName),
              if (!is.na(place)) tagList(span(class = "ath-card__gap", gap_text(place, gap)),
                                         span(class = "ath-card__place", paste0("#", place)))),
          feeling_line(level, feeling),
          if (!is.na(legs)) legs_bar(legs, spare, label = FALSE),
          if (is.finite(margin)) div(class = "ath-card__danger", sprintf("Leader %d s behind, about to lap", margin)),
          div(class = "ath-card__where", span(where), span(shots),
              if (nzchar(order)) span(class = "ath-card__order", order))
        )
      }),
      pmap(filter(team, status == "Resting"), \(fullName, ...) line(fullName, "Resting", NA, "is-waiting")),
      pmap(filter(team, status == "Lapped"), \(fullName, ...) line(fullName, "Lapped", NA, "is-out")),
      pmap(filter(team, status == "Not started"), \(fullName, ...) line(fullName, "Not started", NA, "is-waiting")),
      pmap(filter(team, status == "Finished"), \(fullName, place, gap, ...) line(fullName, gap_text(place, gap), place, "is-done"))
    )
  })

  # ---------------------------------------------------------------
  # Results
  # ---------------------------------------------------------------
  output$show_results_btn <- renderUI({
    if (finished()) actionButton("show_results", "Show Results", class = "bm-btn bm-btn--primary")
  })
  observeEvent(input$show_results, race_view("results"))
  observeEvent(input$back_to_race, race_view("race"))

  final_results <- reactive(compute_results(events(), race_ctx()$race_type, is_pursuit()))

  output$results_table <- DT::renderDT(results_datatable(final_results(), race_ctx()$nation))
  output$results_race_title <- renderUI({
    ctx <- race_ctx()
    results_title(ctx$race_type, ctx$gender, ctx$venue_id)
  })
  output$results_team_panel <- renderUI({
    ctx <- race_ctx()
    results_team_panel(final_results(), events(), ctx$race_type, ctx$nation)
  })

  # Sprint & Pursuit: the sprint is done and the pursuit hasn't been run yet
  pursuit_is_next <- reactive({
    !in_career() && identical(input$race_type, "SPPU") && is.null(race$sprint_seed())
  })

  output$finish_race_btn <- renderUI({
    if (pursuit_is_next()) {
      actionButton("next_race", "Start Pursuit \u2192", class = "bm-btn bm-btn--primary")
    } else {
      actionButton("finish_race", if (in_career()) "Finish & Save" else "Done", class = "bm-btn bm-btn--primary")
    }
  })

  observeEvent(input$next_race, {
    req(finished(), pursuit_is_next())
    seed   <- sprint_top60(final_results())
    roster <- pursuit_roster(seed)

    race$sprint_seed(seed)
    race$roster(roster)
    load_race(race, run_race(apply_venue_to_field(combined_df, input$venue_id), "PU", roster, seed,
                             coached = race_ctx()$nation))
  })

  observeEvent(input$finish_race, {
    if (!in_career()) {
      race_view("race")
      return()
    }
    req(finished())
    session$userData$record_race_results(final_results(), race$career_info(), unique(events()$fullName))
    showNotification("Results saved.", type = "message", duration = 2)
    session$userData$set_mode("career")
    session$userData$go_career_tab("HQ")
    reset_race(race)
  })
}
