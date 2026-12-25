# The junior season: two races and the Junior World Championships (three races), for
# athletes of up to 23. They are one more series in the calendar, and all count for the overall.

JUNIOR        <- "Junior Cup"
JUNIOR_SPOTS  <- 4L
JUNIOR_EVENTS <- tribble(
  ~round, ~week, ~race_type,
       1,     2,       "SP",
       2,     5,       "IN",
       3,     9,       "IN",
       3,     9,       "SP",
       3,     9,       "PU"
)
JUNIOR_WORLDS <- 3L
SERIES        <- c(SERIES, JUNIOR)

# The squad that races a series; NULL for the championships, which are for all of them
SERIES_SQUADS <- setNames(c("wc", "ibu", "junior"), c("World Cup", "IBU Cup", JUNIOR))
squad_for     <- function(series) if (series %in% names(SERIES_SQUADS)) SERIES_SQUADS[[series]]

junior_event_name <- function(round) if (round == JUNIOR_WORLDS) "Junior World Championships" else JUNIOR

# Add the junior races that are still to come. They are the last rows of the calendar.
add_junior_races <- function(st) {
  cal <- st$calendar$race_calendar
  if (JUNIOR %in% cal$series) return(full_junior_worlds(st))
  events <- JUNIOR_EVENTS[JUNIOR_EVENTS$week > (st$time$week %||% 0L) - 1L & JUNIOR_EVENTS$week <= max(cal$week), ]
  if (nrow(events) == 0) return(st)

  hosts  <- setdiff(venue_details$venue_id, cal$venue_id)
  rounds <- unique(events$round)
  if (length(hosts) < length(rounds)) hosts <- unique(venue_details$venue_id)
  events$venue_id <- sample(hosts, length(rounds))[match(events$round, rounds)]
  events <- inner_join(events, select(venue_details, venue_id, venue = name, country, level), by = "venue_id")

  st$calendar$race_calendar <- rbind(cal, junior_races(events)[names(cal)])
  st$calendar$junior_stops  <- events |> transmute(series = JUNIOR, round, venue_id, name = venue, country, level) |> distinct() |> as.data.frame()
  st
}
# Both genders race everything, one kind of race after the other
junior_races <- function(events) {
  cross_join(events, tibble(gender = c("W", "M"))) |>
    mutate(series = JUNIOR, race_no = row_number(), .by = round) |>
    as.data.frame()
}

# Seasons that began when the Junior World Championships were only a sprint get the other
# races too, unless that sprint is over
full_junior_worlds <- function(st) {
  cal    <- st$calendar$race_calendar
  old    <- cal$series == JUNIOR & cal$round == JUNIOR_WORLDS
  events <- filter(JUNIOR_EVENTS, round == JUNIOR_WORLDS)
  if (!any(old) || all(events$race_type %in% cal$race_type[old]) || cal$week[old][1] < coalesce(st$time$week, 0L) ||
      any(startsWith(as.character(st$history$races[["key"]]), paste0(JUNIOR, "|", JUNIOR_WORLDS, "|")))) return(st)
  same  <- cal[old, ][1, setdiff(names(cal), c("race_type", "gender", "race_no", "series", "round", "week")), drop = FALSE]
  races <- junior_races(cross_join(events, same))
  st$calendar$race_calendar <- rbind(cal[!old, ], races[names(cal)])
  st
}

# Names in the other nations' junior teams: the best juniors who aren't good enough for
# their nation's World Cup or IBU Cup team.
junior_teams <- function(st, athletes, g) {
  nations <- filter(nation_pool(st), gender == g)
  athletes |>
    filter(gender == g, nation != norm_code(st$roster$nation)) |>
    arrange(desc(overall_rating)) |>
    left_join(select(nations, nation = nat, wc_spots, spots), by = "nation") |>
    mutate(place = row_number() - coalesce(wc_spots, 0), .by = nation) |>
    filter(is_junior(age), place > 0, place > pmin(coalesce(spots, 0), IBU_SPOTS) | overall_rating < IBU_READY) |>
    slice_head(n = JUNIOR_SPOTS, by = nation) |>
    pull(fullName)
}
junior_week <- function(st) any(st$calendar$race_calendar$series == JUNIOR & st$calendar$race_calendar$week == st$time$week)

# This season's overall, worked out from the results; NULL before the first race
junior_standings <- function(st, g) {
  results <- st$history$results
  results <- results[startsWith(names(results) %||% character(), JUNIOR) & endsWith(names(results) %||% character(), paste0("|", g))]
  reduce(unname(results), \(table, race) add_to_standings(table, race, c("fullName", "nation")), .init = NULL)
}

# Medals at the Junior World Championships by nation
junior_medals <- function(st) {
  results <- st$history$results
  worlds  <- results[startsWith(names(results) %||% character(), paste0(JUNIOR, "|", JUNIOR_WORLDS, "|"))]
  unlist(map(worlds, \(r) r$nation[r$rank <= 3]), use.names = FALSE)
}
