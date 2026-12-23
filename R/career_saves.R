# Career saves.

# --- Path helpers ------------------------------------------------------------

career_save_dir <- function() {
  dir <- file.path(path.expand("~"), "BiathlonManager", "career_saves")
  if (!dir.exists(dir)) dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  dir
}

sanitize_save_name <- function(x) {
  x <- trimws(x)
  # keep letters, numbers, space, underscore, dash
  x <- gsub("[^A-Za-z0-9 _-]", "", x)
  x <- gsub("\\s+", " ", x)
  x
}

career_save_path <- function(save_name) {
  file.path(career_save_dir(), paste0(save_name, ".rds"))
}

delete_career_state <- function(save_name) {
  save_name <- sanitize_save_name(save_name)
  path <- career_save_path(save_name)
  if (!file.exists(path)) return(FALSE)
  ok <- file.remove(path)
  isTRUE(ok)
}

# --- Listing ----------------------------------------------------------------

list_career_saves <- function() {
  dir <- career_save_dir()
  files <- list.files(dir, pattern = "\\.rds$", full.names = TRUE)
  if (length(files) == 0) {
    return(tibble::tibble(
      save_name = character(),
      path = character(),
      modified = as.POSIXct(character())
    ))
  }

  info <- file.info(files)
  tibble::tibble(
    save_name = sub("\\.rds$", "", basename(files)),
    path = files,
    modified = info$mtime
  ) |>
    dplyr::arrange(dplyr::desc(modified))
}

# --- Default career state ----------------------------------------------------

default_career_state <- function(player_name, save_name) {
  list(
    meta = list(
      save_name    = save_name,
      player_name  = player_name,
      created_at   = Sys.time(),
      last_saved_at = Sys.time(),
      version      = 2L
    ),
    progress = list(
      day    = 1L,
      season = 2026L
    ),
    roster = list(
      nation      = NULL,
      athletes    = tibble::tibble(),
      assignments = list(
        M = list(wc = character(), ibu = character()),
        W = list(wc = character(), ibu = character())
      )
    ),
    # By fullName: baseline changes, form, energy and setbacks, and this week's training plan (R/training.R)
    athlete_development = list(),
    training = list(assignments = list()),

    history = list(
      races   = tibble::tibble(),
      results = list()   # list of named result tibbles keyed by race key
    )
  )
}

# --- Save / Load -------------------------------------------------------------

save_career_state <- function(state) {
  stopifnot(is.list(state), !is.null(state$meta$save_name))
  state$meta$last_saved_at <- Sys.time()
  path <- career_save_path(state$meta$save_name)
  saveRDS(state, path)
  invisible(path)
}

load_career_state <- function(save_name) {
  save_name <- sanitize_save_name(save_name)
  path <- career_save_path(save_name)
  if (!file.exists(path)) stop("Save file not found.")
  readRDS(path)
}
