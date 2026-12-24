# The junior season: two races and the Junior World Championships, for athletes of up to 22.
# They are one more series in the calendar, without an overall.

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

# Other nations' juniors for one race. Those who raced elsewhere this week stay away.
junior_entries <- function(athletes, g, nation, busy) {
  athletes |>
    filter(gender == g, nation != !!nation, is_junior(age), !fullName %in% busy) |>
    slice_max(overall_rating + rnorm(n(), 0, 3), n = JUNIOR_SPOTS, by = nation, with_ties = FALSE) |>
    select(fullName, nation, gender)
}

# Medals at the Junior World Championships by nation
junior_medals <- function(st) {
  keys <- paste(JUNIOR, JUNIOR_WORLDS, JUNIOR_EVENTS$race_type[JUNIOR_WORLDS], c("M", "W"), sep = "|")
  unlist(map(st$history$results[keys], \(r) r$nation[r$rank <= 3]), use.names = FALSE)
}
