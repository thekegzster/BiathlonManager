# The athletes and nations of one career. A career starts from the real data
# (`combined_df`, `nation_scores`); from its second season on it has its own copy
# in state$world, because athletes age, retire and are replaced by juniors.

athlete_pool <- function(state) state$world$athletes %||% combined_df
nation_pool  <- function(state) state$world$nations  %||% nation_scores

own_athletes <- function(state) {
  filter(athlete_pool(state), nation == norm_code(state$roster$nation))
}

# ---- Between seasons ---------------------------------------------------------

# Change athletes' ratings and the speed and hit rates behind them. `points` has
# one row per athlete and columns ski, prone, stand (rating points).
shift_ratings <- function(athletes, points) {
  limit <- function(x) pmax(1, pmin(99, x))
  ski   <- limit(athletes$ski_rating   + points$ski)   - athletes$ski_rating
  prone <- limit(athletes$prone_rating + points$prone) - athletes$prone_rating
  stand <- limit(athletes$stand_rating + points$stand) - athletes$stand_rating
  athletes |> mutate(
    ski_rating            = ski_rating + !!ski,
    prone_rating          = prone_rating + !!prone,
    stand_rating          = stand_rating + !!stand,
    shoot_accuracy_rating = limit(shoot_accuracy_rating + (!!prone + !!stand) / 2),
    overall_rating        = limit(overall_rating + OVR_WEIGHTS[["ski"]] * !!ski +
                                    OVR_WEIGHTS[["prone"]] * !!prone + OVR_WEIGHTS[["stand"]] * !!stand),
    skiSpeedKPH = skiSpeedKPH * (1 + !!ski * SPEED_PER_POINT),
    prone       = pmax(0.2, pmin(0.99, prone + !!prone * HIT_PER_POINT)),
    stand       = pmax(0.2, pmin(0.99, stand + !!stand * HIT_PER_POINT))
  )
}

# Popular first names and surnames of every nation, separated by semicolons. Mostly
# from github.com/sigpwned/popular-names-by-country-dataset (CC0).
JUNIOR_NAMES <- read.csv("data/junior_names.csv", colClasses = "character")

# A new name for a junior from the popular names of their nation. Never the name of
# an athlete in `taken`. If possible, nobody in `team` (their countrymen) has the same
# first name or a surname that starts the same, so they are easy to tell apart.
junior_name <- function(nation, gender, taken, team = character()) {
  names <- strsplit(unlist(JUNIOR_NAMES[JUNIOR_NAMES$nation == nation, c(gender, paste0("last_", gender))]), ";")
  all   <- expand.grid(first = names[[1]], last = names[[2]], stringsAsFactors = FALSE)
  full  <- paste(all$first, all$last)
  start  <- function(x) substr(sub(".* ", "", x), 1, 5)  # of the last word
  shared <- (all$first %in% sub(" .*", "", team)) + 2 * (start(all$last) %in% start(team))
  free   <- which(!full %in% taken)
  if (length(free) == 0) return(paste0(sample(full, 1), "-", sample(names[[2]], 1)))
  best   <- free[shared[free] == min(shared[free])]
  full[best[sample.int(length(best), 1)]]
}

# A nation outside the World Cup earns one place, for men or women, if an athlete
# finishes this high in the IBU Cup overall. About the level where World Cup points
# are within reach. It keeps that single place with a finish in the World Cup
# overall, or by reaching the IBU Cup line again.
PROMOTION_PLACE <- 40L
KEEP_PLACE      <- 100L

# Best overall place of each nation, Inf without points: a vector along `nations`
best_overall <- function(standings, series, nations) {
  map2_dbl(nations$nat, nations$gender, function(nat, g) {
    s <- standings[[paste0(series, "_", tolower(g))]]
    min(s$rank[s$nation == nat & s$points > 0], Inf)
  })
}

