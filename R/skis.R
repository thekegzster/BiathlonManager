# Snow and skis. Every race has its own snow, which may change on the way. The player's
# team has a small fleet of good pairs, each with stars and the snow it runs on; on any
# other snow, and for everyone without one, skis are standard. `engine$skis` of a race
# holds all of it. In career mode the fleet grows in the workshop (R/workshop.R).

SNOW <- tribble(
  ~snow,   ~from, ~to,
  "Cold",    -15,  -8,
  "Fresh",    -6,  -1,
  "Wet",       0,   4
)
SNOW_NEWS   <- c(Cold = "It's getting colder", Fresh = "It starts to snow", Wet = "The snow is turning wet")
TURN_CHANCE <- c(0, 0.3, 0.6)
TURN_WITHIN <- 20 * 60  # seconds from the start

MAX_STARS      <- 5L
STANDARD_STARS <- 2L

# Glide in percent of ski speed compared with an average team: 1 is 15 seconds in a sprint
STAR_GLIDE  <- 0.267   # per star; the best skis are worth 10 seconds
AVERAGE_SKI <- 2.5     # stars of an average team
BEST_GLIDE  <- STAR_GLIDE * (MAX_STARS - AVERAGE_SKI)
RIVAL_SD    <- 0.28    # between the other nations, on the day

# ---- The fleet ---------------------------------------------------------------

SKI_NAMES <- c("Arrow", "Avalanche", "Blizzard", "Breeze", "Bullet", "Comet", "Falcon", "Frostbite", "Ghost", "Lightning",
               "Lucky Seven", "Lynx", "Midnight", "Northern Light", "Old Faithful", "Reindeer", "Rocket", "Silver Fox",
               "Snowbird", "Storm", "Swift", "Thunder", "Viper", "Whisper", "Wolverine")
ANY_SNOW  <- "Any"

# New pairs, named unlike the ones in `taken`
new_pairs <- function(snow, stars, taken = character()) {
  tibble(name = sample(setdiff(SKI_NAMES, taken), length(snow)), snow = snow, stars = as.integer(stars), podiums = 0L)
}

# A team that has been at it for a while, for quick races
quick_fleet <- function() {
  new_pairs(c(SNOW$snow, sample(SNOW$snow, 2)), sample(3:5, 5, replace = TRUE, prob = c(0.5, 0.3, 0.2)))
}

# Stars of every pair on this snow. `extra`: a star more on all skis this week.
stars_on <- function(fleet, snow, extra = 0L) {
  pmin(MAX_STARS, if_else(fleet$snow %in% c(snow, ANY_SNOW), pmax(fleet$stars, STANDARD_STARS), STANDARD_STARS) + extra)
}

# Who gets which pair unless the player decides: the best skis today for the best
# athletes. `athletes`: best first. 0 means standard skis.
hand_out <- function(skis, athletes) {
  # Half of the skiing comes after a change of the weather
  worth <- stars_on(skis$fleet, skis$snow[1]) * (1 - skis$risk / 2) + stars_on(skis$fleet, skis$snow[2]) * skis$risk / 2
  best  <- order(-worth)
  best  <- best[worth[best] > STANDARD_STARS]
  setNames(c(best, rep(0L, length(athletes)))[seq_along(athletes)], athletes)
}

# ---- A race ------------------------------------------------------------------

# `team`: list(nation, fleet, extra, service, snow) of the player, or NULL if nobody has a
# fleet. `service`: named levels of the nations' ski service above average. `snow`: if it
# is known already. `athletes`: the player's starters, best first.
draw_skis <- function(nations, team = NULL, athletes = character()) {
  now   <- team$snow %||% sample(SNOW$snow, 1)
  after <- sample(setdiff(SNOW$snow, now), 1)
  risk  <- sample(TURN_CHANCE, 1, prob = c(0.5, 0.3, 0.2))
  temps <- map_dbl(c(now, after), \(s) round(runif(1, SNOW$from[SNOW$snow == s], SNOW$to[SNOW$snow == s])))

  service <- coalesce(unname(team$service[nations]) %||% rep(0, length(nations)), 0)
  service <- SERVICE_GLIDE * (service - mean(service))
  # Good skis on one snow are often good on another
  common  <- rnorm(length(nations))
  rivals  <- sapply(1:2, \(i) service + RIVAL_SD * (sqrt(0.5) * common + sqrt(0.5) * rnorm(length(nations))))
  rivals  <- matrix(pmax(-BEST_GLIDE, pmin(BEST_GLIDE, rivals)), ncol = 2, dimnames = list(nations, NULL))

  skis <- list(
    snow     = c(now, after),
    temp     = temps,
    risk     = risk,
    turns_at = if (runif(1) < risk) runif(1, 0, TURN_WITHIN) else Inf,
    rivals   = rivals,
    nation   = team$nation %||% "",
    fleet    = team$fleet,
    service  = if (length(service) && isTRUE(team$nation %in% nations)) service[[match(team$nation, nations)]] else 0,
    extra    = team$extra %||% 0L
  )
  if (!is.null(skis$fleet)) skis$worn <- hand_out(skis, athletes)
  skis
}

