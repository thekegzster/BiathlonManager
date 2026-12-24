# Where every athlete is at race time `sim_time`: last completed checkpoint + status.
deriveState <- function(field_events, sim_time) {
  first_rows <- field_events[!duplicated(field_events$fullName), ]

  # Rows are ordered by checkpoint within each athlete, so the last completed
  # row per athlete is their latest checkpoint.
  done <- field_events[field_events$t_end <= sim_time, ]
  done <- done[!duplicated(done$fullName, fromLast = TRUE), ]
  at   <- match(first_rows$fullName, done$fullName)

  tibble(
    fullName         = first_rows$fullName,
    nation           = first_rows$nation,
    checkpoint_label = coalesce(done$checkpoint_label[at], "No checkpoint"),
    status           = case_when(
      sim_time < first_rows$start_offset ~ "Not started",
      done$is_finish[at]                 ~ "Finished",
      TRUE                               ~ "On course"
    )
  )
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
