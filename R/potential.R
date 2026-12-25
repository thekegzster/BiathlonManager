# How good an athlete can become, and what the player knows about it.
#   potential   about the best overall rating of their career. The young grow towards it at
#               the usual pace, so it takes them years; not everybody gets there
#   late        years they are behind because they came to the sport late. They keep growing
#               for as much longer
#   guess       how wrong scouts are about this athlete, from about -2 to 2
# All three are columns of the athletes. The player only ever sees potential_range().
#   state$looks   by athlete: how closely the scouts have looked. The team is always watched
#   state$unseen  athletes who joined as juniors, with the races they have started for a
#                 team since. Their ratings only show after REVEAL_RACES of them

# Rating points usually still to come at an age
GROWTH_LEFT <- list(age = c(17, 19, 21, 23, 25, 27, 29, 31, 34), points = c(27, 21, 15, 10, 6.5, 3.5, 1.5, 0.5, 0))
growth_left <- function(age) approx(GROWTH_LEFT$age, GROWTH_LEFT$points, age, rule = 2)$y
grow_age    <- function(age, late = 0) coalesce(age, 27) - coalesce(late, 0)

LATE_BLOOM      <- 0.08  # chance a year that someone over 30 still makes a step on skis
REVEAL_RACES    <- 3L
UNSEEN_WIDTH    <- c(12, 6)                # width of what shows after one race, and two
RANGE_WIDTH     <- c(16, 14.5, 13, 11.5, 10) # half the width of a first guess, by scouting level
TEAM_LOOKS      <- 4                       # what the coaches know about their own athletes
TRYOUT_LOOKS    <- 3

# ---- Growing -----------------------------------------------------------------

# How fast someone grows compared with others of their age: 1 when they have as much left as
# usual, hardly at all once they are there
growth_share <- function(overall, potential, age) {
  if (is.null(potential)) return(rep(1, length(overall)))
  pmin(1.5, pmax(0.05, coalesce(potential - overall, 0) / pmax(1.5, growth_left(age))))
}

# Potential for athletes who have none yet (real ones, and those of older saves)
add_potential <- function(athletes) {
  for (column in c("potential", "late", "guess")) if (!column %in% names(athletes)) athletes[[column]] <- NA_real_
  new <- is.na(athletes$potential)
  n   <- sum(new)
  if (n == 0) return(athletes)
  a    <- athletes[new, ]
  late <- if_else(coalesce(a$age, 27) >= 20 & runif(n) < 0.07, runif(n, 1, 3.5), 0)
  # Less is left near the top
  left <- growth_left(grow_age(a$age, late)) * exp(rnorm(n, -0.1, 0.45)) * pmin(1, pmax(0.25, (99 - a$overall_rating) / 32)) + rexp(n, 1)
  athletes$late[new]      <- late
  athletes$guess[new]     <- rnorm(n)
  athletes$potential[new] <- pmin(99, a$overall_rating + left)
  athletes
}

# Everyone in a career has a potential, and the scouts have looked at whom they saw
ensure_potential <- function(state) {
  complete <- function(df) is.null(df) || (nrow(df) > 0 && "potential" %in% names(df) && !anyNA(df$potential))
  if (!complete(state$world$athletes)) state$world$athletes <- add_potential(select(state$world$athletes, -any_of("talent")))
  if (NROW(state$scouting$prospects) > 0) state <- ensure_rare_prospects(state)
  s <- state$scouting
  if (NROW(s$prospects) > 0 && !complete(s$prospects)) state$scouting$prospects <- add_potential(select(s$prospects, -any_of("talent")))
  if (!is.null(s$skier) && !complete(s$skier$athlete)) state$scouting$skier$athlete <- add_potential(select(s$skier$athlete, -any_of("talent")))
  if (is.null(state$looks)) {
    seen <- table(unlist(map(keep(s$races, \(r) r$region != NATIONAL_FINAL), \(r) r$results$fullName)))
    state$looks <- setNames(as.numeric(seen), names(seen))
    for (name in names(s$tests)) state <- look_at(state, name, TRYOUT_LOOKS * length(s$tests[[name]]))
  }
  state
}

# After a season: better results than expected, and the athlete's own goals, lift what is
# possible a little. `devs`: one per athlete (R/training.R), which know how the races went.
raise_potential <- function(state, athletes, devs) {
  races <- map_dbl(devs, \(d) d$luck[1] %||% 0)
  luck  <- map_dbl(devs, \(d) d$luck[2] %||% 0) / pmax(1, races)
  lift  <- if_else(races >= 4, pmin(1.5, pmax(0, (luck - 0.04) * 10)), 0)
  goals <- map_dbl(athletes$fullName, function(name) {
    met <- keep(state$objectives[[name]], \(g) isTRUE(g$given))
    sum(c(steady = 0.2, good = 0.5, challenge = 1)[map_chr(met, "level")])
  })
  young <- if_else(coalesce(athletes$age, 27) < 30, 1, 0.4)
  pmin(99, athletes$potential + (lift + goals) * young)
}

# ---- What the scouts think ---------------------------------------------------

look_at <- function(state, names, looks = 1) {
  if (length(names) == 0) return(state)
  state$looks[names] <- coalesce(state$looks[names], 0) + looks
  state
}

# Their best guess, c(low, high), or NULL for someone they don't know. It gets closer the
# more they see of an athlete, but it can still be wrong. `a`: one athlete.
potential_range <- function(state, a) {
  mine  <- a$nation == norm_code(state$roster$nation) && !"region" %in% names(a)
  looks <- coalesce(unname(state$looks[a$fullName]), 0) + if (mine) TEAM_LOOKS else 0
  if (length(looks) == 0 || looks <= 0 || is.null(a[["potential"]]) || is.na(a$potential)) return(NULL)
  trait <- state$staff$juniors$trait %||% ""
  half  <- RANGE_WIDTH[team_levels(state)[["juniors"]] + 1] / sqrt(1 + 0.35 * looks) * if (trait == "eye") 0.8 else 1
  half  <- max(2, half)
  wrong <- half * 0.75 * a$guess + switch(trait, hopeful = 2.5, doubtful = -2.5, 0)
  range <- a$potential + wrong + c(-half, half)
  # Nobody expects less than an athlete already shows
  if (mine && !is_unseen(state, a$fullName)) range <- pmax(range, a$overall_rating + c(0, 1))
  high <- min(99, round(range[2]))
  c(min(high - 1, max(1, round(range[1]))), high)
}

# ---- Ratings of the new ones -------------------------------------------------

mark_unseen <- function(state, names) {
  if (length(names)) state$unseen[names] <- 0
  state
}
is_unseen <- function(state, names) names %in% names(state$unseen)

# After a race
count_starts <- function(state, starters) {
  raced <- intersect(starters, names(state$unseen))
  if (length(raced) == 0) return(state)
  state$unseen[raced] <- state$unseen[raced] + 1
  state$unseen <- state$unseen[state$unseen < REVEAL_RACES]
  state
}

# What shows after a race or two, c(low, high); the same every time for an athlete
unseen_range <- function(name, value, races) {
  width <- UNSEEN_WIDTH[races]
  low   <- round(value - width * (0.15 + 0.7 * (sum(utf8ToInt(name)) %% 11) / 10))
  c(max(1, low), min(99, low + width))
}

# Ratings as far as the player knows them, to sort by: the unknown come last
known_rating <- function(state, names, values) {
  races <- unname(state$unseen[names]) %||% rep(NA_real_, length(names))
  for (i in which(!is.na(races))) values[i] <- if (races[i] == 0) 0 else mean(unseen_range(names[i], values[i], races[i]))
  values
}
