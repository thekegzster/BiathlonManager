# Turns the data of the R version into the JSON files of the game:
#   Rscript game/tools/export_data.R     (from the main folder)
suppressMessages(source("R/globals.R"))
library(jsonlite)

write <- function(x, file) {
  writeLines(toJSON(x, digits = NA, na = "null", null = "null", auto_unbox = TRUE), file.path("game/data", file), useBytes = TRUE)
}

shots <- function(stance, what) {
  m <- as.matrix(combined_df[paste0(stance, "_shot", 1:5, "_", what)])
  lapply(seq_len(nrow(m)), \(i) unname(m[i, ]))
}
combined_df |>
  mutate(prone_shots = shots("prone", "avgSpeed"), prone_shots_sd = shots("prone", "sdSpeed"),
         stand_shots = shots("stand", "avgSpeed"), stand_shots_sd = shots("stand", "sdSpeed")) |>
  select(!matches("_shot[1-5]_")) |>
  write("athletes.json")

write(nation_scores, "nations.json")
write(left_join(venue_details, COURSES, by = "venue_id"), "venues.json")

# Career mode: the regions of the scouting map, names for juniors, past seasons and the record book
write(REGIONS, "regions.json")
JUNIOR_NAMES |>
  mutate(across(-nation, \(x) strsplit(x, ";"))) |>
  write("names.json")
writeLines(gsub(",?\"[a-z0-9_]+\":null", "", toJSON(REAL_SEASONS, digits = NA, na = "null")), "game/data/seasons.json", useBytes = TRUE)  # most columns are empty
write(REAL_BOOK, "book.json")
