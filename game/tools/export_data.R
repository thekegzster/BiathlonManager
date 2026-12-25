# Turns the tables in data/ into the JSON files of the game. Run it from the main folder after
# Webscrape_data.qmd or Season_history.R made new ones, then build the game (game/tools/build.sh):
#   Rscript game/tools/export_data.R
#
# Another folder at the end writes the files there instead of game/data.
suppressMessages(library(tidyverse))
library(jsonlite)

SEASON_YEAR          <- 2026
WORLD_CUP_MIN_RATING <- 70   # nations without a single athlete rated this high only race the IBU Cup
OUT                  <- c(commandArgs(trailingOnly = TRUE), "game/data")[1]

read  <- \(file) read_csv(file.path("data", file), show_col_types = FALSE)
json  <- \(x) toJSON(x, digits = NA, na = "null", null = "null", auto_unbox = TRUE)
write <- \(x, file) writeLines(json(x), file.path(OUT, file), useBytes = TRUE)

# ---- Athletes ----------------------------------------------------------------

# The data has one shooting accuracy rating; split it into prone and standing by how each hit
# rate compares with the athlete's gender
athletes <- read("combined_data_2526.csv") |>
  left_join(read("athlete_ages.csv"), by = "fullName") |>
  mutate(
    age  = SEASON_YEAR - birth_year,
    tilt = 5 * (as.numeric(scale(prone)) - as.numeric(scale(stand))),
    prone_rating = pmax(1, pmin(99, shoot_accuracy_rating + tilt)),
    stand_rating = pmax(1, pmin(99, shoot_accuracy_rating - tilt)),
    .by = gender
  ) |>
  select(-birth_year, -tilt)

shots <- function(stance, what) {
  m <- as.matrix(athletes[paste0(stance, "_shot", 1:5, "_", what)])
  lapply(seq_len(nrow(m)), \(i) unname(m[i, ]))
}
athletes |>
  mutate(prone_shots = shots("prone", "avgSpeed"), prone_shots_sd = shots("prone", "sdSpeed"),
         stand_shots = shots("stand", "avgSpeed"), stand_shots_sd = shots("stand", "sdSpeed")) |>
  select(!matches("_shot[1-5]_")) |>
  write("athletes.json")

# ---- Nations and venues ------------------------------------------------------

best <- summarise(athletes, best = max(overall_rating, 0, na.rm = TRUE), .by = c(nation, gender))
read("nation_scores_2526.csv") |>
  left_join(best, by = c(nat = "nation", gender = "gender")) |>
  transmute(nat, gender, spots, wc_spots = if_else(coalesce(best, 0) >= WORLD_CUP_MIN_RATING, spots, 0)) |>
  write("nations.json")
# The lap of every venue is a drawing of 700 by 230, from the finish line to the end of the range
write(left_join(read("venues.csv"), read("courses.csv"), by = "venue_id"), "venues.json")

# ---- Career mode -------------------------------------------------------------

# The regions of the scouting map, and names for juniors
write(read.csv("data/regions.csv", encoding = "UTF-8"), "regions.json")
read.csv("data/junior_names.csv", colClasses = "character") |>
  mutate(across(-nation, \(x) strsplit(x, ";"))) |>
  write("names.json")

# Past seasons (Season_history.R) and the record book: careers since 2005
seasons <- read("athlete_history.csv") |> filter(season < SEASON_YEAR)
writeLines(gsub(",?\"[a-z0-9_]+\":null", "", toJSON(seasons, digits = NA, na = "null")), file.path(OUT, "seasons.json"), useBytes = TRUE)  # most columns are empty

total   <- \(x) sum(x, na.rm = TRUE)
careers <- seasons |>
  mutate(gender = setNames(athletes$gender, athletes$fullName)[fullName]) |>
  arrange(season) |>
  summarise(nation = last(nation), first = min(season), last = max(season), wins = total(wc_wins), podiums = total(wc_podiums),
            gold = total(gold), silver = total(silver), bronze = total(bronze), points = total(wc_points), .by = c(fullName, gender)) |>
  mutate(across(first:points, as.numeric))
write(bind_rows(read("legends.csv"), careers), "book.json")
