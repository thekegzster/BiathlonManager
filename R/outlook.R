# What a team can expect from the season ahead: the whole calendar played through many
# times with a much simpler race than the real one (ski speed, misses and a good or a
# bad day). The federation uses it to set goals of the right difficulty.

OUTLOOK_RUNS   <- 150
TEAM_RACES     <- c("RL", "MX", "SMX")
DAY_SPREAD     <- 0.018  # share of ski time, race to race
SEASON_SPREAD  <- 0.011  # share of ski time, all season
RELAY_SPREAD   <- 0.011  # share of a relay team's time
OUTLOOK_MISSES <- 1.05   # misses compared with the athletes' hit rates

# Ranks within every row of a matrix, 1 = lowest
row_ranks <- function(m) {
  rows <- as.vector(row(m))
  out  <- m
  out[order(rows, as.vector(m))] <- rep(seq_len(ncol(m)), nrow(m))
  out
}

# Who races where if every nation enters its best, in the order of their ratings
outlook_field <- function(athletes, nations, series) {
  athletes <- athletes |>
    mutate(wc_spots = coalesce(nations$wc_spots[match(paste(nation, gender), paste(nations$nat, nations$gender))], 0)) |>
    mutate(place = rank(-overall_rating, ties.method = "first"), .by = c(nation, gender))
  switch(series,
    "World Cup" = filter(athletes, place <= wc_spots),
    "IBU Cup"   = filter(athletes, place > wc_spots, place <= wc_spots + IBU_SPOTS),
    filter(athletes, place <= pmax(2, pmin(CHAMPS_SPOTS, wc_spots)))
  )
}

# list(finishes, overall, nations) for `runs` seasons:
#   finishes  every race of the nation's athletes and relay teams, like season_finishes()
#             plus the column run
#   overall   series, gender, fullName, run, rank: final places in the overall standings
#   nations   World Cup points of every nation, one row per run
#   cup       the nation's place in the Nations Cup, by run
season_outlook <- function(state, runs = OUTLOOK_RUNS) {
  nation   <- norm_code(state$roster$nation)
  nations  <- nation_pool(state)
  athletes <- athlete_pool(state)
  calendar <- state$calendar$race_calendar
  solo     <- list()
  overall  <- list()
  points   <- matrix(0, runs, n_distinct(nations$nat), dimnames = list(NULL, unique(nations$nat)))
  cup      <- points

  for (g in c("M", "W")) {
    for (series in setdiff(SERIES, JUNIOR)) {
      field <- filter(outlook_field(athletes, nations, series), gender == g)
      races <- calendar[calendar$series == series & calendar$gender == g & !calendar$race_type %in% TEAM_RACES, ]
      mine  <- which(field$nation == nation)
      if (nrow(races) == 0 || (length(mine) == 0 && series == "IBU Cup")) next
      n      <- nrow(field)
      noise  <- \(sd) matrix(rnorm(runs * n, 0, sd), runs)
      form   <- noise(SEASON_SPREAD)
      total  <- matrix(0, runs, n)
      sprint <- NULL
      for (i in order(races$round, races$race_no)) {
        type   <- races$race_type[i]
        format <- getRaceDetails(type)
        shots  <- 5 * table(factor(format$shoots, c("prone", "stand")))
        misses <- matrix(rbinom(runs * n, shots[["prone"]], rep(pmin(1, OUTLOOK_MISSES * (1 - field$prone)), each = runs)) +
                           rbinom(runs * n, shots[["stand"]], rep(pmin(1, OUTLOOK_MISSES * (1 - field$stand)), each = runs)), runs)
        ski    <- rep(3600 * format$ski_km[[g]] * format$ski_laps / field$skiSpeedKPH, each = runs)
        time   <- ski * (1 + form + noise(DAY_SPREAD)) + misses * format$penalty
        out    <- if (type == "PU") {
          time <- time + sprint
          row_ranks(sprint) > 60
        } else if (is_mass_start(type)) {
          row_ranks(-total - rep(field$overall_rating, each = runs) / 1000) > field_cap_for(type)
        }
        if (!is.null(out)) time[out] <- Inf
        if (type == "SP") sprint <- time
        rank <- row_ranks(time)
        if (!is.null(out)) rank[out] <- NA
        if (series != CHAMPS) total <- total + points_for_place(as.vector(rank))
        if (series != "IBU Cup") cup <- add_columns(cup, nation_points(rank, field$nation))
        solo[[length(solo) + 1]] <- tibble(
          run = rep(seq_len(runs), length(mine)), series, round = races$round[i], race_type = type, gender = g,
          fullName = rep(field$fullName[mine], each = runs), rank = as.vector(rank[, mine]), misses = as.vector(misses[, mine])
        )
      }
      if (series == CHAMPS) next
      if (series == "World Cup") {
        by_nation <- t(rowsum(t(total), field$nation))
        points[, colnames(by_nation)] <- points[, colnames(by_nation)] + by_nation
      }
      place <- row_ranks(-total)
      place[total == 0] <- NA
      overall[[length(overall) + 1]] <- tibble(run = rep(seq_len(runs), length(mine)), series, gender = g,
                                               fullName = rep(field$fullName[mine], each = runs), rank = as.vector(place[, mine]))
    }
  }
  relays   <- outlook_relays(athletes, nations, calendar, nation, runs)
  for (relay in compact(map(relays, "cup"))) cup <- add_columns(cup, relay)
  none     <- tibble(run = integer(), series = character(), round = integer(), race_type = character(), gender = character(),
                     fullName = character(), rank = numeric(), misses = numeric())
  finishes <- bind_rows(none, solo, map(relays, "finishes")) |> filter(!is.na(rank))
  list(finishes = finishes, overall = filter(bind_rows(none[c("run", "series", "gender", "fullName", "rank")], overall), !is.na(rank)),
       nations = points, cup = row_ranks(-cup)[, match(nation, colnames(cup))])
}