# Stars today of the skis these athletes of the player are on. `period`: 1 before and 2
# after the weather turns.
worn_stars <- function(skis, names, period = 1L) {
  stars <- c(min(MAX_STARS, STANDARD_STARS + skis$extra), stars_on(skis$fleet, skis$snow[period], skis$extra))
  stars[coalesce(unname(skis$worn[names]), 0L) + 1L]
}

# Percent of ski speed gained with this many stars
star_glide <- function(skis, stars) pmin(BEST_GLIDE, STAR_GLIDE * (stars - AVERAGE_SKI) + skis$service)

# Share of ski speed gained by the skis: one row per athlete, before and after the
# weather turns.
ski_glide <- function(skis, athletes) {
  glide <- skis$rivals[athletes$nation, , drop = FALSE]
  mine  <- !is.null(skis$fleet) & athletes$nation == skis$nation
  if (any(mine)) glide[mine, ] <- sapply(1:2, \(p) star_glide(skis, worn_stars(skis, athletes$fullName[mine], p)))
  glide / 100
}

snow_at <- function(skis, t) 1L + (t >= skis$turns_at)

# Give a pair to an athlete of the player, who swaps with whoever has it. Their own pair
# again puts them on standard skis.
swap_skis <- function(worn, athlete, pair) {
  before <- worn[[athlete]]
  worn[worn == pair & names(worn) != athlete] <- before
  worn[[athlete]] <- if (before == pair) 0L else as.integer(pair)
  worn
}

# The race worked out again with other skis; before the start
give_skis <- function(events, athlete, pair) {
  engine <- attr(events, "engine")
  engine$skis$worn <- swap_skis(engine$skis$worn, athlete, pair)
  build_race(engine)
}

worn_skis <- function(events) attr(events, "engine")$skis$worn

# Lines for the live feed once the first lap is done and after the weather turned: the
# player's best pair out there, and the nation with the best skis.
ski_story <- function(events, skis, nation) {
  if (is.null(skis$fleet) || !nation %in% events$nation) return(NULL)
  line   <- function(t, nation, name, text, tone = "", own = FALSE) tibble(t, id = "", nation, name, text, tone, own)
  others <- skis$rivals[rownames(skis$rivals) != nation, , drop = FALSE]
  if (nrow(others) == 0) return(NULL)
  out    <- events[events$nation == nation, ]
  report <- function(t) {
    p     <- snow_at(skis, t)
    names <- unique(out$fullName[out$t_start <= t])
    stars <- worn_stars(skis, names, p)
    top   <- which.max(stars)
    pair  <- skis$worn[[names[top]]]
    rank  <- mean(others[, p] > star_glide(skis, stars[top]))  # share of nations with better skis
    what  <- if (pair > 0 && stars[top] > STANDARD_STARS + skis$extra) skis$fleet$name[pair] else "Standard skis"
    line(t, nation, names[top], paste0(what, if (rank < 0.12) ": flying" else if (rank < 0.4) ": running well" else if (rank < 0.75) ": nothing special" else ": slow"),
         if (rank < 0.12) "good" else if (rank >= 0.75) "bad" else "", TRUE)
  }
  first <- min(out$t_end[out$lap == 1 & out$part == LAP_PARTS])
  best  <- rownames(others)[which.max(others[, snow_at(skis, first)])]
  lines <- report(first)
  if (lines$tone != "good") lines <- bind_rows(lines, line(first, best, best, "The fastest skis out there"))
  if (skis$turns_at < max(events$t_end)) {
    lines <- bind_rows(lines, line(skis$turns_at, "", "Weather", SNOW_NEWS[[skis$snow[2]]]),
                       if (skis$turns_at > first - 240) report(max(skis$turns_at, first) + 240))
  }
  lines
}
