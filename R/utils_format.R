# Small formatting and label helpers shared by every module.

`%||%` <- function(a, b) if (!is.null(a)) a else b

# Normalise nation / gender codes ("nor " -> "NOR"); NULL becomes "".
norm_code <- function(x) toupper(trimws(as.character(x %||% "")))

formatHMS <- function(seconds) {
  ifelse(
    is.na(seconds),
    NA_character_,
    sprintf(
      "%02d:%02d:%02d",
      as.integer(seconds %/% 3600),
      as.integer((seconds %% 3600) %/% 60),
      as.integer(seconds %% 60)
    )
  )
}

formatMS <- function(seconds) {
  seconds <- round(seconds)
  sprintf("%d:%02d", seconds %/% 60, seconds %% 60)
}

format_gap <- function(rank, gap_seconds) {
  ifelse(rank == 1, "\u2014", paste0("+", formatMS(gap_seconds)))
}

ordinal <- function(n) {
  suffix <- if (n %% 100 %in% 11:13) "th" else
    switch(as.character(n %% 10), "1" = "st", "2" = "nd", "3" = "rd", "th")
  paste0(n, suffix)
}

RACE_LABELS <- c(
  IN = "Individual", SI = "Short Individual", SP = "Sprint", PU = "Pursuit",
  SPPU = "Sprint & Pursuit", MS = "Mass Start", M6 = "Mass Start 60",
  RL = "Relay", MX = "Mixed Relay", SMX = "Single Mixed Relay"
)

race_label <- function(race_type) {
  rt <- as.character(race_type %||% "")
  if (rt %in% names(RACE_LABELS)) RACE_LABELS[[rt]] else rt
}

# e.g. "Men's Sprint"; mixed relays already say so in their name
race_title <- function(race_type, gender) {
  paste0(switch(as.character(gender %||% ""), M = "Men's ", W = "Women's ", ""), race_label(race_type))
}

# Relay formats are scored by nation instead of by athlete.
is_team_race <- function(race_type) isTRUE(race_type %in% c("RL", "MX", "SMX"))

# CSS suffix for a podium place, e.g. medal_class(1, "rr-pos--") -> "rr-pos--gold"
medal_class <- function(rank, prefix = "") {
  medal <- switch(as.character(rank), "1" = "gold", "2" = "silver", "3" = "bronze", NULL)
  if (is.null(medal)) "" else paste0(prefix, medal)
}
