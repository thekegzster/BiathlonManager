# Where the first across the line wins, whoever the leader catches a lap down has to
# leave the race. Their last row is cut off where it happened (`lapped`); they, and a
# relay team's later legs, have no rows after that and so no finish.

race_ids <- function(events) if ("leg" %in% names(events)) events$nation else events$fullName

pull_lapped <- function(events) {
  id <- race_ids(events)
  lap <- events$lap
  if ("leg" %in% names(events)) {
    per_leg <- events$laps[match(seq_len(max(events$leg)), events$leg)]
    lap     <- lap + c(0, cumsum(per_leg))[events$leg]
  }
  # The same points on every lap; the finish is another one than the range
  point  <- if_else(events$checkpoint_type == "SHOOT", LAP_PARTS + 1L, events$part)
  key    <- lap * 10 + point
  first  <- tapply(events$t_end, key, min)
  next_time <- as.numeric(first[as.character(key + 10)])
  next_time[lap + 1 == max(lap) & point == LAP_PARTS] <- NA
  margin <- next_time - events$t_end  # how far the leader is behind them, a lap ahead

  drop <- rep(FALSE, nrow(events))
  for (who in unique(id[coalesce(margin < 0, FALSE)])) {
    rows <- which(id == who)
    rows <- rows[order(events$checkpoint_index[rows])]
    at   <- which(margin[rows] < 0)[1]
    drop[rows[seq_along(rows) > at]] <- TRUE
    row  <- rows[at]
    # On the range they may finish shooting; out on the course they stop when caught
    if (events$checkpoint_type[row] == "SHOOT") next
    before <- tail(na.omit(margin[rows[seq_len(at - 1)]]), 1)
    share  <- if (length(before)) before / (before - margin[row]) else 0.5
    events$t_end[row]     <- events$t_start[row] + share * events$segment_seconds[row]
    events$lapped[row]    <- TRUE
    events$is_finish[row] <- FALSE
  }
  events[!drop, ]
}

# Who was lapped, and when: list(id = time)
lapped_at <- function(events) {
  id   <- race_ids(events)
  home <- id[events$is_finish & events$checkpoint_index == max(events$checkpoint_index)]
  out  <- !id %in% home
  if (!any(out)) return(numeric())
  tapply(events$t_end[out], id[out], max)
}
lapped_by <- function(events, t) { out <- lapped_at(events); as.character(names(out)[out <= t]) }

# Seconds until the leader catches this one, at the pace the leader has had so far.
# `places`: live_places()
lap_margin <- function(events, places, who, t) {
  if (nrow(places) == 0 || !who %in% places$id) return(Inf)
  lead <- events[events$id == places$id[1] & events$t_end <= t, ]
  laps <- sum(lead$checkpoint_type != "SHOOT") / LAP_PARTS
  if (laps < 1) return(Inf)
  (max(lead$t_end) - min(events$start_offset)) / laps - places$gap[places$id == who]
}
