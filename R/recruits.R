# Two rare ways to a new athlete besides the prospects:
#   Cross-country skiers who wonder about biathlon turn up on the Scouting tab for a few
#   weeks, not every season. They ski well, shoot badly, and may say no when asked.
#     state$scouting$skier  list(season, week, until, athlete, quote, tried, answer)
#   Some athletes have a second nationality. If their team drops them, or they never get to
#   race the World Cup, they may ask for a place on team day of that other country.
#     state$roots           second nationality by athlete
#     state$offseason$team$guest  list(athlete, dropped, quote, answer)

# ---- Cross-country skiers ----------------------------------------------------

SKIER_CHANCE <- 0.055       # a week: about every second season
SKIER_WEEKS  <- 3L          # how long they think about it
SKIER_JOINS  <- c(0.45, 0.6)  # chance of a yes: without a tryout, and after one
SKIER_QUOTES <- c("I've skied all my life. What is it like with a rifle?", "Five years of ski races. I need something new.",
                  "I watched your last race. I could do that. Well, the skiing.", "My ski team has no place for me next winter. Do you?")
SKIER_YES    <- c("Fine. Teach me to shoot.", "I'm in. Which end do I hold?")
SKIER_NO     <- c("I'll stay with skiing. It was nice to be asked.", "I thought about it. The rifle isn't for me.")

# A strong skier for this nation who has hardly ever shot
make_skier <- function(state) {
  nation <- norm_code(state$roster$nation)
  g      <- pick_one(c("M", "W"))
  if (real_size(nation, g) == 0) g <- setdiff(c("M", "W"), g)
  ski    <- clamp(rnorm(1, 76 + 16 * coalesce(NATION_SIZE[[nation]], 0), 4), 68, 97)
  peers  <- combined_df[combined_df$gender == g, ]
  # Built from a slow shooter who skis like that
  close  <- peers[order(abs(peers$ski_rating - ski))[1:12], ]
  born   <- close[which.min(close$shoot_speed_rating), ]
  aim    <- pmin(42, pmax(22, rnorm(2, 33, 4)))
  pool   <- athlete_pool(state)
  born |>
    shift_ratings(tibble(ski = ski - born$ski_rating, prone = aim[1] - born$prone_rating, stand = aim[2] - born$stand_rating)) |>
    mutate(
      prone = pmin(prone, 0.68), stand = pmin(stand, 0.6),
      nation = !!nation, age = sample(19:25, 1), late = runif(1, 2.5, 5), guess = rnorm(1),
      fullName = junior_name(nation, g, unique(c(pool$fullName, combined_df$fullName, state$scouting$prospects$fullName)), pool$fullName[pool$nation == nation]),
      potential = pmin(94, overall_rating + growth_left(grow_age(age, late)) * runif(1, 0.2, 0.9) + 1)
    )
}

# Every week: one who waited too long goes back to skiing, and now and then a new one asks
update_skier <- function(state) {
  s <- state$scouting$skier
  if (!is.null(s) && (!is.null(s$answer) || s$until < state$time$week || s$season != current_season(state))) state$scouting["skier"] <- list(NULL)
  if ((state$time$week %||% 0L) < 1 || identical(state$scouting$skier_season, current_season(state)) || runif(1) > SKIER_CHANCE) return(state)
  state$scouting$skier_season <- current_season(state)
  state$scouting$skier <- list(season = current_season(state), week = state$time$week, until = state$time$week + SKIER_WEEKS - 1L,
                               athlete = make_skier(state), quote = pick_one(SKIER_QUOTES), tried = FALSE, answer = NULL)
  add_news(state, state$scouting$skier$athlete$fullName, state$scouting$skier$quote)
}
skier_waits <- function(state) !is.null(state$scouting$skier) && is.null(state$scouting$skier$answer)

# They answer once. With a yes they train with the team from today.
ask_skier <- function(state) {
  if (!skier_waits(state)) return(state)
  s     <- state$scouting$skier
  joins <- runif(1) < SKIER_JOINS[1 + s$tried]
  state$scouting$skier$answer <- if (joins) "yes" else "no"
  state$scouting$skier$reply  <- pick_one(if (joins) SKIER_YES else SKIER_NO)
  if (joins) join_team(state, s$athlete) else state
}

# Someone new, in the middle of the season or after it
join_team <- function(state, athlete) {
  if (is.null(state$world)) state$world <- list(athletes = athlete_pool(state), nations = nation_pool(state))
  state$world$athletes <- athlete_pool(state) |> filter(fullName != athlete$fullName) |> bind_rows(athlete)
  state$athlete_development[[athlete$fullName]] <- NULL
  settle_squads(change_mood(mark_unseen(state, athlete$fullName), athlete$fullName, 14))
}

