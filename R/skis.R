# Snow and skis. Every race has its own snow, which may change on the way. Each
# nation brings the same six pairs of skis, but how well a pair runs on the day
# differs. The player sends pairs down the test hill two at a time, picks one and
# chooses a finish for it; the other nations decide for themselves. `engine$skis` of
# a race holds all of it.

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
RIVAL_SD   <- 0.35  # how far off the other nations' choice is

# Tests before the start for a ski service of this level. Each compares two pairs.
test_runs  <- function(level) 1L + as.integer(level)
TEST_GAIN  <- 8     # metres further on the test hill for a percent more glide
TEST_SD    <- 2     # metres a test is off

# What is put on the skis last. A fast finish wears off on the way, a lasting one
# starts slow and is better than the others' at the end. New snow or a thaw takes
# the difference away.
FINISHES   <- c("Fast start" = 1, "Even" = 0, "Lasting" = -1)
FINISH_GAIN <- 0.8  # percent of ski speed at the start
WEAR       <- c(Cold = 1.1, Fresh = 0.9, Icy = 1.3, Wet = 0.95)  # at 1, a fast start is lost again by the finish
WEAR_SD    <- 0.3   # differs from day to day

# Long races wear skis more
wear_length <- function(race_type) {
  fmt <- getRaceDetails(race_type)
  1 + 0.15 * clamp((fmt$ski_km[["M"]] * fmt$ski_laps - 5) / 15, 0, 1)
}

# Percent of ski speed gained by a finish, `done` (0-1) of the way through the race
finish_glide <- function(finish, wear, done) unname(FINISHES[finish]) * FINISH_GAIN * (1 - 2 * wear * done)

# The same for every lap as far as anyone can tell before the start
finish_outlook <- function(skis, finish, race_type) {
  laps <- getRaceDetails(race_type)$ski_laps
  done <- (seq_len(laps) - 0.5) / laps
  finish_glide(finish, WEAR[[skis$snow[1]]] * wear_length(race_type), done) * (1 - skis$risk * done)
}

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
  finish <- setNames(sample(names(FINISHES), length(nations), replace = TRUE), nations)
  if (coached %in% nations) {
    pick[[coached]]   <- 1L
    finish[[coached]] <- "Even"
  }

  list(
    snow     = c(now, after),
    temp     = temps,
    risk     = risk,
    turns_at = if (runif(1) < risk) runif(1, 0, TURN_WITHIN) else Inf,
    pairs    = paste(kinds, 1:2),
    kinds    = kinds,
    luck     = luck,
    pick     = pick,
    finish   = finish,
    wear     = WEAR[[now]] * max(0.3, rnorm(1, 1, WEAR_SD)),
    coached  = coached,
    runs     = runs,
    test_off = if (coached %in% nations) rnorm(runs, 0, TEST_SD)
  )
}

# Metres pair `a` glides further than pair `b` in the player's test number `run`
ski_duel <- function(skis, a, b, run) {
  glide <- ski_fit(skis$kinds, skis$snow[1]) + skis$luck[skis$coached, ]
  round(TEST_GAIN * (glide[[a]] - glide[[b]]) + skis$test_off[[run]])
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

# The race worked out again with other skis for the player's nation; before the start
choose_skis <- function(events, pair = NULL, finish = NULL) {
  engine <- attr(events, "engine")
  mine   <- engine$skis$coached
  if (!is.null(pair)) engine$skis$pick[[mine]] <- pair
  if (!is.null(finish)) engine$skis$finish[[mine]] <- finish
  build_race(engine)
}

# Lines for the live feed: how the player's skis run once they have done a lap and near
# the end, who has the best ones, and the weather.
ski_story <- function(events, skis, nation, race_type) {
  glide  <- ski_glide(skis)
  if (!nation %in% rownames(glide)) return(NULL)
  line   <- function(t, nation, name, text, tone = "", own = FALSE) tibble(t, id = "", nation, name, text, tone, own)
  wear   <- skis$wear * wear_length(race_type)
  at     <- function(t, done) {
    period <- snow_at(skis, t)
    glide[, period] + (if (period == 1) finish_glide(skis$finish[rownames(glide)], wear, done) / 100 else 0)
  }
  report <- function(t, done) {
    now  <- at(t, done)
    rank <- mean(now > now[[nation]])  # share of nations with better skis
    line(t, nation, "Your skis",
         if (rank < 0.15) "Flying" else if (rank < 0.45) "Running well" else if (rank < 0.75) "Nothing special" else "Slow",
         if (rank < 0.15) "good" else if (rank >= 0.75) "bad" else "", TRUE)
  }
  first <- min(events$t_end[events$nation == nation & events$lap == 1 & events$part == LAP_PARTS])
  laps  <- max(events$lap)
  best  <- names(which.max(at(first, 1 / laps)))
  lines <- bind_rows(report(first, 1 / laps), if (best != nation) line(first, best, best, "The fastest skis out there"))
  if (skis$turns_at < max(events$t_end)) {
    again <- report(max(skis$turns_at, first) + 240, 0.5)
    lines <- bind_rows(lines, line(skis$turns_at, "", "Weather", SNOW_NEWS[[skis$snow[2]]]),
                       if (skis$turns_at > first - 240 && again$text != lines$text[1]) again)
  }
  # Worn skis, or skis that last, show on the last lap
  late <- min(events$t_end[events$nation == nation & events$lap == laps & events$part == 1])
  end  <- report(late, 1 - 0.75 / laps)
  if (late < skis$turns_at && end$text != lines$text[1]) lines <- bind_rows(lines, end)
  lines
}
