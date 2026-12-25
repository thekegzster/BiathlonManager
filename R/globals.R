library(shiny)
library(tidyverse)
library(DT)

# tidymodels/infer also export observe(); make sure ours is always Shiny's
observe <- shiny::observe

# Data
combined_df   <- read_csv("data/combined_data_2526.csv", show_col_types = FALSE)
nation_scores <- read_csv("data/nation_scores_2526.csv", show_col_types = FALSE)

# Age this season, from birth years published on biathlonresults.com
SEASON_YEAR <- 2026
athlete_ages <- read_csv("data/athlete_ages.csv", show_col_types = FALSE)

# The data has one shooting accuracy rating; split it into prone and standing by
# how each hit rate compares with the athlete's gender.
combined_df <- combined_df |>
  left_join(athlete_ages, by = "fullName") |>
  mutate(
    age  = SEASON_YEAR - birth_year,
    tilt = 5 * (as.numeric(scale(prone)) - as.numeric(scale(stand))),
    prone_rating = pmax(1, pmin(99, shoot_accuracy_rating + tilt)),
    stand_rating = pmax(1, pmin(99, shoot_accuracy_rating - tilt)),
    .by = gender
  ) |>
  select(-birth_year, -tilt)

# Nations without a single athlete rated this high only race the IBU Cup. Checked
# separately for men and women.
WORLD_CUP_MIN_RATING <- 70

add_world_cup_spots <- function(nations, athletes) {
  best <- summarise(athletes, best = max(overall_rating, 0, na.rm = TRUE), .by = c(nation, gender))
  nations |>
    left_join(best, by = c(nat = "nation", gender = "gender")) |>
    transmute(nat, gender, spots, wc_spots = if_else(coalesce(best, 0) >= WORLD_CUP_MIN_RATING, spots, 0))
}
nation_scores <- add_world_cup_spots(nation_scores, combined_df)

# Helpers first: later files use them while loading
source("R/utils_format.R")
source("R/utils_flags_range.R")
source("R/race_details.R")
source("R/venue_details.R")
source("R/startlists.R")
source("R/lapping.R")
source("R/ski_coaching.R")
source("R/range_screen.R")
source("R/finish_screen.R")
source("R/simulate.R")
source("R/weather.R")
source("R/race_results.R")
source("R/race_live.R")
source("R/state.R")
source("R/calendar.R")
source("R/championships.R")
source("R/squads.R")
source("R/junior_races.R")
source("R/nations_cup.R")
source("R/budget.R")
source("R/training.R")
source("R/potential.R")
source("R/peaks.R")
source("R/staff.R")
source("R/mood.R")
source("R/moments.R")
source("R/coach_jobs.R")
source("R/world.R")
source("R/scouting.R")
source("R/team_day.R")
source("R/recruits.R")
source("R/outlook.R")
source("R/goals.R")
source("R/career_history.R")
source("R/objectives.R")
source("R/comebacks.R")
source("R/season.R")
source("R/job.R")
source("R/career_race.R")
source("R/records.R")
source("R/career_saves.R")

for (f in list.files("R/ui", pattern = "\\.R$", full.names = TRUE)) source(f)
for (f in list.files("R", pattern = "^server_.*\\.R$", full.names = TRUE)) source(f)
