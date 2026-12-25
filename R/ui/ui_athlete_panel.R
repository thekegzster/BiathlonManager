# The athlete page of the race screens: ratings, their season, and the race so far.

# Share of the field this athlete out-skied in the season's individual races, and
# their hit rates in all races, spare rounds included. NA without any yet. Quick
# races (`st` is NULL) go by the real season behind the data.
season_stats <- function(st, athlete) {
  if (is.null(st)) {
    peers <- combined_df$skiSpeedKPH[combined_df$gender == athlete$gender]
    return(list(ski_percentile = clamp(round(100 * mean(peers <= athlete$skiSpeedKPH, na.rm = TRUE)), 1, 99),
                prone = athlete$prone, stand = athlete$stand))
  }
  hits <- shots <- c(prone = 0, stand = 0)
  ski  <- numeric()
  for (key in names(st$history$results)) {
    race   <- st$history$results[[key]]
    format <- getRaceDetails(strsplit(key, "|", fixed = TRUE)[[1]][3])$shoots
    me     <- match(athlete$fullName, race[["fullName"]])
    if (length(me) && !is.na(me)) {
      misses <- as.numeric(strsplit(race$shooting[me], "+", fixed = TRUE)[[1]])
      spares <- 0
      # Saves from before ski times were kept don't have them
      times <- race[["ski_seconds"]]
      if (length(times) > 1 && !is.na(times[me])) ski <- c(ski, mean(coalesce(times[-me], Inf) > times[me]))
    } else {
      # In a relay: "penalties+spare rounds" for every stage of their legs
      leg <- filter(bind_rows(race[["legs"]][race$nation == athlete$nation]), if_any(any_of("fullName"), \(n) n == athlete$fullName))
      if (nrow(leg) == 0) next
      stages <- strsplit(unlist(strsplit(leg$shooting, "  ", fixed = TRUE)), "+", fixed = TRUE)
      misses <- as.numeric(map_chr(stages, 1))
      spares <- as.numeric(map_chr(stages, 2))
    }
    stance <- rep_len(format, length(misses))  # fewer than usual if they were lapped
    for (s in names(hits)) {
      hits[[s]]  <- hits[[s]] + sum((5 - misses)[stance == s])
      shots[[s]] <- shots[[s]] + sum((5 + spares + 0 * misses)[stance == s])
    }
  }
  list(ski_percentile = if (length(ski)) clamp(round(100 * mean(ski)), 1, 99) else NA,
       prone = if (shots[["prone"]] > 0) hits[["prone"]] / shots[["prone"]] else NA,
       stand = if (shots[["stand"]] > 0) hits[["stand"]] / shots[["stand"]] else NA)
}

# For the screen; a dash without any races yet
percent_text <- function(x) if (is.na(x)) "\u2013" else paste0(round(100 * x), "%")
rank_text    <- function(x) if (is.na(x)) "\u2013" else ordinal(x)

misses_text <- function(n) if (n == 1) "1 miss" else paste(n, "misses")

# Place and gap after every shooting and at the finish, by time `t` and latest first. Before
# that comes where they are now: the last checkpoint they passed.
checkpoint_places <- function(events, name, t) {
  done <- events[events$t_end <= t & !events$lapped, ]
  mine <- done[done$fullName == name, ]
  mine <- mine[order(-mine$checkpoint_index), ]
  mine <- mine[mine$checkpoint_type == "SHOOT" | mine$is_finish | seq_len(nrow(mine)) == 1, ]
  map(seq_len(nrow(mine)), function(i) {
    times <- done$race_time[done$checkpoint_index == mine$checkpoint_index[i]]
    list(name = checkpoint_name(events, mine$checkpoint_index[i]), place = sum(times < mine$race_time[i]) + 1L,
         gap = mine$race_time[i] - min(times), misses = if (mine$checkpoint_type[i] == "SHOOT") mine$misses[i])
  })
}

athlete_panel <- function(athlete, st, events, t) {
  headshot <- headshot_src(athlete$fullName)
  stats    <- season_stats(st, athlete)
  tile     <- function(value, label) div(class = "sp-medal", div(class = "sp-medal__n", value), div(class = "sp-medal__lbl", label))
  standing <- function(series, label) {
    s <- st$standings[[paste0(series, "_", tolower(athlete$gender))]]
    s <- s[s$fullName == athlete$fullName, ]
    if (NROW(s) == 0) return(NULL)
    div(class = "ath-row", span(class = "ath-row__name", label), span(class = "ath-row__note", paste(s$points, "pts")),
        span(class = "ath-row__place", ordinal(s$rank)))
  }
  standings <- compact(list(standing("world_cup", "World Cup overall"), standing("ibu_cup", "IBU Cup overall")))
  passed    <- if (!is.null(events)) checkpoint_places(events, athlete$fullName, t)

  div(
    class = "bio-wrap",
    div(
      class = "bio-header",
      if (!is.null(headshot)) div(class = "bio-headshot-wrap", tags$img(src = headshot, class = "bio-headshot", alt = "")),
      div(
        class = "bio-header__info",
        div(class = "bio-header__name-row",
            tags$img(src = paste0("CountryFlags/", athlete$nation, ".png"), height = 20, class = "bio-flag", alt = athlete$nation),
            div(class = "bio-name", athlete$fullName)),
        div(class = "bio-sub", paste(athlete$nation, "\u2022", if (athlete$gender == "M") "Men" else "Women"))
      ),
      overall_badge(st, athlete$fullName, athlete$overall_rating)
    ),
    if (length(passed)) div(
      class = "ath-part", tags$h4("This race"),
      lapply(passed, function(p) {
        div(class = "ath-row", span(class = "ath-row__name", p$name), if (!is.null(p$misses)) span(class = "ath-row__note", misses_text(p$misses)),
            span(class = "ath-row__note", if (p$place == 1) "Leader" else paste0("+", formatMS(p$gap))),
            span(class = "ath-row__place", ordinal(p$place)))
      })
    ),
    div(
      class = "ath-part", tags$h4("This season"),
      standings,
      div(class = "sp-medals",
          tile(rank_text(stats$ski_percentile), "Ski Percentile"),
          tile(percent_text(stats$prone), "Prone"),
          tile(percent_text(stats$stand), "Standing"))
    ),
    div(class = "ath-part", tags$h4("Ratings"), skill_ratings(athlete, known = !is_unseen(st, athlete$fullName)))
  )
}
