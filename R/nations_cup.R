# The Nations Cup: one table for all nations over every World Cup and championship race.
# As in the real one, a nation's best three count in an individual race, everyone who
# finishes gets points, and relays are worth far more.

NATION_POINTS <- c(160, 154, 148, 143, 140, 138, 136, 134, 132, 131, 130:1)
RELAY_POINTS  <- c(420, 390, 360, 330, 310, 290, 270, 250, 230, seq(220, 10, by = -10))
NATION_BEST   <- 3L
NATIONS_SERIES <- c("World Cup", CHAMPS)

# rank, nation, points and where they come from: men, women, relay; plus wins
nations_cup <- function(state, results = state$history$results) {
  races <- results[sub("\\|.*", "", names(results) %||% character()) %in% NATIONS_SERIES]
  if (length(races) == 0) return(NULL)
  imap(races, function(r, key) {
    solo <- "fullName" %in% names(r)
    part <- if (!solo) "relay" else if (endsWith(key, "|M")) "men" else "women"
    best <- order(r$rank, na.last = NA)
    if (solo) best <- best[ave(seq_along(best), r$nation[best], FUN = seq_along) <= NATION_BEST]
    rank   <- r$rank[best]
    points <- if (solo) NATION_POINTS else RELAY_POINTS
    new_tibble(list(nation = r$nation[best], part = rep(part, length(best)), points = coalesce(points[rank], 0), win = rank == 1), nrow = length(best))
  }) |>
    bind_rows() |>
    summarise(
      men = sum(points[part == "men"]), women = sum(points[part == "women"]), relay = sum(points[part == "relay"]),
      points = sum(points), wins = sum(win), .by = nation
    ) |>
    arrange(desc(points), desc(wins), nation) |>
    mutate(rank = row_number()) |>
    select(rank, nation, points, men, women, relay, wins)
}

# For the outlook: points of every nation (columns) in every run (rows), from the places
# of a field in one race
nation_points <- function(ranks, nation) {
  points <- matrix(coalesce(NATION_POINTS[ranks], 0), nrow(ranks))
  vapply(split(seq_along(nation), nation), function(own) {
    mine <- points[, own, drop = FALSE]
    if (length(own) > NATION_BEST) mine[row_ranks(-mine) > NATION_BEST] <- 0
    rowSums(mine)
  }, numeric(nrow(ranks)))
}

nations_cup_ui <- function(table, nation) {
  if (NROW(table) == 0) return(div(class = "sp-no-results", "No races yet"))
  ours <- nation
  cell <- function(x) span(class = "nc__n", format(x, big.mark = ","))
  div(class = "nc",
      div(class = "nc__row nc__row--head", span(), span(), lapply(c("Men", "Women", "Relays", "Wins", "Points"), \(x) span(class = "nc__n", x))),
      pmap(table, function(rank, nation, points, men, women, relay, wins) {
        div(class = paste("nc__row", if (nation == ours) "is-mine"),
            span(class = "nc__place", rank), span(class = "nc__nation", HTML(flag_img(nation, height = 16)), nation),
            cell(men), cell(women), cell(relay), cell(wins), tags$b(class = "nc__n", format(points, big.mark = ",")))
      }))
}
