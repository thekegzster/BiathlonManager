# R/utils_format.R
`%||%` <- function(a, b) if (!is.null(a)) a else b

.clamp01 <- function(x) pmin(1, pmax(0, x))

formatHMS <- function(seconds){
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
  mins <- seconds %/% 60
  secs <- seconds %% 60
  sprintf("%d:%02d", mins, secs)
}
