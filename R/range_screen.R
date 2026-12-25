# The whole shooting range: 30 mats with everyone who is shooting. The screen itself is
# drawn once; www/js/range.js fills the mats with what the server sends.

MATS     <- 30L
MAT_FREE <- 6  # seconds after the last shot until someone else can take the mat

# The mat each athlete shoots from, for every row of `shoots`. Where the first across the
# line wins, mats fill up in the order they arrive. Otherwise athletes choose: the first
# half of the range is for prone, the second for standing, and they have a favourite there.
assign_mats <- function(shoots, first_wins) {
  mats  <- integer(nrow(shoots))
  free  <- rep(-Inf, MATS)  # when each mat is free again
  prone <- grepl("prone", shoots$checkpoint_label)
  half  <- MATS %/% 2L
  wish  <- if (first_wins) {
    (ave(shoots$t_start, shoots$checkpoint_index, FUN = \(t) rank(t, ties.method = "first")) - 1) %% MATS + 1
  } else {
    map_dbl(shoots$fullName, \(n) sum(utf8ToInt(n) * seq_len(nchar(n))) %% half) + 1 + if_else(prone, 0L, half)
  }
  for (i in order(shoots$t_start)) {
    # From their wish on to the right, then round again
    zone  <- if (first_wins) seq_len(MATS) else if (prone[i]) seq_len(half) else half + seq_len(half)
    order <- c(zone[zone >= wish[i]], zone[zone < wish[i]])
    open  <- order[free[order] <= shoots$t_start[i]]
    mats[i] <- if (length(open)) open[1] else order[which.min(free[order])]
    free[mats[i]] <- shoots$shoot_end[i] + MAT_FREE
  }
  mats
}

# Surnames, with an initial where two athletes share one
short_names <- function(names) {
  surname <- word(names, -1)
  shared  <- surname %in% (tibble(names, surname) |> distinct() |> count(surname) |> filter(n > 1) |> pull(surname))
  if_else(shared, paste0(substr(names, 1, 1), ". ", surname), surname)
}

# What is on each mat now, for the browser. `active`: rows of range_now(); `bibs`: see
# leader_bibs()
range_mats <- function(active, nation, t, bibs = NULL) {
  # With more athletes than mats, the next one waits until the mat is free
  active <- active[order(active$shoot_end < t, active$t_start), ]
  active <- active[!duplicated(active$mat), ]
  lapply(seq_len(nrow(active)), function(i) {
    a      <- active[i, ]
    states <- target_states(a$shot_times[[1]], a$shot_hits[[1]], a$t_start, t)
    over   <- a$fired >= length(a$shot_times[[1]])
    list(
      mat = a$mat, key = paste(a$fullName, a$checkpoint_index), who = a$fullName, name = a$short, nation = a$nation,
      own = a$nation == nation, stance = if (grepl("prone", a$checkpoint_label)) "prone" else "stand", bib = bib_class(a$fullName, bibs),
      dots = I(map_chr(states, shot_dot_class)),
      spares = if (a$relay) spares_left(a$fired) else -1L,
      place = if (over) ordinal(a$place) else ""
    )
  })
}

range_screen_ui <- function() {
  figure <- function(stance, rifle, head, arms, body, legs) {
    tags$svg(class = paste0("shooter shooter--", stance), viewBox = "0 0 40 64", `aria-hidden` = "true",
             tags$path(class = "shooter__limb", d = legs), if (stance == "prone") tags$path(class = "shooter__limb", d = arms), tags$path(class = "shooter__body", d = body),
             if (stance == "stand") tags$path(class = "shooter__limb", d = arms), tags$path(class = "shooter__rifle", d = rifle), tags$circle(cx = head[1], cy = head[2], r = 4.5))
  }
  mat <- function(i) {
    div(
      class = "mat", `data-mat` = i,
      div(class = "mat__number", i),
      div(class = "mat__name"),
      div(class = "mat__board", lapply(1:5, \(k) span(class = "dot"))),
      div(class = "mat__spares"),
      div(class = "mat__lane"),
      div(
        class = "mat__place",
        # Seen from behind: standing with the left side to the target, and lying with the legs apart
        figure("stand", rifle = "M23 1 L22 20", head = c(18.5, 12.5), arms = "M19 24 L25 32 L23 16",
               body = "M14 21 Q19 17 22 22 Q24 30 23 40 L16 40 Q17 30 14 21 Z", legs = "M18 39 L17 60 L22 60 M21 39 L23 54 L28 54"),
        figure("prone", rifle = "M23 3 V17", head = c(20, 18), arms = "M13 28 L9 22 L16 17 M27 28 L31 23 L25 18",
               body = "M12 27 Q20 22 28 27 L25 44 L15 44 Z", legs = "M17 44 L13 61 M23 44 L28 61")
      ),
      div(class = "mat__mat", tags$img(alt = ""), span(class = "mat__rank"))
    )
  }
  half <- MATS %/% 2L
  div(
    class = "range-screen", id = "range_screen",
    # The bib of an athlete who leads both: half yellow, half red
    tags$svg(class = "svg-defs", width = 0, height = 0, `aria-hidden` = "true", HTML(
      '<linearGradient id="bib_both"><stop offset="50%" stop-color="#facc15"/><stop offset="50%" stop-color="#dc2626"/></linearGradient>')),
    div(class = "range-screen__top", span(class = "range-screen__title", textOutput("range_title", inline = TRUE)), uiOutput("range_wind", inline = TRUE),
        tags$button(type = "button", class = "bm-btn bm-btn--sm range-screen__close", onclick = "raceScreen('range', false)", "Close")),
    div(class = "range-screen__bank", lapply(seq_len(half), mat)),
    div(class = "range-screen__bank", lapply(half + seq_len(half), mat))
  )
}
