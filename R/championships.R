# The World Championships every February, or the Winter Games every fourth year.
# Two weeks after World Cup round 6 with nothing else on. They award medals, not
# World Cup points, and every nation may only enter its best few.

CHAMPS       <- "Championships"  # series name in the calendar and the results
CHAMPS_ROUND <- 0L               # one event of two weeks, outside the numbered rounds
CHAMPS_AFTER <- 6L               # held after this round of the World Cup and IBU Cup
CHAMPS_SPOTS <- 4L               # most athletes per nation in a race
SERIES       <- c("World Cup", "IBU Cup", CHAMPS)

CHAMPS_PROGRAMME <- tribble(
  ~week, ~race_type, ~gender,
      1,       "MX",     "X",
      1,       "SP",     "W",
      1,       "SP",     "M",
      1,       "PU",     "W",
      1,       "PU",     "M",
      2,       "IN",     "W",
      2,       "IN",     "M",
      2,      "SMX",     "X",
      2,       "RL",     "W",
      2,       "RL",     "M",
      2,       "MS",     "W",
      2,       "MS",     "M"
)

# Hosts already known in the real world; other years are drawn
CHAMPS_HOSTS <- c("2026" = "ANT", "2027" = "OTE", "2030" = "LGB")

is_games_year <- function(season) season %% 4 == 2
champs_name   <- function(season) if (is_games_year(as.numeric(season))) "Winter Games" else "World Championships"

current_season <- function(st) st$progress$season %||% SEASON_YEAR

# "World Cup", "IBU Cup" or the name of this season's championships
series_title <- function(series, season) if (series == CHAMPS) champs_name(season) else series

# "World Cup  •  Round 3", or just the name of the championships
event_title <- function(info, season) {
  if (info$series == CHAMPS) champs_name(season) else paste0(info$series, "  \u2022  Round ", info$round)
}

# The same, short: "World Cup R3"
event_short <- function(info, season) {
  if (info$series == CHAMPS) champs_name(season) else paste0(info$series, " R", info$round)
}

# ---- Calendar ----------------------------------------------------------------

# Give every race its week and put the championships between two rounds. A season
# that was already past February when it was saved goes on without them.
add_championships <- function(st) {
  cal <- st$calendar$race_calendar
  if ("week" %in% names(cal)) return(st)
  cal$week <- cal$round

  if ((st$time$week %||% 0L) <= CHAMPS_AFTER) {
    used <- st$calendar$world_cup_stops$venue_id
    free <- setdiff(venue_details$venue_id[venue_details$level == "WRL"], used)
    host <- coalesce(CHAMPS_HOSTS[as.character(current_season(st))], pick_one(free))
    host <- venue_details[venue_details$venue_id == host, ]

    length_weeks <- max(CHAMPS_PROGRAMME$week)
    later <- cal$round > CHAMPS_AFTER
    cal$week[later] <- cal$week[later] + as.integer(length_weeks)
    races <- with(CHAMPS_PROGRAMME, data.frame(
      series = CHAMPS, round = CHAMPS_ROUND, venue_id = host$venue_id, venue = host$name, country = host$country,
      level = host$level, race_no = seq_along(race_type), race_type, gender, week = as.integer(CHAMPS_AFTER + week)
    ))
    cal <- rbind(cal, races[names(cal)])
    st$calendar$championships <- data.frame(series = CHAMPS, round = CHAMPS_ROUND, host[c("venue_id", "name", "country", "level")])
  }
  st$calendar$race_calendar <- cal
  st
}

season_weeks <- function(st) as.integer(max(st$calendar$race_calendar$week %||% (ROUNDS + max(CHAMPS_PROGRAMME$week))))

# The round this season's championships follow. Seasons begun with an older calendar
# have them later.
champs_after <- function(calendar) {
  cal <- calendar$race_calendar
  as.integer(min(cal$week[cal$series == CHAMPS]) - 1)
}

# Weeks until the championships start: 0 in their first week, negative after that.
# NA if this season has none.
weeks_to_champs <- function(st, week = st$time$week) {
  if (is.null(st$calendar$championships)) return(NA_integer_)
  as.integer(champs_after(st$calendar) + 1L - week)
}

champs_on <- function(st) isTRUE(weeks_to_champs(st) %in% c(0L, -1L))

# ---- Teams -------------------------------------------------------------------

# Places for the player's nation in one race. Every nation can send two.
champs_spots <- function(nation, g, nations) {
  spots <- nation_spots(nation, g, nations)
  max(2L, min(CHAMPS_SPOTS, spots))
}

