# Scouting: the young biathletes of the player's country. Every region of the map has its
# own, and most weeks its own race. Only a few of them start each time, so there is more to
# see on a second visit. A scout sent there brings home the results; nobody ever sees a prospect's ratings. After a season prospects can be signed (R/team_day.R).
# Those who aren't race on until they are too old.
#   state$scouting  prospects  like athletes, plus region and talent
#                   week, events (region = wind), trips and tryouts left
#                   races      results seen: list(season, week, region, wind, results)
#                   tests      tryouts by prospect, starred: names worth remembering

REGIONS <- read.csv("data/regions.csv", encoding = "UTF-8")

PROSPECT_AGES   <- 17:20
PROSPECT_SPREAD <- 6.5
NATIONAL_FINAL  <- "National Final"
TRYOUT_KM       <- 3
SCOUT_TRIPS     <- c(1L, 1L, 2L, 2L, 3L)  # a week, by level of the scouting department
SCOUT_TRYOUTS   <- c(3L, 4L, 5L, 7L, 9L)  # a season
RACE_KM         <- c(M = 7.5, W = 6)

region_map    <- function(nation) REGIONS[REGIONS$nation == nation, ]
scout_trips   <- function(level) SCOUT_TRIPS[level + 1]
scout_tryouts <- function(level) SCOUT_TRYOUTS[level + 1]

# ---- Prospects ---------------------------------------------------------------

# How good a nation's 19 year olds are on average, going by its real team of 2026
JUNIOR_LEVEL <- combined_df |> summarise(level = 0.62 * mean(overall_rating) + 10, .by = c(nation, gender))
junior_level <- function(nation, g) {
  c(JUNIOR_LEVEL$level[JUNIOR_LEVEL$nation == nation & JUNIOR_LEVEL$gender == g], 36)[1]
}

# Prospects of one nation and gender, one per element of `age`, without names yet. Built
# from real athletes of about the right level, so their shooting rhythm is believable.
make_prospects <- function(nation, g, age, boost = 0) {
  target <- junior_level(nation, g) + 3 * (age - 19) + boost + rnorm(length(age), 0, PROSPECT_SPREAD)
  target <- pmax(18, pmin(80, target))
  peers  <- combined_df[combined_df$gender == g, ]
  rows   <- map_int(target, \(x) sample(order(abs(peers$overall_rating - x))[1:8], 1))
  born   <- peers[rows, ]
  points <- tibble(ski = rnorm(length(age), 0, 3), prone = rnorm(length(age), 0, 4), stand = rnorm(length(age), 0, 4))
  off    <- target - born$overall_rating - as.matrix(points) %*% OVR_WEIGHTS[names(points)]
  points <- points + as.vector(off) / sum(OVR_WEIGHTS)
  shift_ratings(born, points) |>
    mutate(fullName = NA_character_, nation = !!nation, level = "Junior", age = !!age, talent = exp(rnorm(n(), 0.12, 0.4)))
}

# Give them names: never one in `taken`, and if possible easy to tell apart from `team`
name_prospects <- function(prospects, taken, team) {
  for (i in seq_len(nrow(prospects))) {
    prospects$fullName[i] <- junior_name(prospects$nation[i], prospects$gender[i], taken, team)
    taken <- c(taken, prospects$fullName[i])
    team  <- c(team, prospects$fullName[i])
  }
  prospects
}

# How big the sport is in a country (0-1), going by its real athletes of 2026. The bigger,
# the more young people race there, and the more races there are.
NATION_SIZE <- combined_df |>
  summarise(total = sum(overall_rating), .by = nation) |>
  mutate(size = percent_rank(total)) |>
  select(nation, size) |>
  deframe()
REGION_STARTERS <- c(3, 10)  # men, and as many women, in a local race: smallest and biggest nation
region_starters <- function(nation) as.integer(round(REGION_STARTERS[1] + diff(REGION_STARTERS) * coalesce(NATION_SIZE[nation], 0)^1.3))
region_races    <- function(nation, regions) as.integer(clamp(round(regions * (0.2 + 0.5 * coalesce(NATION_SIZE[nation], 0))), 1, regions))

