# Snow and skis. Every race has its own snow, which may change on the way. Each
# nation brings the same six pairs of skis, but how well a pair runs on the day
# differs. The player tests theirs and picks one; the other nations pick for
# themselves. `engine$skis` of a race holds all of it.

SNOW <- tribble(
  ~snow,   ~chance, ~from, ~to,
  "Cold",  0.3,       -15,  -8,
  "Fresh", 0.3,        -6,  -1,
  "Icy",   0.2,        -5,  -2,
  "Wet",   0.2,         0,   4
)
# What it can turn into, and what the live feed says when it does
SNOW_TURNS <- list(Cold = "Fresh", Fresh = c("Wet", "Icy"), Icy = c("Wet", "Fresh"), Wet = c("Fresh", "Icy"))
SNOW_NEWS  <- c(Fresh = "It starts to snow", Wet = "The snow is turning wet", Icy = "The snow is freezing")

TURN_CHANCE <- c(0, 0.3, 0.6, 0.8)
TURN_WITHIN <- 20 * 60  # seconds from the start

# Glide in percent of ski speed
FIT_SNOW   <- 0.7   # skis made for this snow; as much slower on any other
FIT_ALL    <- 0.15  # all-round skis, on every snow
PAIR_SD    <- 0.5   # between pairs of the same kind
TEST_SD    <- 0.2   # how far off one test run is
RIVAL_SD   <- 0.35  # how far off the other nations' choice is

# Test runs before the start for a ski service of this level
test_runs  <- function(level) 2L + as.integer(level)
TEST_GAIN  <- 0.3   # seconds a percent of glide is worth on the test hill

ski_fit <- function(kinds, snow) if_else(kinds == "All-round", FIT_ALL, if_else(kinds == snow, FIT_SNOW, -FIT_SNOW))

# `service`: named levels of the nations' ski service above average; NULL if all are equal.
draw_skis <- function(nations, coached = "", service = NULL) {
  now   <- sample(SNOW$snow, 1, prob = SNOW$chance)
  after <- sample(rep(SNOW_TURNS[[now]], 2), 1)
  risk  <- sample(TURN_CHANCE, 1, prob = c(0.35, 0.25, 0.25, 0.15))
  temps <- map_dbl(c(now, after), \(s) round(runif(1, SNOW$from[SNOW$snow == s], SNOW$to[SNOW$snow == s])))

  kinds <- rep(c(now, after, "All-round"), each = 2)
  luck  <- matrix(rnorm(length(nations) * 6, 0, PAIR_SD), ncol = 6, dimnames = list(nations, NULL))
  boost <- if (is.null(service)) 0 else coalesce(service[nations], 0)
  luck  <- luck + SERVICE_GLIDE * boost
  runs  <- test_runs(AVERAGE_LEVEL + if (coached %in% names(service)) service[[coached]] else 0)
  # Half of the skiing comes after a change of the weather
  hoped <- ski_fit(kinds, now) * (1 - risk / 2) + ski_fit(kinds, after) * risk / 2
  pick  <- max.col(sweep(luck, 2, hoped, "+") + rnorm(length(luck), 0, RIVAL_SD))
  names(pick) <- nations
  if (coached %in% nations) pick[[coached]] <- 1L

  list(
    snow     = c(now, after),
    temp     = temps,
    risk     = risk,
    turns_at = if (runif(1) < risk) runif(1, 0, TURN_WITHIN) else Inf,
    pairs    = paste(kinds, 1:2),
    kinds    = kinds,
    luck     = luck,
    pick     = pick,
    coached  = coached,
    runs     = runs,
    # Times on the test hill, one column per run
    tests    = if (coached %in% nations) {
      runif(1, 16, 20) - TEST_GAIN * (ski_fit(kinds, now) + luck[coached, ] + matrix(rnorm(6 * runs, 0, TEST_SD), nrow = 6))
    }
  )
}

# Share of ski speed each nation gains with its skis: one row per nation, before and
# after the weather turns. Compared with the other nations, so races don't get faster.
ski_glide <- function(skis) {
  glide  <- sapply(skis$snow, \(s) ski_fit(skis$kinds[skis$pick], s) + skis$luck[cbind(seq_along(skis$pick), skis$pick)])
  glide  <- matrix(glide, ncol = 2, dimnames = list(names(skis$pick), NULL))
  others <- rownames(glide) != skis$coached
  if (!any(others)) others <- !others
  sweep(glide, 2, colMeans(glide[others, , drop = FALSE])) / 100
}

snow_at <- function(skis, t) 1L + (t >= skis$turns_at)

# The race worked out again with another pair for the player's nation; before the start
choose_skis <- function(events, pair) {
  engine <- attr(events, "engine")
  engine$skis$pick[[engine$skis$coached]] <- pair
  build_race(engine)
}

# Lines for the live feed: how the player's skis run once they have done a lap, who has
# the best ones, and the weather.
ski_story <- function(events, skis, nation) {
  glide  <- ski_glide(skis)
  if (!nation %in% rownames(glide)) return(NULL)
  line   <- function(t, nation, name, text, tone = "", own = FALSE) tibble(t, id = "", nation, name, text, tone, own)
  report <- function(t) {
    now  <- glide[, snow_at(skis, t)]
    rank <- mean(now > now[[nation]])  # share of nations with better skis
    line(t, nation, "Your skis",
         if (rank < 0.15) "Flying" else if (rank < 0.45) "Running well" else if (rank < 0.75) "Nothing special" else "Slow",
         if (rank < 0.15) "good" else if (rank >= 0.75) "bad" else "", TRUE)
  }
  first <- min(events$t_end[events$nation == nation & events$lap == 1 & events$part == LAP_PARTS])
  best  <- names(which.max(glide[, snow_at(skis, first)]))
  lines <- bind_rows(report(first), if (best != nation) line(first, best, best, "The fastest skis out there"))
  if (skis$turns_at < max(events$t_end)) {
    again <- report(max(skis$turns_at, first) + 240)
    lines <- bind_rows(lines, line(skis$turns_at, "", "Weather", SNOW_NEWS[[skis$snow[2]]]),
                       if (skis$turns_at > first - 240 && again$text != lines$text[1]) again)
  }
  lines
}