# Which athletes go there for a medal: the best of each World Cup nation.
is_contender <- function(athletes, nations) {
  spots <- nations$wc_spots[match(paste(athletes$nation, athletes$gender), paste(nations$nat, nations$gender))]
  place <- ave(-athletes$overall_rating, athletes$nation, athletes$gender, FUN = \(x) rank(x, ties.method = "first"))
  coalesce(spots, 0) > 0 & place <= CHAMPS_SPOTS & athletes$overall_rating >= 80
}

# In the last World Cup before the championships, many rivals save their energy.
skips_for_champs <- function(st, athletes) {
  if (!isTRUE(weeks_to_champs(st) == 1L)) return(rep(FALSE, nrow(athletes)))
  is_contender(athletes, nation_pool(st)) & athletes$energy < runif(nrow(athletes), 65, 95)
}

# ---- Medals ------------------------------------------------------------------

# One row per athlete on the podium; a relay medal gives everyone on the team a row.
race_medals <- function(st, results, info, starters) {
  podium <- results[results$rank <= 3, ]
  if (is_team_race(info$race_type)) {
    pool   <- athlete_pool(st)
    team   <- pool[pool$fullName %in% starters, c("fullName", "nation")]
    podium <- inner_join(podium[c("rank", "nation")], team, by = "nation", relationship = "one-to-many")
  }
  transmute(podium, season = as.integer(current_season(st)), race_type = info$race_type, gender = info$gender,
            rank = as.integer(rank), nation, fullName)
}

NO_MEDALS <- tibble(season = integer(), race_type = character(), gender = character(), rank = integer(),
                    nation = character(), fullName = character())
all_medals    <- function(st) st$medals %||% NO_MEDALS
season_medals <- function(st, season = current_season(st)) all_medals(st)[all_medals(st)$season == as.integer(season), ]

# Medals per nation, best first. A relay counts once.
medal_table <- function(medals) {
  medals |>
    distinct(season, race_type, gender, rank, nation) |>
    summarise(gold = sum(rank == 1), silver = sum(rank == 2), bronze = sum(rank == 3), total = n(), .by = nation) |>
    arrange(desc(gold), desc(silver), desc(bronze), nation) |>
    mutate(place = min_rank(-(gold * 1e4 + silver * 100 + bronze)))
}

# ---- The federation's goal ---------------------------------------------------

# Chance of a medal in one race for the nth best starter (or relay team), and the
# finish to expect from them. Measured from simulated championships.
medal_chance <- function(place) 3 * (1 - exp(-1 / 8)) * exp(-(place - 1) / 8)
relay_chance <- function(place) pmin(0.85, 3 * (1 - exp(-1 / 2.5)) * exp(-(place - 1) / 2.5))

# A number of medals, or for smaller teams one good result.
make_champs_goal <- function(st) {
  nation  <- norm_code(st$roster$nation)
  nations <- nation_pool(st)
  field   <- current_athletes(athlete_pool(st), st) |>
    mutate(place = rank(-overall_rating, ties.method = "first"), .by = c(nation, gender)) |>
    left_join(nations, by = c(nation = "nat", gender = "gender")) |>
    filter(coalesce(wc_spots, 0) > 0 | nation == !!nation)

  places <- field |>
    filter(place <= CHAMPS_SPOTS) |>
    mutate(place = rank(-overall_rating, ties.method = "first"), .by = gender) |>
    filter(nation == !!nation) |>
    pull(place)
  relays <- map_dbl(list("M", "W", c("M", "W")), function(g) {
    teams <- field |>
      filter(gender %in% g, place <= 4 / length(g)) |>
      summarise(n = n(), strength = mean(overall_rating), .by = nation) |>
      filter(n == 4) |>
      arrange(desc(strength))
    match(nation, teams$nation)
  })
  solo_races <- 4
  expected   <- solo_races * sum(medal_chance(places)) + sum(relay_chance(relays[c(1, 2, 3, 3)]), na.rm = TRUE)

  if (expected >= 0.8) return(list(kind = "medals", target = max(1, round(0.8 * expected))))
  ladder <- c(5, 10, 15, 20, 30, 40, 50, 60)
  list(kind = "champs_finish", target = min(ladder[ladder >= min(60, 0.5 * min(places))]))
}

champs_goal_status <- function(goal, st) {
  name <- champs_name(current_season(st))
  if (goal$kind == "medals") {
    won <- filter(medal_table(season_medals(st)), nation == norm_code(st$roster$nation))
    won <- if (nrow(won)) won$total else 0
    return(list(label = paste(goal$target, name, if (goal$target == 1) "medal" else "medals"),
                now = paste(won, "/", goal$target), done = won >= goal$target))
  }
  ranks <- own_finishes(st, CHAMPS)[["rank"]]
  best  <- if (length(ranks)) min(ranks)
  list(label = paste0("Top ", goal$target, " at the ", name), now = if (is.null(best)) "\u2013" else ordinal(best),
       done = !is.null(best) && best <= goal$target)
}