# World Cup places follow team strength, but move by at most one a season. Nations
# with one place or none have to earn it in the standings.
update_nations <- function(nations, athletes, standings = NULL) {
  before <- nations$wc_spots
  promoted <- best_overall(standings, "ibu_cup", nations) <= PROMOTION_PLACE
  kept     <- before == 1 & best_overall(standings, "world_cup", nations) <= KEEP_PLACE
  # A single place becomes two once there is a second athlete for it
  good <- map2_int(nations$nat, nations$gender, \(nat, g) {
    sum(athletes$overall_rating[athletes$nation == nat & athletes$gender == g] >= WORLD_CUP_MIN_RATING)
  })
  strength <- athletes |>
    summarise(strength = sum(head(sort(overall_rating, decreasing = TRUE), 4)), .by = c(nation, gender))
  nations |>
    left_join(strength, by = c(nat = "nation", gender = "gender")) |>
    mutate(
      earned = sort(spots, decreasing = TRUE)[rank(-coalesce(strength, 0), ties.method = "first")],
      spots  = pmax(spots - 1, pmin(spots + 1, earned)),
      .by    = gender
    ) |>
    transmute(nat, gender, spots, wc_spots = case_when(
      before >= 2 & good >= 1 ~ spots,
      before >= 2             ~ 1,  # one last season to defend it
      kept & good >= 2        ~ 2,
      promoted | kept         ~ 1,
      TRUE                    ~ 0
    ))
}

# Overall ratings drift a little every season. This puts the best 60 and the
# average back where the sport started, so 90 always means the same thing. The juniors who
# joined since don't count for the average, nor do prospects (without a team).
steady_level <- function(athletes) {
  size   <- table(combined_df$gender)
  levels <- function(df) {
    df |>
      mutate(best = sort(overall_rating, decreasing = TRUE), .by = gender, .keep = "used") |>
      summarise(top = mean(head(best, 60)), all = mean(head(best, size[[gender[1]]])), .by = gender)
  }
  now  <- levels(if ("prospect" %in% names(athletes)) athletes[!athletes$prospect, ] else athletes)
  goal <- levels(combined_df)
  row  <- match(athletes$gender, now$gender)
  ref  <- match(athletes$gender, goal$gender)
  stretch <- (goal$top[ref] - goal$all[ref]) / (now$top[row] - now$all[row])
  change  <- goal$all[ref] + (athletes$overall_rating - now$all[row]) * stretch - athletes$overall_rating
  change  <- change / sum(OVR_WEIGHTS)
  # What somebody can become stays the same
  shift_ratings(athletes, tibble(ski = change, prone = change, stand = change)) |> mutate(potential = pmax(potential, overall_rating))
}

# Rating points from a summer of training, or lost to age
summer_points <- function(athletes, skill) {
  age    <- grow_age(athletes$age, athletes$late)
  share  <- growth_share(athletes$overall_rating, athletes$potential, age)
  points <- approx(c(18, 22, 26, 30, 34, 38), c(1.5, 1, 0.2, -0.6, -1.4, -2.4), age - if (skill == "ski") 0 else SHOOTING_YEARS, rule = 2)$y
  points <- if_else(points > 0, points * share, points)
  if (skill != "ski") return(points)
  # Now and then someone finds another gear after 30
  left  <- athletes$potential - athletes$overall_rating
  bloom <- age >= 30 & age < 36 & left > 2 & runif(length(age)) < LATE_BLOOM
  points + if_else(bloom, pmin(left, runif(length(age), 1.5, 4)), 0)
}