# Prospects per region and gender, clearly more than start in a race
region_crowd <- function(nation, g, weight) {
  if (real_size(nation, g) == 0) return(rep(0L, length(weight)))
  as.integer(ceiling(1.7 * region_starters(nation)) + pmax(0, round(weight) - 1))
}

# Fill every region up to its usual number: `ages` = NULL for a new country of all ages,
# otherwise the ages of the newcomers
fill_regions <- function(state, ages = NULL) {
  nation <- norm_code(state$roster$nation)
  now    <- state$scouting$prospects
  boost  <- JUNIOR_POINTS * support(state, nation, "juniors")[[1]]
  map    <- region_map(nation)
  new    <- list()
  for (g in c("M", "W")) {
    missing <- region_crowd(nation, g, map$weight) - map_int(map$region, \(r) sum(now$region == r & now$gender == g))
    where   <- rep(seq_along(missing), pmax(0, missing))
    if (length(where) == 0) next
    age <- sample(ages %||% PROSPECT_AGES, length(where), replace = TRUE)
    new[[g]] <- make_prospects(nation, g, age, boost + 2 * (map$weight[where] - 2)) |> mutate(region = map$region[where])
  }
  if (length(new) == 0) return(state)
  pool <- athlete_pool(state)
  new  <- name_prospects(bind_rows(new), unique(c(pool$fullName, combined_df$fullName, now$fullName)),
                         c(pool$fullName[pool$nation == nation], now$fullName))
  state$scouting$prospects <- bind_rows(now, new)
  state
}

# Rating points prospects gain, a little more for the talented
grow_prospects <- function(prospects, points) {
  gain <- points * prospects$talent
  shift_ratings(prospects, tibble(
    ski   = gain + rnorm(nrow(prospects), 0, points / 2),
    prone = gain + rnorm(nrow(prospects), 0, points / 2),
    stand = gain + rnorm(nrow(prospects), 0, points / 2)
  ))
}

# ---- Every week --------------------------------------------------------------

# The scouts are ready, with new races around the country every week. Does nothing if the
# week was set up already.
ensure_scouting <- function(state) {
  nation <- norm_code(state$roster$nation)
  if (nrow(region_map(nation)) == 0) return(state)
  if (is.null(state$scouting$prospects)) state <- fill_regions(state)
  if (!is.null(state$offseason)) return(state)
  state <- fill_regions(state)  # regions of older saves are smaller

  s      <- state$scouting
  level  <- team_levels(state)[["juniors"]]
  season <- current_season(state)
  week   <- state$time$week %||% 0L
  if (identical(c(s$season, s$week), c(season, week))) return(state)
  if (!identical(s$season, season)) {
    s$tryouts <- scout_tryouts(level)
    s$races   <- keep(s$races, \(r) r$season >= season - 1)
  }
  if (week > 0) s$prospects <- grow_prospects(s$prospects, 0.18)
  s$season <- season
  s$week   <- week
  s$trips  <- scout_trips(level)
  regions  <- region_map(nation)$region
  racing   <- sample(regions, region_races(nation, length(regions)))
  s$events <- setNames(sample(c("Calm", "Breezy", "Windy"), length(racing), replace = TRUE, prob = c(0.45, 0.35, 0.2)), racing)
  state$scouting <- s
  update_skier(state)
}

# Something to do on the Scouting tab: trips are for this week, tryouts for the season,
# so those only call for attention when it is nearly over.
scouting_waits <- function(state) {
  s <- state$scouting
  if (is.null(s$trips) || !is.null(state$offseason)) return(FALSE)
  if (skier_waits(state)) return(TRUE)
  open <- any(map_lgl(names(s$events), \(r) is.null(race_seen(s, r))))
  (s$trips > 0 && open) || (s$tryouts > 0 && state$time$week >= season_weeks(state) - 2)
}

# ---- Local races -------------------------------------------------------------