add_columns <- function(all, new) {
  new <- new[, colnames(new) %in% colnames(all), drop = FALSE]
  all[, colnames(new)] <- all[, colnames(new)] + new
  all
}

# One entry per relay: finishes of the own team, and every nation's points for the Nations Cup
outlook_relays <- function(athletes, nations, calendar, nation, runs) {
  races <- calendar[calendar$race_type %in% TEAM_RACES, ]
  pace  <- mutate(athletes, seconds = 3600 * 7.5 / skiSpeedKPH + 25 * 1.2 * (5 * (1 - prone) + 5 * (1 - stand)))
  map(seq_len(nrow(races)), function(i) {
    series <- races$series[i]
    legs   <- relay_legs(races$race_type[i], races$gender[i])
    teams  <- outlook_field(pace, nations, if (series == CHAMPS) "World Cup" else series)
    if (series != "IBU Cup") teams <- filter(pace, paste(nation, gender) %in% paste(teams$nation, teams$gender)[teams$wc_spots > 1])
    teams <- teams |>
      filter(gender %in% names(legs)) |>
      slice_max(overall_rating, n = 4, by = c(nation, gender), with_ties = FALSE) |>
      filter(row_number(-overall_rating) <= legs[gender], .by = c(nation, gender)) |>
      summarise(n = n(), seconds = mean(seconds), .by = nation) |>
      filter(n == sum(legs))
    mine <- match(nation, teams$nation)
    if (nrow(teams) == 0) return(NULL)
    time <- matrix(teams$seconds, runs, nrow(teams), byrow = TRUE) * (1 + rnorm(runs * nrow(teams), 0, RELAY_SPREAD))
    rank <- row_ranks(time)
    cup  <- if (series != "IBU Cup") matrix(coalesce(RELAY_POINTS[rank], 0), runs, dimnames = list(NULL, teams$nation))
    if (is.na(mine)) return(list(cup = cup))
    list(cup = cup, finishes = tibble(run = seq_len(runs), series, round = races$round[i], race_type = races$race_type[i], gender = races$gender[i],
           fullName = NA_character_, rank = rank[, mine], misses = NA_real_))
  })
}