# Everything that happens between two seasons. `goal_pay`, `challenge_pay`: what the
# player's goals and the challenges of the athletes earned.
# The news for the off-season screen is stored in state$offseason.
start_new_season <- function(state, goal_pay = 0, challenge_pay = 0) {
  state    <- ensure_roots(state)
  nation   <- norm_code(state$roster$nation)
  athletes <- athlete_pool(state)
  athletes_before <- athletes[c("fullName", "nation", "gender")]
  devs     <- lapply(athletes$fullName, get_dev, state = state)

  # The season's changes become permanent, plus a summer of training and ageing
  athletes$potential <- raise_potential(state, athletes, devs)
  points <- map(set_names(SKILLS), \(s) map_dbl(devs, \(d) d$base[[s]]) + summer_points(athletes, s) + rnorm(nrow(athletes), 0, 0.9))
  athletes <- shift_ratings(athletes, as_tibble(points)) |> mutate(age = age + 1)

  # Who stops. The player can still talk their own athletes round on team day, except
  # those who said goodbye during the season.
  chance   <- retirement_chance(athletes$age, athletes$overall_rating)
  mine     <- athletes$nation == nation
  moods    <- map_dbl(devs, \(d) d$mood %||% MOOD_START)
  chance[mine] <- chance[mine] * map_dbl(moods[mine], mood_retirement)
  staying  <- athletes$fullName %in% state$team_life$staying
  chance[staying] <- chance[staying] * pmin(1, 0.3 * 2^map_dbl(athletes$fullName[staying], years_talked_round, state = state))
  leaving  <- runif(nrow(athletes)) < chance
  farewell <- athletes$fullName %in% state$team_life$farewell
  for (name in athletes$fullName[staying & !leaving]) state <- talked_round(state, name)
  undecided <- athletes$fullName[mine & leaving & !farewell]
  leaving[mine] <- FALSE
  leaving[farewell] <- TRUE
  retired  <- athletes[leaving, ]
  athletes <- athletes[!leaving, ]

  # Team day of the other nations: every one signs juniors and lets others go for them
  old_nations <- nation_pool(state)
  teams <- distinct(athletes_before, nation, gender) |> filter(nation != !!nation)
  days  <- pmap(teams, function(nation, gender) {
    rival_team_day(athletes[athletes$nation == nation & athletes$gender == gender, ], nation, gender,
                   nation_spots(nation, gender, old_nations), support(state, nation, "juniors")[[1]])
  })
  guest     <- find_guest(state, filter(athletes, nation != !!nation), bind_rows(map(days, "team")))
  prospects <- leave_sport(state$scouting)
  taken    <- unique(c(athletes_before$fullName, combined_df$fullName, prospects$fullName))
  signed   <- name_prospects(bind_rows(map(days, "signed")), taken, character())
  athletes <- bind_rows(athletes[athletes$nation == nation, ], map(days, "team"), signed)

  # The player's prospects had their summer, too
  if (NROW(prospects) > 0) prospects <- grow_prospects(prospects, 1.2) |> mutate(age = age + 1)
  everyone <- steady_level(bind_rows(mutate(athletes, prospect = FALSE), if (NROW(prospects) > 0) mutate(prospects, prospect = TRUE),
                                    if (isTRUE(guest$dropped)) mutate(guest$athlete, prospect = TRUE)))
  if (!is.null(guest)) guest$athlete <- filter(everyone, fullName == guest$athlete$fullName) |> select(-prospect, -any_of("region"))
  athletes <- filter(everyone, !prospect) |> select(-prospect, -any_of("region"))
  state$scouting$prospects <- filter(everyone, prospect, !fullName %in% guest$athlete$fullName) |> select(-prospect)

  # The team is known a little better every year, and the new ones not at all
  state        <- look_at(state, athletes$fullName[athletes$nation == nation], 2)
  state$looks  <- state$looks[names(state$looks) %in% c(athletes$fullName, state$scouting$prospects$fullName, guest$athlete$fullName)]
  state$unseen <- state$unseen[names(state$unseen) %in% athletes$fullName]
  state        <- mark_unseen(state, signed$fullName)

  # Everyone is rested; a little of last season's form carries over
  state$athlete_development <- setNames(devs, athlete_pool(state)$fullName)[intersect(athletes$fullName, athlete_pool(state)$fullName)] |>
    map(\(d) c(list(base = d$base * 0, form = d$form * 0.3, energy = 100, setback = NULL),
               if (!is.null(d$mood)) list(mood = (d$mood + MOOD_START) / 2)))

  nations     <- update_nations(old_nations, filter(athletes, !fullName %in% undecided), state$standings)
  state$world <- list(athletes = athletes, nations = nations, juniors = TRUE)
  moved       <- (nations$wc_spots > 0) != (old_nations$wc_spots > 0)

  state$offseason <- list(
    moves   = transmute(nations[moved, ], nation = nat, gender, up = wc_spots > 0) |>
      arrange(desc(nation == !!nation), desc(up), nation),
    retired = filter(retired, nation == !!nation) |> arrange(desc(overall_rating)) |> select(fullName, nation, age, overall_rating, gender),
    stars   = filter(retired, nation != !!nation, overall_rating >= 85) |> arrange(desc(overall_rating)) |>
      select(fullName, nation, age, overall_rating)
  )

  state <- season_budgets(state, goal_pay, challenge_pay, old_nations, nations) |> staff_summer()
  state$previous_standings <- state$standings
  state$standings <- NULL
  state$history   <- list(races = tibble(), results = list())
  state$calendar  <- list(seed = (state$calendar$seed %||% 1) + 1)
  state$goals     <- NULL
  state$objectives <- NULL
  state$team_life <- NULL
  state$peaks     <- NULL
  state           <- open_team_day(state, undecided)
  state$offseason$team$guest <- guest
  state$ui        <- NULL
  state$time$week <- 0L
  state$progress$season <- as.integer((state$progress$season %||% SEASON_YEAR) + 1)
  new_peaks(ensure_calendar_in_state(state))
}
