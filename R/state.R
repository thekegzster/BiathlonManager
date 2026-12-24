# Where every athlete is at race time `sim_time`. `turns`: fullName and nation, one row for
# each time an athlete goes out.
deriveState <- function(events, turns, sim_time) {
  ended  <- events$fullName[events$is_finish & events$t_end <= sim_time]
  out_on <- events$fullName[events$t_start <= sim_time & events$t_end > sim_time]
  begun  <- events$fullName[events$t_start <= sim_time]
  gone   <- lapped_by(events, sim_time)

  turns |>
    summarise(nation = first(nation), n = n(), .by = fullName) |>
    mutate(
      done   = map_int(fullName, \(name) sum(ended == name)),
      status = case_when(
        done >= n            ~ "Finished",
        fullName %in% out_on ~ "On course",
        !fullName %in% begun ~ "Not started",
        fullName %in% gone | nation %in% gone ~ "Lapped",
        done > 0             ~ "Resting",
        TRUE                 ~ "Not started"
      )
    ) |>
    select(fullName, nation, status)
}

# Reactive state of the race being set up or run, shared by the race modules.
new_race_state <- function() {
  list(
    roster      = reactiveVal(EMPTY_STARTLIST), # startlist
    events      = reactiveVal(NULL),            # simulated checkpoints
    coached     = reactiveVal(NULL),            # the same after the player's calls
    sim_time    = reactiveVal(0),               # playback position (seconds)
    running     = reactiveVal(FALSE),
    sprint_seed = reactiveVal(NULL),            # sprint results that seed a pursuit
    team        = reactiveVal(NULL),            # quick race team: list(gender, nation)
    picks       = reactiveVal(NULL),            # athletes chosen for a quick race; NULL = automatic
    career_info = reactiveVal(NULL),            # calendar context of a career race
    biathlete   = reactiveVal("")               # athlete open on the Biathlete tab
  )
}

# Load a simulated race and rewind the clock.
load_race <- function(race, events) {
  race$running(FALSE)
  race$sim_time(0)
  race$coached(NULL)
  race$events(events)
}

# Clear everything about the race except the chosen team.
reset_race <- function(race) {
  load_race(race, NULL)
  race$roster(EMPTY_STARTLIST)
  race$sprint_seed(NULL)
  race$picks(NULL)
  race$career_info(NULL)
  race$biathlete("")
}