# ---- A second nationality ----------------------------------------------------

ROOTS_SHARE  <- 0.03  # of all athletes
ROOTS_HERE   <- 5L    # athletes abroad who could race for the player's nation
GUEST_WAITS  <- 0.05  # chance that one who never races the World Cup asks, a year
GUEST_QUOTES <- list(
  dropped = c("They sent me an email. After all those years. Is there room for me with you?", "They don't need me any more. I'd like to show them they're wrong."),
  unhappy = c("I'm fast enough, and I still watch the World Cup on television. Let me race for you.", "I've waited long enough over there. My other passport is yours.")
)

# Countries people move between
RELATED <- list(
  c("NOR", "SWE", "DEN", "FIN", "GRL"), c("EST", "FIN", "LAT", "LTU"), c("GER", "AUT", "SUI", "ITA"), c("FRA", "BEL", "SUI", "ITA", "CAN", "MAR"),
  c("CZE", "SVK", "POL"), c("SLO", "CRO", "SRB", "BIH", "MKD", "AUT"), c("UKR", "POL", "MDA", "ROU", "LTU"), c("KAZ", "UZB", "MGL", "UKR", "GER"),
  c("USA", "CAN", "GBR", "AUS", "NOR"), c("USA", "MEX", "GER"), c("ARG", "CHI", "ESP", "ITA", "BRA", "MEX"), c("NED", "BEL", "GER"),
  c("KOR", "JPN", "CHN", "USA", "THA", "MGL"), c("ROU", "MDA", "BUL", "GRE", "MKD", "GER"), c("GBR", "FRA", "GRE", "THA", "SWE")
)
related_to <- function(nation) {
  near <- setdiff(unlist(keep(RELATED, \(r) nation %in% r)), nation)
  if (length(near)) near else setdiff(c("GER", "NOR", "USA"), nation)
}

# Who has a second nationality. Kept for the whole career, with a few for the player's nation.
ensure_roots <- function(state) {
  nation <- norm_code(state$roster$nation)
  pool   <- athlete_pool(state)
  roots  <- state$roots
  if (is.null(roots)) {
    some  <- slice_sample(pool, prop = ROOTS_SHARE)
    roots <- setNames(map_chr(some$nation, \(n) pick_one(related_to(n))), some$fullName)
  }
  roots  <- roots[names(roots) %in% pool$fullName]
  here   <- sum(roots == nation & names(roots) %in% pool$fullName[pool$nation != nation])
  others <- filter(pool, nation %in% related_to(!!nation), !fullName %in% names(roots))
  more   <- slice_sample(others, n = max(0, ROOTS_HERE - here))
  state$roots <- c(roots, setNames(rep(nation, nrow(more)), more$fullName))
  state
}

# After the other nations' team days: who of them asks the player for a place, if anyone.
# `before`, `after`: the athletes of the other nations. Nobody asks who would be the
# weakest of the team.
find_guest <- function(state, before, after) {
  nation  <- norm_code(state$roster$nation)
  nations <- nation_pool(state)
  team    <- own_athletes(state)
  weakest <- \(g) if (any(team$gender == g)) min(team$overall_rating[team$gender == g]) else 0
  waiting <- before |>
    mutate(place = min_rank(desc(overall_rating)), .by = c(nation, gender)) |>
    filter(state$roots[fullName] %in% !!nation, coalesce(age, 27) <= 33, overall_rating >= 45, overall_rating > map_dbl(gender, weakest)) |>
    mutate(dropped = !fullName %in% after$fullName,
           spots   = map2_dbl(nation, gender, \(n, g) nation_spots(n, g, nations)))
  asks <- filter(waiting, dropped | (spots > 0 & place > spots & overall_rating >= 62 & runif(n()) < GUEST_WAITS))
  if (nrow(asks) == 0) return(NULL)
  one <- slice_sample(asks, n = 1)
  list(athlete = select(one, -place, -spots, -dropped), dropped = one$dropped,
       quote = pick_one(GUEST_QUOTES[[if (one$dropped) "dropped" else "unhappy"]]), answer = NULL)
}

answer_guest <- function(state, welcome) {
  guest <- state$offseason$team$guest
  if (is.null(guest) || !is.null(guest$answer)) return(state)
  state$offseason$team$guest$answer <- if (welcome) "yes" else "no"
  state
}
# The guest as an athlete of the player's nation, if there is one who was welcomed
welcomed <- function(state) {
  guest <- state$offseason$team$guest
  if (identical(guest$answer, "yes")) mutate(guest$athlete, nation = norm_code(state$roster$nation))
}
