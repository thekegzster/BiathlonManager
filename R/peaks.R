# When athletes are at their best. Before the season the player chooses for the top of the
# team, by name in state$peaks; other nations' best athletes have their own plans. It moves
# form up around those weeks and down in the others, and evens out over a season.

PEAKS       <- c(early = "Early season", champs = "Championships", finish = "Final weeks")
PEAK_HEIGHT <- 5     # rating points
PEAK_WIDTH  <- 1.6   # weeks
PEAK_TEAM   <- 4L    # men and women the player plans for
RIVAL_PEAKS <- c(early = 0.13, champs = 0.45, finish = 0.13, none = 0.29)

# Form points of a plan for each of these weeks
peak_curve <- function(state, plan) {
  last   <- season_weeks(state)
  weeks  <- seq_len(last)
  champs <- if (is.null(state$calendar$championships)) last - 2 else champs_after(state$calendar) + 1.5
  top    <- switch(plan, early = 2, champs = champs, finish = last - 0.5)
  curve  <- PEAK_HEIGHT * exp(-((weeks - top) / PEAK_WIDTH)^2)
  curve - mean(curve)
}

# Form points of these athletes this week
peak_form <- function(state, names) {
  plans <- unlist(state$peaks)
  out   <- rep(0, length(names))
  week  <- state$time$week %||% 0L
  if (length(plans) == 0 || !is.null(state$offseason) || week < 1) return(out)
  now   <- map_dbl(set_names(names(PEAKS)), \(p) peak_curve(state, p)[min(week, season_weeks(state))])
  mine  <- plans[names]
  out[!is.na(mine)] <- now[mine[!is.na(mine)]]
  out
}

# A new season: other nations make their plans, the player starts without
new_peaks <- function(state) {
  best <- athlete_pool(state) |> filter(nation != norm_code(state$roster$nation), overall_rating >= 80)
  plan <- sample(names(RIVAL_PEAKS), nrow(best), TRUE, RIVAL_PEAKS)
  state$peaks <- as.list(setNames(plan, best$fullName)[plan != "none"])
  state
}

# Choosing the same again takes it back
choose_peak <- function(state, name, plan) {
  state$peaks[[name]] <- if (!identical(state$peaks[[name]], plan)) plan
  state
}

peak_team <- function(state) {
  own_athletes(state) |> slice_max(overall_rating, n = PEAK_TEAM, by = gender, with_ties = FALSE) |> arrange(gender, desc(overall_rating))
}

peak_label <- function(state, plan) if (plan == "champs" && !is.null(state$calendar$championships)) champs_name(current_season(state)) else PEAKS[[plan]]
