# The finish line: the last metres in three lanes, the crowd behind them and a board with
# everyone's times. The screen is drawn once; www/js/finish.js moves the athletes.

FINISH_AHEAD <- 40  # seconds before the line from which the browser knows of an athlete
FINISH_AFTER <- 10

# Everyone who comes to the line, in relays also to hand over: id, who, name, nation, own,
# bib, when they cross it (`fin`), how fast they are compared with the others (`speed`),
# their lane, the place they take there, and whether the clock should slow down (`key`).
finish_runs <- function(events, nation, bibs, first_wins) {
  runs <- events[events$is_finish, ]
  runs <- runs[order(runs$t_end), ]
  if (nrow(runs) == 0) return(tibble(fin = numeric(), key = logical()))
  relay <- "leg" %in% names(events)
  place <- map_int(seq_len(nrow(runs)), \(i) sum(runs$race_time[seq_len(i)] < runs$race_time[i] & runs$checkpoint_index[seq_len(i)] == runs$checkpoint_index[i]) + 1L)
  # Those who arrive together take different lanes: the middle one if it is free, otherwise
  # the one that was used longest ago
  lane <- integer(nrow(runs))
  used <- c(-Inf, -Inf, -Inf)
  for (i in seq_len(nrow(runs))) {
    lane[i] <- if (used[2] < runs$t_end[i] - 4) 2L else which.min(used)
    used[lane[i]] <- runs$t_end[i]
  }
  tibble(
    id = paste(runs$fullName, runs$checkpoint_index), who = runs$fullName,
    name = if (relay) runs$nation else short_names(runs$fullName),
    nation = runs$nation, own = runs$nation == !!nation, bib = bib_class(runs$fullName, bibs),
    fin = runs$t_end, speed = clamp(median(runs$segment_seconds) / runs$segment_seconds, 0.85, 1.15), lane, place,
    key = own | first_wins & place <= if (relay) 4 else 10
  )
}

# What the browser needs at time `t`
finish_scene <- function(runs, t) {
  now <- runs[runs$fin > t - FINISH_AFTER & runs$fin < t + FINISH_AHEAD, ]
  list(t = t, runs = pmap(select(now, -key), list))
}

# The times so far: title, and one row per finisher (in relays also at the changeovers)
finish_board <- function(events, t, nation) {
  home <- events[events$is_finish & events$t_end <= t, ]
  if (nrow(home) == 0) return(NULL)
  k    <- max(home$checkpoint_index)
  home <- home[home$checkpoint_index == k, ]
  home <- home[order(home$race_time), ]
  relay <- "leg" %in% names(events)
  shots <- events[events$checkpoint_type == "SHOOT" & events$checkpoint_index <= k, ]
  who   <- if (relay) "nation" else "fullName"
  shots <- shots[shots[[who]] %in% home[[who]], ]
  # Misses of every shooting; in relays penalty loops and spare rounds so far
  shooting <- if (relay) paste0(tapply(shots$misses, shots$nation, sum)[home$nation], "+", tapply(pmax(0L, lengths(shots$shot_times) - 5L), shots$nation, sum)[home$nation])
              else tapply(shots$misses, shots$fullName, paste, collapse = "+")[home$fullName]
  list(title = checkpoint_name(events, k),
       rows  = tibble(place = seq_len(nrow(home)), nation = home$nation, shooting = unname(shooting), name = if (relay) home$nation else home$fullName, who = home$fullName,
                      time = home$race_time, gap = home$race_time - home$race_time[1], own = home$nation == !!nation, new = home$t_end == max(home$t_end)))
}

# 1234.56 -> "20:34.6"
format_tenths <- function(seconds) {
  tenths <- round(seconds * 10)
  long   <- tenths >= 36000
  minutes <- tenths %/% 600
  paste0(if_else(long, sprintf("%d:%02d", minutes %/% 60, minutes %% 60), sprintf("%d", minutes)), sprintf(":%04.1f", (tenths %% 600) / 10))
}

finish_board_ui <- function(board) {
  if (is.null(board)) return(div(class = "finish-board__empty", "\u2013:\u2013\u2013.\u2013"))
  tagList(
    div(class = "finish-board__title", board$title),
    # As text: up to a hundred rows, each time someone comes in
    div(class = "finish-board__rows", HTML(with(board$rows, paste0(
      "<div class='finish-row", if_else(own, " is-own", ""), if_else(new, " is-new", ""), "' role='button' tabindex='0' data-athlete=\"", htmltools::htmlEscape(who, TRUE), "\">",
      "<span class='finish-row__place'>", place, "</span><img src='CountryFlags/", nation, ".png' alt='", nation, "'>",
      "<span class='finish-row__name'>", htmltools::htmlEscape(name), "</span><span class='finish-row__shots'>", shooting, "</span><span class='finish-row__time'>", format_tenths(time), "</span>",
      "<span class='finish-row__gap'>", if_else(place > 1, paste0("+", if_else(gap < 60, sprintf("%.1f", gap), format_tenths(gap))), ""), "</span></div>", collapse = ""))))
  )
}

finish_screen_ui <- function() {
  div(
    class = "finish-screen", id = "finish_screen",
    # A new race starts with both screens closed, whatever was open in the last one
    tags$script("['range_open', 'finish_open'].forEach(function(id) { Shiny.setInputValue(id, false); });"),
    div(class = "range-screen__top", span(class = "range-screen__title", textOutput("finish_title", inline = TRUE)),
        tags$button(type = "button", class = "bm-btn bm-btn--sm range-screen__close", onclick = "raceScreen('finish', false)", "Close")),
    div(
      class = "finish-screen__body",
      div(
        class = "finish-scene", id = "finish_scene",
        div(class = "finish-crowd", `aria-hidden` = "true"),
        div(class = "finish-fence", `aria-hidden` = "true"),
        div(class = "finish-track", lapply(1:3, \(i) div(class = "finish-lane")),
            div(class = "finish-line"), div(class = "finish-gate", span("FINISH")))
      ),
      uiOutput("finish_board", class = "finish-board")
    ),
    tags$template(id = "skier", tags$svg(
      class = "skier", viewBox = "0 0 100 84", `aria-hidden` = "true", HTML(
        '<path class="skier__ski" d="M14 80 H80 Q88 80 91 74"/>
         <g class="skier__leg skier__leg--back"><path d="M42 48 L48 62 L36 78"/></g>
         <g class="skier__leg skier__leg--front"><path d="M42 48 L56 60 L52 78"/></g>
         <g class="skier__upper">
           <path class="skier__rifle" d="M31 48 L43 12"/>
           <path class="skier__bib" d="M35 45 L47 20 Q56 17 61 25 L49 51 Q40 53 35 45 Z"/>
           <circle class="skier__head" cx="64" cy="15" r="7"/><path class="skier__hat" d="M56.5 14 Q58 6 65 7 Q71 8 71 13 Z"/>
           <g class="skier__arm"><path class="skier__pole" d="M72 38 L50 80"/><path d="M55 26 L62 38 L72 37"/></g>
         </g>')))
  )
}
