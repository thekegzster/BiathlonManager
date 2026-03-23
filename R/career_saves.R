# R/career_saves.R

# --- Path helpers ------------------------------------------------------------

career_save_dir <- function() {
  # For local play: store under user home in an app folder
  # You can also use: file.path(getwd(), "saves") if you prefer project-local.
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
    # Per-athlete form, fatigue, and cumulative training bonuses
    # Keys are fullName strings
    athlete_development = list(),

    # Training focus: list named by fullName -> "ski"/"prone"/"stand"/"recovery"/"prep"
    training = list(
      assignments = list()
    ),

    history = list(
      races   = tibble::tibble(),
      results = list()   # list of named result tibbles keyed by race key
    )
  )
}

# ---- Development helpers ---------------------------------------------------

# Get (or create) development entry for an athlete
get_dev <- function(state, name) {
  d <- state$athlete_development[[name]]
  if (is.null(d)) {
    d <- list(form = 1.0, fatigue = 0.0,
              ski_bonus = 0.0, prone_bonus = 0.0, stand_bonus = 0.0)
  }
  d
}

# Build a form_map and updated state after one week of training
apply_training_week <- function(state) {
  assignments <- state$training$assignments %||% list()

  # Training effects per focus per week (modest but meaningful over a season)
  focus_effects <- list(
    ski       = list(ski_bonus = 0.4,  form_delta =  0.02, fatigue_delta =  0.05),
    prone     = list(prone_bonus = 0.004, form_delta =  0.01, fatigue_delta =  0.03),
    stand     = list(stand_bonus = 0.004, form_delta =  0.01, fatigue_delta =  0.03),
    recovery  = list(form_delta =  0.06, fatigue_delta = -0.15),
    prep      = list(ski_bonus = 0.15, prone_bonus = 0.002, stand_bonus = 0.002,
                     form_delta =  0.01, fatigue_delta =  0.02)
  )

  for (nm in names(assignments)) {
    focus <- assignments[[nm]] %||% "prep"
    fx    <- focus_effects[[focus]] %||% focus_effects[["prep"]]
    dev   <- get_dev(state, nm)

    dev$ski_bonus   <- (dev$ski_bonus   %||% 0) + (fx$ski_bonus   %||% 0)
    dev$prone_bonus <- (dev$prone_bonus %||% 0) + (fx$prone_bonus %||% 0)
    dev$stand_bonus <- (dev$stand_bonus %||% 0) + (fx$stand_bonus %||% 0)

    # Form drifts toward 1.0 naturally, then training modifies it
    current_form <- dev$form %||% 1.0
    natural_drift <- (1.0 - current_form) * 0.15   # regression to mean
    dev$form <- max(0.80, min(1.20, current_form + natural_drift + (fx$form_delta %||% 0)))

    dev$fatigue <- max(0.0, min(1.0, (dev$fatigue %||% 0) + (fx$fatigue_delta %||% 0)))

    state$athlete_development[[nm]] <- dev
  }

  # Athletes with no assignment still drift toward form = 1.0
  state
}

# Build a form_map (fullName -> multiplier) from current state
build_form_map <- function(state) {
  devs <- state$athlete_development %||% list()
  vapply(names(devs), function(nm) {
    d <- devs[[nm]]
    base_form <- d$form %||% 1.0
    fatigue_penalty <- (d$fatigue %||% 0) * 0.05  # max -5% from fatigue
    max(0.80, min(1.20, base_form - fatigue_penalty))
  }, numeric(1))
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
