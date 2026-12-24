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

retirement_chance <- function(age, overall) {
  p <- approx(c(24, 28, 31, 34, 37, 40, 43), c(0.01, 0.04, 0.09, 0.22, 0.42, 0.70, 0.95), coalesce(age, 27), rule = 2)$y
  pmin(1, p * case_when(overall >= 85 & coalesce(age, 27) < 33 ~ 0.2, overall >= 88 ~ 0.6, overall < 60 & coalesce(age, 27) >= 26 ~ 2, TRUE ~ 1))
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

# One junior. Built from a real athlete of about the right level, so their
# shooting rhythm and consistency are believable. `boost`: better intake;
# `spread`: how much their level varies.
# `countrymen`: names of the athletes of their nation.
make_junior <- function(nation, gender, athletes, taken, countrymen, boost = 0, spread = 8) {
  team     <- athletes$overall_rating[athletes$nation == nation & athletes$gender == gender]
  level    <- if (length(team)) mean(team) else 45
  age      <- sample(18:20, 1)
  target   <- clamp(rnorm(1, level - 13 + boost + 2.5 * (age - 19), spread), 30, 78)
  peers    <- combined_df[combined_df$gender == gender, ]
  template <- slice_sample(slice_min(peers, abs(overall_rating - target), n = 8, with_ties = FALSE), n = 1)

  shift_ratings(template, tibble(ski = rnorm(1, 0, 3), prone = rnorm(1, 0, 4), stand = rnorm(1, 0, 4))) |>
    mutate(fullName = junior_name(!!nation, !!gender, taken, countrymen), nation = !!nation, level = "IBU",
           age = !!age, talent = exp(rnorm(1, 0.15 + boost / 40, 0.4)))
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
# average back where the sport started, so 90 always means the same thing.
steady_level <- function(athletes) {
  levels <- function(df) {
    df |> summarise(top = mean(head(sort(overall_rating, decreasing = TRUE), 60)), all = mean(overall_rating), .by = gender)
  }
  now  <- levels(athletes)
  goal <- levels(combined_df)
  row  <- match(athletes$gender, now$gender)
  ref  <- match(athletes$gender, goal$gender)
  stretch <- (goal$top[ref] - goal$all[ref]) / (now$top[row] - now$all[row])
  change  <- (goal$all[ref] + (athletes$overall_rating - now$all[row]) * stretch - athletes$overall_rating) / sum(OVR_WEIGHTS)
  shift_ratings(athletes, tibble(ski = change, prone = change, stand = change))
}

# Everything that happens between two seasons. `goal_pay`: what the player's goals earned.
# The news for the off-season screen is stored in state$offseason.
start_new_season <- function(state, goal_pay = 0) {
  nation   <- norm_code(state$roster$nation)
  athletes <- athlete_pool(state)
  if (!"talent" %in% names(athletes)) athletes$talent <- exp(rnorm(nrow(athletes), 0, 0.25))
  devs     <- lapply(athletes$fullName, get_dev, state = state)

  # The season's changes become permanent, plus a summer of training and ageing
  summer <- approx(c(18, 22, 26, 30, 34, 38), c(1.5, 1, 0.2, -0.6, -1.4, -2.4), coalesce(athletes$age, 27), rule = 2)$y
  points <- map(set_names(SKILLS), \(s) map_dbl(devs, \(d) d$base[[s]]) + summer + rnorm(nrow(athletes), 0, 0.9))
  athletes <- shift_ratings(athletes, as_tibble(points)) |> mutate(age = age + 1)

  # Retirements. Other nations replace each with a junior; the player's own juniors
  # come to a trial camp first (R/camp.R).
  chance   <- retirement_chance(athletes$age, athletes$overall_rating)
  mine     <- athletes$nation == nation
  moods    <- map_dbl(devs, \(d) d$mood %||% MOOD_START)
  chance[mine] <- chance[mine] * map_dbl(moods[mine], mood_retirement)
  chance[athletes$fullName %in% state$team_life$farewell] <- 1
  staying  <- athletes$fullName %in% state$team_life$staying
  chance[staying] <- chance[staying] * 0.3
  leaving  <- runif(nrow(athletes)) < chance
  retired  <- athletes[leaving, ]
  athletes <- athletes[!leaving, ]
  taken    <- c(athlete_pool(state)$fullName, combined_df$fullName)
  spots    <- if (nzchar(nation)) camp_spots(nation, athletes, retired) else c(M = 0, W = 0)
  intake   <- bind_rows(
    retired |> filter(nation != !!nation) |> select(nation, gender),
    tibble(nation = !!nation, gender = rep(names(spots), camp_size(spots)))
  )
  boost    <- JUNIOR_POINTS * support(state, intake$nation, "juniors") + CAMP_OFFSET * (intake$nation == nation)
  juniors  <- vector("list", nrow(intake))
  for (i in seq_along(juniors)) {
    others       <- c(athletes$fullName[athletes$nation == intake$nation[i]],
                      map_chr(juniors[which(intake$nation[seq_len(i - 1)] == intake$nation[i])], "fullName"))
    juniors[[i]] <- make_junior(intake$nation[i], intake$gender[i], athletes, taken, others, boost[[i]],
                                if (intake$nation[i] == nation) CAMP_SPREAD else 8)
    taken <- c(taken, juniors[[i]]$fullName)
  }
  athletes <- steady_level(bind_rows(athletes, bind_rows(juniors)))
  at_camp  <- athletes$fullName %in% map_chr(juniors[intake$nation == nation], "fullName")
  trialists <- athletes[at_camp, ]
  athletes  <- athletes[!at_camp, ]

  # Everyone is rested; a little of last season's form carries over
  state$athlete_development <- setNames(devs, athlete_pool(state)$fullName)[intersect(athletes$fullName, athlete_pool(state)$fullName)] |>
    map(\(d) c(list(base = d$base * 0, form = d$form * 0.3, energy = 100, setback = NULL),
               if (!is.null(d$mood)) list(mood = (d$mood + MOOD_START) / 2)))

  old_nations <- nation_pool(state)
  # Whoever is signed counts for next season's World Cup places
  newcomers   <- trialists |> filter(row_number() <= spots[gender], .by = gender)
  nations     <- update_nations(old_nations, bind_rows(athletes, newcomers), state$standings)
  state$world <- list(athletes = athletes, nations = nations)
  moved       <- (nations$wc_spots > 0) != (old_nations$wc_spots > 0)

  # A nation new to the World Cup sends its best athlete unless the player changes it
  for (g in names(state$roster$assignments)) {
    if (nation_spots(nation, g, old_nations) == 0 && nation_spots(nation, g, nations) > 0) {
      team <- filter(athletes, nation == !!nation, gender == g) |> arrange(desc(overall_rating))
      state$roster$assignments[[g]] <- split_squads(team$fullName, character(), team$fullName, nation_spots(nation, g, nations))
    }
  }
  state$offseason <- list(
    moves   = transmute(nations[moved, ], nation = nat, gender, up = wc_spots > 0) |>
      arrange(desc(nation == !!nation), desc(up), nation),
    retired = filter(retired, nation == !!nation) |> arrange(desc(overall_rating)) |> select(fullName, nation, age, overall_rating, gender),
    stars   = filter(retired, nation != !!nation, overall_rating >= 85) |> arrange(desc(overall_rating)) |>
      select(fullName, nation, age, overall_rating),
    camp    = if (sum(spots) > 0) make_camp(trialists, spots, camp_tests(team_levels(state)[["juniors"]]))
  )

  state <- season_budgets(state, goal_pay, old_nations, nations)
  state$previous_standings <- state$standings
  state$standings <- NULL
  for (g in names(state$roster$assignments)) state$roster$assignments[[g]]$rest <- character()
  state$history   <- list(races = tibble(), results = list())
  state$calendar  <- list(seed = (state$calendar$seed %||% 1) + 1)
  state$goals     <- NULL
  state$ambitions <- NULL
  state$team_life <- NULL
  state$ui        <- NULL
  state$time$week <- 0L
  state$progress$season <- as.integer((state$progress$season %||% SEASON_YEAR) + 1)
  ensure_calendar_in_state(state)
}