# A sprint among `prospects`, men and women in one table. No two courses are alike, so
# times only compare within a race.
local_race <- function(prospects, wind) {
  harder <- c(Calm = 0, Breezy = 0.04, Windy = 0.1)[[wind]]
  course <- exp(rnorm(1, 0, 0.03))
  n      <- nrow(prospects)
  shots  <- function(position) rowSums(as.matrix(prospects[paste0(position, "_shot", 1:5, "_avgSpeed")]))
  prospects |>
    mutate(
      ski       = 3600 * RACE_KM[gender] / skiSpeedKPH * course * (1 + rnorm(n, 0, 0.011)),
      misses_p  = rbinom(n, 5, pmin(0.95, 1 - prone + harder / 2)),
      misses_s  = rbinom(n, 5, pmin(0.95, 1 - stand + harder)),
      range     = shots("prone") + shots("stand") + rnorm(n, 0, 4),
      time      = ski + range + 24 * (misses_p + misses_s)
    ) |>
    select(gender, fullName, age, region, time, ski, misses_p, misses_s, range) |>
    arrange(gender, time) |>
    mutate(rank = row_number(), starters = n(), behind = time - min(time), ski_behind = ski - min(ski), .by = gender)
}

# Who starts in a region this week, by chance. Those who raced when a scout was there last
# are more likely to sit this one out.
race_starters <- function(s, region) {
  here <- s$prospects[s$prospects$region == region, ]
  if (nrow(here) == 0) return(here)
  last <- detect(rev(s$races), \(r) r$region == region)$results$fullName
  slice_sample(here, n = region_starters(here$nation[1]), by = gender, weight_by = if_else(fullName %in% last, 0.3, 1))
}

watch_race <- function(state, region) {
  s <- state$scouting
  if (!region %in% names(s$events) || s$trips < 1 || !is.null(race_seen(s, region))) return(state)
  s$trips <- s$trips - 1L
  race    <- local_race(race_starters(s, region), s$events[[region]])
  s$races <- c(s$races, list(list(season = s$season, week = s$week, region = region, wind = s$events[[region]], results = race)))
  state$scouting <- s
  state
}

# This week's race of a region, if a scout was there
race_seen <- function(s, region) detect(s$races, \(r) r$region == region && r$season == s$season && r$week == s$week)

# After the season the best of every region meet, and everyone can see that
national_final <- function(state) {
  s <- state$scouting
  if (NROW(s$prospects) == 0) return(state)
  best <- slice_max(s$prospects, overall_rating + rnorm(n(), 0, 4), n = 2, by = c(gender, region), with_ties = FALSE)
  s$races <- c(s$races, list(list(season = s$season, week = NA_integer_, region = NATIONAL_FINAL, wind = "Calm", results = local_race(best, "Calm"))))
  state$scouting <- s
  state
}

# Everything seen of the prospects still around: one row per athlete and race, latest first
seen_results <- function(s) {
  map(rev(s$races), \(r) mutate(r$results, race = r$region, season = r$season, week = r$week, wind = r$wind)) |>
    bind_rows() |>
    filter(fullName %in% s$prospects$fullName)
}

# ---- Tryouts -----------------------------------------------------------------

# A day with the team: 3 km on skis and ten shots each lying and standing, with up to four
# of the player's athletes on the same course to compare with
hold_tryout <- function(state, name) {
  s <- state$scouting
  a <- if (identical(name, s$skier$athlete$fullName)) s$skier$athlete else s$prospects[s$prospects$fullName == name, ]
  if (nrow(a) != 1 || s$tryouts < 1) return(state)
  if (identical(name, s$skier$athlete$fullName)) s$skier$tried <- TRUE
  mates <- current_athletes(own_athletes(state), state) |>
    filter(gender == a$gender, !out) |>
    arrange(!is_junior(age), overall_rating) |>
    head(4)
  # Not the ratings of today but the speed behind them
  mates$skiSpeedKPH <- mates$skiSpeedKPH * (1 + map_dbl(mates$fullName, \(n) get_dev(state, n)$base[["ski"]]) * SPEED_PER_POINT)
  day    <- exp(rnorm(1, 0, 0.02))
  all    <- bind_rows(mates, a)
  result <- tibble(
    fullName = all$fullName, mine = all$fullName != name,
    ski   = 3600 * TRYOUT_KM / all$skiSpeedKPH * day * (1 + rnorm(nrow(all), 0, 0.007)),
    prone = rbinom(nrow(all), 10, all$prone), stand = rbinom(nrow(all), 10, all$stand)
  )
  s$tryouts <- s$tryouts - 1L
  s$tests[[name]] <- c(s$tests[[name]], list(list(season = current_season(state), result = arrange(result, ski))))
  state$scouting <- s
  state
}
