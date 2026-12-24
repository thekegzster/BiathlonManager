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

# Nations too small to supply varied junior names share names with neighbours.
NAME_NEIGHBOURS <- list(
  c("NOR", "SWE", "DEN", "GRL"), c("USA", "CAN", "GBR", "AUS"), c("GER", "AUT", "SUI"),
  c("ROU", "MDA"), c("CRO", "SLO", "SRB", "BIH", "MKD"), c("ESP", "ARG", "CHI", "MEX"),
  c("CZE", "SVK"), c("KAZ", "UZB", "BRT"), c("BEL", "NED")
)
EXTRA_NAMES <- list(
  BRA = list(M = "Joao Pedro Lucas Rafael", W = "Ana Julia Larissa Camila", last = "Silva Santos Oliveira Costa Almeida"),
  CHN = list(M = "Wei Jun Hao Lei", W = "Mei Lan Xue Ying", last = "Wang Li Zhang Chen Zhao"),
  GRE = list(M = "Giorgos Nikos Dimitris Petros", W = "Maria Eleni Sofia Katerina", last = "Papadakis Nikolaidis Georgiou Vlachos"),
  JPN = list(M = "Haruto Ren Takumi Kenta", W = "Yui Aoi Sakura Hana", last = "Sato Suzuki Tanaka Ito Kobayashi"),
  KOR = list(M = "Minjun Jihoon Seojun Dohyun", W = "Seoyeon Jiwoo Minseo Hayoon", last = "Kim Lee Park Choi Jung"),
  MAR = list(M = "Youssef Omar Mehdi Hamza", W = "Salma Imane Nadia Sara", last = "Alaoui Bennani Tazi Idrissi"),
  MGL = list(M = "Bataar Temuulen Ganbold Erdene", W = "Oyun Saran Nomin Tuya", last = "Batbayar Ganbaatar Dorj Munkh"),
  THA = list(M = "Somchai Anan Niran Krit", W = "Mali Ploy Siriporn Nara", last = "Srisai Chaiyasit Wongsa Suksan")
)

# A new name for a junior, mixed from the first and last names of their nation.
junior_name <- function(nation, gender, taken) {
  group <- c(nation, unlist(keep(NAME_NEIGHBOURS, \(g) nation %in% g)))
  known <- combined_df[combined_df$nation %in% group & combined_df$gender == gender, ]
  if (sum(known$nation == nation) >= 6) known <- known[known$nation == nation, ]
  if (nrow(known) == 0) known <- combined_df[combined_df$nation %in% group, ]
  extra <- EXTRA_NAMES[[nation]]
  words <- function(x) if (is.null(x)) character() else strsplit(x, " ")[[1]]
  first <- c(word(known$fullName, 1), words(extra[[gender]]))
  last  <- c(word(known$fullName, -1), words(extra$last))

  for (try in 1:200) {
    name <- paste(sample(first, 1), sample(last, 1))
    if (!name %in% taken) return(name)
  }
  paste(name, "Jr")
}

# One junior. Built from a real athlete of about the right level, so their
# shooting rhythm and consistency are believable. `boost`: better intake.
make_junior <- function(nation, gender, athletes, taken, boost = 0) {
  team     <- athletes$overall_rating[athletes$nation == nation & athletes$gender == gender]
  level    <- if (length(team)) mean(team) else 45
  target   <- clamp(rnorm(1, level - 13 + boost, 8), 30, 78)
  peers    <- combined_df[combined_df$gender == gender, ]
  template <- slice_sample(slice_min(peers, abs(overall_rating - target), n = 8, with_ties = FALSE), n = 1)

  shift_ratings(template, tibble(ski = rnorm(1, 0, 3), prone = rnorm(1, 0, 4), stand = rnorm(1, 0, 4))) |>
    mutate(fullName = junior_name(!!nation, !!gender, taken), nation = !!nation, level = "IBU",
           age = sample(18:20, 1), talent = exp(rnorm(1, 0.15 + boost / 40, 0.4)))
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

# Everything that happens between two seasons. `goals`: how many the player reached.
# The news for the off-season screen is stored in state$offseason.
start_new_season <- function(state, goals = 0) {
  nation   <- norm_code(state$roster$nation)
  athletes <- athlete_pool(state)
  if (!"talent" %in% names(athletes)) athletes$talent <- exp(rnorm(nrow(athletes), 0, 0.25))
  devs     <- lapply(athletes$fullName, get_dev, state = state)

  # The season's changes become permanent, plus a summer of training and ageing
  summer <- approx(c(18, 22, 26, 30, 34, 38), c(1.5, 1, 0.2, -0.6, -1.4, -2.4), coalesce(athletes$age, 27), rule = 2)$y
  points <- map(set_names(SKILLS), \(s) map_dbl(devs, \(d) d$base[[s]]) + summer + rnorm(nrow(athletes), 0, 0.9))
  athletes <- shift_ratings(athletes, as_tibble(points)) |> mutate(age = age + 1)

  # Retirements, each replaced by a junior
  leaving  <- runif(nrow(athletes)) < retirement_chance(athletes$age, athletes$overall_rating)
  retired  <- athletes[leaving, ]
  athletes <- athletes[!leaving, ]
  taken    <- c(athlete_pool(state)$fullName, combined_df$fullName)
  boost    <- JUNIOR_POINTS * support(state, retired$nation, "juniors")
  juniors  <- vector("list", nrow(retired))
  for (i in seq_along(juniors)) {
    juniors[[i]] <- make_junior(retired$nation[i], retired$gender[i], athletes, taken, boost[[i]])
    taken <- c(taken, juniors[[i]]$fullName)
  }
  juniors  <- bind_rows(juniors)
  athletes <- bind_rows(athletes, juniors)
  athletes <- steady_level(athletes)

  # Everyone is rested; a little of last season's form carries over
  state$athlete_development <- setNames(devs, athlete_pool(state)$fullName)[intersect(athletes$fullName, athlete_pool(state)$fullName)] |>
    map(\(d) list(base = d$base * 0, form = d$form * 0.3, energy = 100, setback = NULL))

  old_nations <- nation_pool(state)
  nations     <- update_nations(old_nations, athletes, state$standings)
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
    retired = filter(retired, nation == !!nation) |> arrange(desc(overall_rating)) |> select(fullName, nation, age, overall_rating),
    stars   = filter(retired, nation != !!nation, overall_rating >= 85) |> arrange(desc(overall_rating)) |>
      select(fullName, nation, age, overall_rating),
    juniors = filter(athletes, nation == !!nation, fullName %in% juniors$fullName) |> arrange(desc(overall_rating)) |>
      select(fullName, nation, age, overall_rating, ski_rating, prone_rating, stand_rating)
  )

  state <- season_budgets(state, goals, old_nations, nations)
  state$previous_standings <- state$standings
  state$standings <- NULL
  for (g in names(state$roster$assignments)) state$roster$assignments[[g]]$rest <- character()
  state$history   <- list(races = tibble(), results = list())
  state$calendar  <- list(seed = (state$calendar$seed %||% 1) + 1)
  state$goals     <- NULL
  state$ui        <- NULL
  state$time$week <- 0L
  state$progress$season <- as.integer((state$progress$season %||% SEASON_YEAR) + 1)
  ensure_calendar_in_state(state)
}
