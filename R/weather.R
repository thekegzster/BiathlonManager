# Weather of a sprint or individual in the career. It differs for athletes who start
# early, in the middle or late, so the forecast is worth a look before choosing who
# starts when. The forecast is right most of the time.
#   weather: list(wind, snow, says = list(wind, snow, sure)), three values each
# Wind is the usual strength from -1 to 1, snow 0 (none), 1 (snow) or 2 (heavy snow).

START_GROUPS   <- c("Early", "Middle", "Late")
SNOW_CHANCE    <- 0.3
SNOW_SLOW      <- 0.014      # share of ski speed lost per level of snow
FORECAST_RIGHT <- c(sure = 0.9, unsure = 0.6)
RIVALS_FOLLOW  <- 0.35       # share of other nations' athletes who start when the forecast is good

has_start_groups <- function(info) info$race_type %in% c("SP", "IN", "SI")

draw_weather <- function() {
  steps <- c(0, 0.25, 0.5, 0.75)
  odds  <- c(0.25, 0.35, 0.25, 0.15)
  # The wind of the whole day, or one that picks up or drops during the race
  wind  <- sample(steps, 1, prob = odds)
  wind  <- if (runif(1) < 0.45) rep(wind, 3) else {
    other <- sample(setdiff(steps, wind), 1, prob = odds[steps != wind])
    turn  <- sample(1:2, 1)
    rep(c(wind, other), c(turn, 3 - turn))
  }
  snow <- if (runif(1) > SNOW_CHANCE) c(0, 0, 0) else {
    sample(list(c(0, 0, 1), c(0, 1, 1), c(1, 0, 0), c(1, 1, 0), c(0, 1, 0), c(1, 1, 1)), 1, prob = c(3, 2, 2, 2, 1, 1))[[1]] *
      sample(1:2, 1, prob = c(0.65, 0.35))
  }
  says <- list(wind = wind * sample(c(-1, 1), 1), snow = snow, sure = runif(1) < 0.5)
  real <- says[c("wind", "snow")]
  if (runif(1) > FORECAST_RIGHT[[if (says$sure) "sure" else "unsure"]]) {
    # It comes sooner or later than expected, or not at all
    surprise <- function(x) switch(sample(3, 1), c(x[1], x[1], x[2]), c(x[2], x[3], x[3]), rep(x[sample(c(1, 3), 1)], 3))
    real <- map(real, surprise)
  }
  c(real, list(says = says))
}

# The weather of a race stays the same once the player has seen it
race_weather <- function(st, info) if (has_start_groups(info)) st$calendar$weather[[race_key(info)]]
ensure_weather <- function(st, info) {
  if (has_start_groups(info) && is.null(race_weather(st, info))) st$calendar$weather[[race_key(info)]] <- draw_weather()
  st
}

# A value for every step of the race clock. In the middle of a group's race it is that
# group's weather. `n`: starters.
weather_line <- function(values, n, race_type) {
  half  <- if (race_type == "IN") 1500 else 720
  group <- n * 30 / 3
  approx(half + group * (1:3 - 0.5), values, (seq_len(900) - 1) * WIND_STEP, rule = 2)$y
}

snow_at   <- function(engine, t) if (is.null(engine$snow)) 0 else wind_at(engine$snow, t)
snow_word <- function(level) if (level >= 1.5) "Heavy snow" else if (level >= 0.4) "Snow"

# How bad the conditions are for each group, in seconds or so
weather_cost <- function(w) 45 * abs(w$wind) + 17 * w$snow

# ---- Who starts when ---------------------------------------------------------

group_size <- function(n) as.integer(ceiling(n / 3))  # the most athletes of one nation in a group

# A group for each of these athletes. `wish`: named by athlete, the most recent one first;
# whoever finds their group full gets one with room.
settle_groups <- function(names, wish = integer()) {
  size  <- group_size(length(names))
  wish  <- wish[names(wish) %in% names]
  room  <- rep(size, 3)
  out   <- setNames(rep(NA_integer_, length(names)), names)
  for (who in names(wish)) if (room[wish[[who]]] > 0) {
    out[who] <- wish[[who]]
    room[wish[[who]]] <- room[wish[[who]]] - 1L
  }
  for (who in names[is.na(out)]) {
    # Usually the best start in the middle or late
    g <- c(2L, 3L, 1L)[which.max(room[c(2, 3, 1)])]
    out[who] <- g
    room[g]  <- room[g] - 1L
  }
  out
}

# Move athletes to their start group: they swap bibs with someone of another nation.
# `groups`: of the player's athletes, by name. Some of the others follow the forecast.
use_start_groups <- function(roster, groups, weather, nation) {
  n     <- nrow(roster)
  if (n < 6 || is.null(weather)) return(roster)
  third <- ceiling(seq_len(n) * 3 / n)
  mine  <- roster$nation == nation
  cost  <- weather_cost(weather$says)
  good  <- which(cost == min(cost))
  wish  <- unname(groups[roster$fullName])
  follow <- !mine & runif(n) < RIVALS_FOLLOW & !third %in% good
  if (max(cost) - min(cost) > 5) wish[follow] <- good[sample.int(length(good), sum(follow), TRUE)]
  place <- seq_len(n)  # row of the athlete at every bib
  others <- which(!mine & !is.na(wish))
  for (i in c(others[sample.int(length(others))], which(mine & !is.na(wish)))) {
    at <- match(i, place)
    if (third[at] == wish[i]) next
    free <- which(third == wish[i] & !place %in% which(!is.na(wish) & (mine | !mine[i])))
    if (length(free) == 0) next
    to <- free[sample.int(length(free), 1)]
    place[c(at, to)] <- place[c(to, at)]
  }
  roster[place, ] |> mutate(order = row_number())
}
