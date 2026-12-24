# The junior trial camp. Every summer young athletes of the player's nation come to a
# trial and the player signs some of them. What they show there is only a sample of
# what they can do. It lives in state$offseason$camp until the juniors are signed:
#   spots    places to fill, by gender
#   juniors  the candidates, one row each like in athlete_pool()
#   places   their places at the junior championships of the last three winters
#   runs     ski test times in seconds, shots: list(prone, stand) of x, y and hits
#   tests    extra tests in total, left: not used yet
#   picked   names chosen so far, new: the test to animate, "all" on arrival

CAMP_MIN      <- 4   # candidates of a gender with a free place
CAMP_SPREAD   <- 5.5 # rating points between them, so few choices are obvious
CAMP_OFFSET   <- -2  # rating points: a good choice pays, a careless one costs
CAMP_KM       <- 3
CAMP_SPEED    <- c(M = 24, W = 21.5)  # km/h of a skier rated 60
SKI_DAY_POINTS <- 5  # rating points a ski test is off, up or down

camp_tests <- function(level) 2 + level

# Places to fill: one per retirement, and at least one every summer. A team that has
# grown by two athletes gets no more of them than it needs.
camp_spots <- function(nation, athletes, retired) {
  count <- function(df) map_int(c(M = "M", W = "W"), \(g) sum(df$nation == nation & df$gender == g))
  start <- count(combined_df)
  now   <- count(athletes)
  gone  <- count(retired)
  spots <- pmax(pmin(gone, start + 2 - now), 0)  # named vector first keeps the names
  if (sum(spots) == 0) {
    grown <- if_else(start + now + gone > 0, now - start, Inf)
    spots[[which.min(grown)]] <- 1
  }
  spots
}

camp_size <- function(spots) if_else(spots > 0, pmax(CAMP_MIN, spots + 2), 0)

ski_test <- function(junior) {
  rating <- junior$ski_rating + rnorm(1, 0, SKI_DAY_POINTS)
  3600 * CAMP_KM / (CAMP_SPEED[[junior$gender]] * (1 + (rating - 60) * SPEED_PER_POINT))
}

# Five shots each lying and standing: where they land, in target radii
shoot_test <- function(junior) {
  map(c(prone = junior$prone, stand = junior$stand), function(p_hit) {
    spread <- sqrt(log(runif(5)) / log(clamp(1 - p_hit, 0.01, 0.95)))
    turn   <- runif(5, 0, 2 * pi)
    tibble(x = spread * cos(turn), y = spread * sin(turn), hits = spread < 1)
  })
}

# The faster someone learns, the more places they gained from winter to winter
junior_places <- function(junior, level) {
  back <- junior$overall_rating - (2:0) * (1 + 4 * junior$talent) + rnorm(3, 0, 1.5)
  pmax(1, round(60 * plogis((level - back) / 8)))
}

make_camp <- function(juniors, spots, tests) {
  each  <- map(set_names(juniors$fullName), \(n) juniors[juniors$fullName == n, ])
  level <- mean(juniors$overall_rating)
  list(
    spots = spots, juniors = juniors, tests = tests, left = tests, picked = character(), new = "all",
    places = map(each, junior_places, level = level), runs = map(each, ski_test), shots = map(each, shoot_test)
  )
}

# One more test for a junior, "ski" or "shoot"
extra_test <- function(camp, name, kind) {
  junior <- camp$juniors[camp$juniors$fullName == name, ]
  if (camp$left < 1 || nrow(junior) != 1) return(camp)
  if (kind == "ski") {
    camp$runs[[name]] <- c(camp$runs[[name]], ski_test(junior))
  } else {
    camp$shots[[name]] <- map2(camp$shots[[name]], shoot_test(junior), bind_rows)
  }
  camp$left <- camp$left - 1
  camp$new  <- paste(name, kind, sep = "|")
  camp
}

picks_of <- function(camp, gender) intersect(camp$picked, camp$juniors$fullName[camp$juniors$gender == gender])
camp_full <- function(camp) all(map_int(names(camp$spots), \(g) length(picks_of(camp, g))) == camp$spots)

# Choose a junior or take the choice back. With no place left, the first choice goes.
pick_junior <- function(camp, name) {
  gender   <- camp$juniors$gender[match(name, camp$juniors$fullName)]
  camp$new <- NULL
  if (is.na(gender)) return(camp)
  if (name %in% camp$picked) {
    camp$picked <- setdiff(camp$picked, name)
  } else {
    mine <- picks_of(camp, gender)
    if (length(mine) >= camp$spots[[gender]]) camp$picked <- setdiff(camp$picked, mine[1])
    camp$picked <- c(camp$picked, name)
  }
  camp
}

# The chosen juniors join the team and the camp is over
sign_juniors <- function(state) {
  camp <- state$offseason$camp
  if (is.null(camp) || !camp_full(camp)) return(state)
  signed <- filter(camp$juniors, fullName %in% camp$picked) |> arrange(desc(overall_rating))
  state$world$athletes    <- bind_rows(state$world$athletes, signed)
  state$offseason$juniors <- select(signed, fullName, nation, age, overall_rating, ski_rating, prone_rating, stand_rating)
  state$offseason$camp    <- NULL
  state
}
