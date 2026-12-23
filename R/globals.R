library(shiny)
library(tidyverse)
library(DT)

# tidymodels/infer also export observe(); make sure ours is always Shiny's
observe <- shiny::observe

# Data
combined_df   <- read_csv("data/combined_data_2526.csv", show_col_types = FALSE)
nation_scores <- read_csv("data/nation_scores_2526.csv", show_col_types = FALSE)

# Helpers first: later files use them while loading
source("R/utils_format.R")
source("R/utils_flags_range.R")
source("R/race_details.R")
source("R/venue_details.R")
source("R/simulate.R")
source("R/race_results.R")
source("R/state.R")
source("R/calendar.R")
source("R/career_saves.R")

for (f in list.files("R/ui", pattern = "\\.R$", full.names = TRUE)) source(f)
for (f in list.files("R", pattern = "^server_.*\\.R$", full.names = TRUE)) source(f)
