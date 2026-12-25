# The junior season: two races and the Junior World Championships, for athletes of up to 22.
# They are one more series in the calendar. All three count for the overall.

JUNIOR        <- "Junior Cup"
JUNIOR_SPOTS  <- 4L
JUNIOR_EVENTS <- tribble(
  ~round, ~week, ~race_type,
       1,     2,       "SP",
       2,     5,       "IN",
       3,     9,       "SP"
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
  if (JUNIOR %in% cal$series) return(st)
  events <- JUNIOR_EVENTS[JUNIOR_EVENTS$week > (st$time$week %||% 0L) - 1L & JUNIOR_EVENTS$week <= max(cal$week), ]
  if (nrow(events) == 0) return(st)

  hosts  <- setdiff(venue_details$venue_id, cal$venue_id)
  if (length(hosts) < nrow(events)) hosts <- unique(venue_details$venue_id)
  events$venue_id <- sample(hosts, nrow(events))
  events <- inner_join(events, select(venue_details, venue_id, venue = name, country, level), by = "venue_id")
  races  <- cross_join(events, tibble(gender = c("W", "M"), race_no = 1:2)) |> mutate(series = JUNIOR) |> arrange(round, race_no)

  st$calendar$race_calendar <- rbind(cal, as.data.frame(races)[names(cal)])
  st$calendar$junior_stops  <- events |> transmute(series = JUNIOR, round, venue_id, name = venue, country, level) |> as.data.frame()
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
  keys <- paste(JUNIOR, JUNIOR_WORLDS, JUNIOR_EVENTS$race_type[JUNIOR_WORLDS], c("M", "W"), sep = "|")
  unlist(map(st$history$results[keys], \(r) r$nation[r$rank <= 3]), use.names = FALSE)
}
