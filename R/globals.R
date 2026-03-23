# R/globals.R
library(shiny)
library(tidyverse)
library(DT)

# Data
combined_df <- read_csv("data/combined_data_2526.csv", show_col_types = FALSE)
nation_scores <- read_csv("data/nation_scores_2526.csv")

# Source helpers / modules
source("R/utils_format.R")
source("R/utils_flags_range.R")
source("R/race_details.R")
source("R/venue_details.R")
source("R/simulate.R")
source("R/state.R")
source("R/career_saves.R")

# UI sections
source("R/ui/ui_setup.R")
source("R/ui/ui_race.R")
source("R/ui/ui_home.R")
source("R/ui/ui_new_game.R")
source("R/ui/ui_career.R")
source("R/ui/ui_shell.R")
source("R/ui/ui_biathlete_page.R")

# Server sections
source("R/server_setup.R")
source("R/server_race.R")
source("R/server_biathlete_page.R")
source("R/server_shell.R")
source("R/server_career.R")
source("R/server_myTeam.R")
source("R/server_calendar.R")
source("R/server_standings.R")
source("R/server_training.R")

# Build ui & server
ui <- build_ui()
