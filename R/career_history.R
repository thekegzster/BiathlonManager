# Past seasons of the athletes: the real ones up to 2025, from data/athlete_history.csv
# (made by Season_history.R), and those played in this career, in state$careers. The game
# begins with the season of 2026, so that one is always played. One row per athlete and season:
#   overall, ski, shooting           ratings
#   wc_ and ibu_ place, points, starts, wins, podiums, top10, best
#   relays, relay_podiums            World Cup and championships
#   gold, silver, bronze             at championships, relays included
#   prone, stand                     hit rates

REAL_SEASONS <- read_csv("data/athlete_history.csv", show_col_types = FALSE) |> filter(season < SEASON_YEAR)

career_history <- function(state, name) {
  played <- state$careers[state$careers$fullName %in% name, ]
  bind_rows(played, REAL_SEASONS[REAL_SEASONS$fullName == name, ]) |> arrange(desc(season))
}

# The rows of the season that was just played, for everyone who raced
played_season <- function(state, season = current_season(state), rated = TRUE) {
  results <- state$history$results
  if (length(results) == 0) return(NULL)
  part  <- strsplit(names(results), "|", fixed = TRUE)
  races <- map2(results, part, function(r, p) {
    if (!"fullName" %in% names(r)) return(NULL)
    tibble(fullName = r$fullName, nation = r$nation, series = p[1], type = p[3], gender = p[4], rank = r$rank, shooting = as.character(r[["shooting"]] %||% NA))
  }) |> bind_rows()
  if (nrow(races) == 0) return(NULL)

  counts <- function(s, prefix) {
    rows <- filter(races, series == s)
    rows |>
      summarise(starts = n(), wins = sum(rank == 1, na.rm = TRUE), podiums = sum(rank <= 3, na.rm = TRUE), top10 = sum(rank <= 10, na.rm = TRUE),
                best = suppressWarnings(min(rank, na.rm = TRUE)), points = sum(points_for_place(rank)), .by = c(fullName, gender)) |>
      mutate(place = if_else(points > 0, min_rank(desc(points)), NA_integer_), best = if_else(is.finite(best), best, NA), .by = gender) |>
      select(-gender) |>
      rename_with(\(x) paste0(prefix, x), -fullName)
  }
  relays <- map2(results, part, function(r, p) {
    if (!"legs" %in% names(r) || !p[1] %in% NATIONS_SERIES) return(NULL)
    # Saves from before the legs had names don't know who ran
    map2(r$legs, r$rank, \(l, rank) tibble(fullName = unique(l[["fullName"]] %||% character()), rank = rank)) |> bind_rows()
  })
  relays <- bind_rows(c(list(tibble(fullName = character(), rank = numeric())), unname(relays))) |>
    summarise(relays = n(), relay_podiums = sum(rank <= 3, na.rm = TRUE), .by = fullName)
  medals <- summarise(season_medals(state, season), gold = sum(rank == 1), silver = sum(rank == 2), bronze = sum(rank == 3), .by = fullName)

  misses <- strsplit(as.character(races$shooting), "+", fixed = TRUE)
  stance <- map2(RACES_OF[races$type], lengths(misses), \(f, n) rep_len(f$shoots, n))
  shots  <- tibble(fullName = rep(races$fullName, lengths(misses)), miss = suppressWarnings(as.numeric(unlist(misses))), stance = unlist(stance)) |>
    filter(!is.na(miss)) |>
    summarise(prone = 1 - mean(miss[stance == "prone"]) / 5, stand = 1 - mean(miss[stance == "stand"]) / 5, .by = fullName)

  out <- distinct(races, fullName, .keep_all = TRUE) |>
    transmute(fullName, season = as.integer(!!season), nation) |>
    left_join(counts("World Cup", "wc_"), by = "fullName") |>
    left_join(counts("IBU Cup", "ibu_"), by = "fullName") |>
    left_join(relays, by = "fullName") |>
    left_join(medals, by = "fullName") |>
    left_join(shots, by = "fullName")
  if (rated) {
    now <- current_athletes(athlete_pool(state), state) |>
      transmute(fullName, overall = round(overall_rating), ski = round(ski_rating), shooting = round(shoot_accuracy_rating)) |>
      filter(!is_unseen(state, fullName))
    out <- left_join(out, now, by = "fullName")
  }
  out
}

# Careers that finished seasons before these were kept
ensure_careers <- function(state) {
  if ("wc_points" %in% names(state$careers) || length(state$past_seasons) == 0) return(state)
  again <- imap(state$past_seasons, \(past, year) played_season(replace(state, "history", list(past$history)), as.integer(year), rated = FALSE)) |> bind_rows()
  # Seasons that were kept without the points only need those
  state$careers <- if (NROW(state$careers) == 0) again else left_join(state$careers, select(again, fullName, season, wc_points, ibu_points), by = c("fullName", "season"))
  state
}
