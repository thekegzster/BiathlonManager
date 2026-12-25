# After the season: who stops, who stays, who is let go and which prospects join. The
# player settles it for the own team on "team day"; other nations do the same by themselves.
#   state$offseason$team  leaving   athletes who want to stop: fullName, reason, answer
#                         released  athletes to let go, signed: prospects to take
#   state$stayed          by athlete: the season they were last talked round, and how many
#                         years in a row

# ---- Stopping ----------------------------------------------------------------

# Hardly anyone stops before 28
retirement_chance <- function(age, overall) {
  age <- coalesce(age, 27)
  p <- approx(c(26, 28, 30, 32, 34, 36, 38, 41, 44), c(0.002, 0.02, 0.06, 0.13, 0.23, 0.36, 0.52, 0.78, 0.96), age, rule = 2)$y
  pmin(1, p * case_when(overall >= 85 & age < 33 ~ 0.3, overall >= 88 ~ 0.6, overall < 60 & age >= 28 ~ 2, TRUE ~ 1))
}

LEAVING_REASONS <- list(
  body  = c("My back wakes me up before the alarm does.", "It takes me three days to recover now. It used to take one."),
  place = c("I spent the winter watching others race.", "I don't want to be the one who fills up the team."),
  life  = c("A friend offered me a real job. With weekends.", "I'm thirty-something and I still live out of a suitcase."),
  done  = c("I've had everything I wanted from this sport.", "I'd like to go while people still ask why.")
)
LAST_TIME <- c("You talked me round last year. I meant it then, too.", "We had this talk last spring.")

# What the player can offer. `suits`: the reason it answers best.
OFFERS <- list(
  place = list(label = "A World Cup place", suits = "place", yes = "Then I'll train like it's my first season."),
  light = list(label = "A lighter winter",  suits = "body",  yes = "Fewer camps, more sleep. I can do that."),
  pay   = list(label = "A better contract", suits = "life",  yes = "All right. My family will be pleased, too.")
)
OFFER_PAY <- 2

# Years in a row this athlete has been talked round, up to last season
years_talked_round <- function(state, name) {
  last <- state$stayed[[name]]
  if (is.null(last) || last$season < current_season(state) - 1) 0 else last$years
}
talked_round <- function(state, name) {
  state$stayed[[name]] <- list(season = current_season(state), years = years_talked_round(state, name) + 1)
  state
}

# Every year in a row makes it far harder
persuasion <- function(age, reason, offer, mood, years) {
  chance <- approx(c(28, 32, 36, 40), c(0.85, 0.72, 0.52, 0.3), coalesce(age, 30), rule = 2)$y
  fit    <- if (reason == "done") 0.6 else if (OFFERS[[offer]]$suits == reason) 1.2 else 0.55
  clamp(chance * fit * (0.75 + mood / 240) * 0.35^years, 0.01, 0.95)
}

why_leaving <- function(state, athlete) {
  age <- coalesce(athlete$age, 30)
  if (athlete$overall_rating >= 90 && age >= 33 && runif(1) < 0.6) return("done")
  racing <- athlete$fullName %in% squad_of(state, "wc")
  sample(c("body", "place", "life"), 1, prob = c(if (age >= 33) 2 else 1, if (racing) 0.2 else 2, 1.2))
}

make_offer <- function(state, name, offer) {
  team <- state$offseason$team
  i    <- match(name, team$leaving$fullName)
  if (is.na(i) || !is.na(team$leaving$answer[i]) || !offer %in% c(names(OFFERS), "go")) return(state)
  # The player doesn't try to keep them
  if (offer == "go") {
    state$offseason$team$leaving$answer[i] <- "go"
    return(state)
  }
  if (offer == "pay" && !can_pay(state)) return(state)
  a      <- athlete_pool(state)[athlete_pool(state)$fullName == name, ]
  years  <- years_talked_round(state, name)
  stays  <- runif(1) < persuasion(a$age, team$leaving$reason[i], offer, get_mood(state, name), years)
  state$offseason$team$leaving$answer[i] <- if (stays) offer else "no"
  if (!stays) return(state)

  state <- change_mood(talked_round(state, name), name, 6)
  switch(offer,
    place = { state$team_life$promises <- c(state$team_life$promises, list(list(kind = "chance", name = name, until = 3L))) },
    light = {
      row <- athlete_pool(state)$fullName == name
      state$world$athletes <- shift_ratings(athlete_pool(state), tibble(ski = -1.5 * row, prone = 0 * row, stand = 0 * row))
    },
    pay = { state$money$income[["Contracts"]] <- sum(state$money$income["Contracts"], na.rm = TRUE) - OFFER_PAY }
  )
  state
}
can_pay <- function(state) !is.null(state$money) && budget_total(state) - OFFER_PAY >= budget_cost(team_levels(state)["squad"])

# ---- Team day ----------------------------------------------------------------

# The team as it would be for the new season: current athletes plus signed prospects, whose
# rating nobody knows yet
next_team <- function(state) {
  team <- state$offseason$team
  gone <- c(team$released, team$leaving$fullName[!team$leaving$answer %in% names(OFFERS)])
  columns <- c("fullName", "gender", "age", "overall_rating")
  bind_rows(
    filter(own_athletes(state), !fullName %in% gone)[columns] |> mutate(overall_rating = known_rating(state, fullName, overall_rating)),
    filter(state$scouting$prospects, fullName %in% team$signed)[columns] |> mutate(overall_rating = 0),
    welcomed(state)[columns]
  )
}

# The World Cup team stays, with the best of the others in its free places. Everyone else
# is placed anew, by how good they are now.
next_squads <- function(state, g) {
  team   <- next_team(state) |> filter(gender == g) |> arrange(desc(overall_rating))
  places <- own_places_in(state, g)
  wc     <- intersect(state$roster$assignments[[g]]$wc, team$fullName)
  up     <- head(setdiff(team$fullName, wc), max(0, places[["wc"]] - length(wc)))
  arrange_squads(list(wc = c(wc, up)), team, places)
}
team_ready <- function(state) all(map_lgl(c("M", "W"), \(g) team_fits(state, g, next_squads(state, g))))

toggle <- function(names, name) if (name %in% names) setdiff(names, name) else c(names, name)

release_athlete <- function(state, name) {
  team <- state$offseason$team
  if (!name %in% own_athletes(state)$fullName) return(state)
  state$offseason$team$released <- toggle(team$released, name)
  state
}
# Only someone the player has seen something of
sign_prospect <- function(state, name) {
  if (!name %in% c(seen_results(state$scouting)$fullName, names(state$scouting$tests))) return(state)
  state$offseason$team$signed <- toggle(state$offseason$team$signed, name)
  state
}

# Everything is decided: the team for the new season, and a new year of prospects
close_team_day <- function(state) {
  team <- state$offseason$team
  if (is.null(team) || !team_ready(state)) return(state)
  signed   <- filter(state$scouting$prospects, fullName %in% team$signed) |> arrange(gender, fullName)
  keep     <- next_team(state)$fullName
  own      <- own_athletes(state)
  gone     <- setdiff(own$fullName, keep)
  guest    <- welcomed(state)
  stopped  <- setdiff(gone, team$released)
  squads   <- map(set_names(c("M", "W")), next_squads, state = state)

  state$world$athletes <- athlete_pool(state) |> filter(!fullName %in% c(gone, guest$fullName)) |> bind_rows(select(signed, -region), guest)
  state$athlete_development[gone] <- NULL
  state$training$assignments[gone] <- NULL
  if (!is.null(guest)) {
    state$roots[guest$fullName] <- team$guest$athlete$nation  # now it's the other way round
    state$athlete_development[[guest$fullName]] <- NULL
    state <- change_mood(state, guest$fullName, 18)
  }
  state <- mark_unseen(state, signed$fullName)
  state$offseason$juniors <- select(bind_rows(signed, guest), fullName, nation, age, overall_rating, ski_rating, prone_rating, stand_rating)
  state$offseason$retired <- bind_rows(state$offseason$retired, filter(own, fullName %in% stopped) |>
                                         select(any_of(c("fullName", "nation", "age", "overall_rating", "gender"))))
  state$offseason$team    <- NULL
  state$found <- bind_rows(state$found, transmute(signed, fullName, nation, gender, season = as.integer(current_season(state))))

  s <- state$scouting
  s$prospects <- filter(s$prospects, !fullName %in% signed$fullName)
  s$starred   <- intersect(s$starred, s$prospects$fullName)
  s$tips      <- intersect(s$tips, s$prospects$fullName)
  s$tests     <- s$tests[intersect(names(s$tests), s$prospects$fullName)]
  state$scouting <- s
  state <- fill_regions(state, ages = AGE_NEW)
  state$roster$assignments <- squads
  settle_squads(state)
}

# ---- Other nations -----------------------------------------------------------

# What a coach sees in an athlete: how good they are, and could still become. The old are
# on their way down.
future_value  <- function(athletes) {
  left <- pmin(athletes$potential - athletes$overall_rating, 1.4 * growth_left(grow_age(athletes$age, athletes$late)))
  athletes$overall_rating + 0.65 * left - approx(c(30, 33, 36), c(0, 3, 8), coalesce(athletes$age, 27), rule = 2)$y
}

# How many athletes a nation wants in its team. The smallest ones stay small.
wanted_size <- function(nation, g, wc_spots) {
  real <- real_size(nation, g)
  if (real < 4) real else min(sum(squad_places(SQUAD_LEVELS[[nation]], wc_spots)), real + 2)
}

# Another nation's team day. It judges a year of prospects, takes the best for its free
# places, and a very good one instead of its weakest athlete.
rival_team_day <- function(team, nation, g, wc_spots, scouting = 0) {
  class <- make_prospects(nation, g, sample_ages(max(2L, as.integer(round((junior_level(nation, g) - 36) / 4 + 2)))),
                          JUNIOR_POINTS * scouting)
  class$judged <- future_value(class) + rnorm(nrow(class), 0, 5 - scouting)
  class  <- arrange(class, desc(judged))
  team   <- team[order(-future_value(team)), ]
  open   <- wanted_size(nation, g, wc_spots) - nrow(team)
  # Too many, because a World Cup place was lost
  if (open < 0) team <- head(team, open)
  open   <- max(0, open)
  signed <- min(open, nrow(class))
  # One more, for an athlete with less of a future
  for (i in seq_len(nrow(class))[seq_len(nrow(class)) > signed][1]) {
    last <- nrow(team)
    if (is.na(i) || last < 4 || is_junior(team$age[last]) || class$judged[i] < future_value(team[last, ]) + 3) break
    team   <- team[-last, ]
    signed <- signed + 1
  }
  list(team = team, signed = select(head(class, signed), -judged))
}

# ---- Joining a career that began without all this ------------------------------

# Juniors for nations with free places in their junior team
first_juniors <- function(state) {
  athletes <- athlete_pool(state)
  nations <- nation_pool(state)
  own     <- norm_code(state$roster$nation)
  new     <- pmap(distinct(athletes, nation, gender), function(nation, gender) {
    team   <- athletes[athletes$nation == nation & athletes$gender == gender, ]
    if (nrow(team) < 4 && nation != own) return(NULL)
    places <- squad_places(team_levels(state, nation)[["squad"]], nation_spots(nation, gender, nations))
    n      <- min(places[["junior"]] - sum(is_junior(team$age)), sum(places) - nrow(team))
    if (n < 1) return(NULL)
    make_prospects(nation, gender, sample_ages(4 * n)) |> slice_max(overall_rating + rnorm(4 * n, 0, 5), n = n, with_ties = FALSE)
  })
  taken <- unique(c(athletes$fullName, combined_df$fullName))
  new   <- name_prospects(bind_rows(new), taken, character())
  state$world <- list(athletes = bind_rows(athletes, new), nations = nations)
  mark_unseen(state, new$fullName)
}

# Everything a career needs for squads and scouting. Older saves get what they lack.
ensure_team <- function(state) {
  if (!nzchar(norm_code(state$roster$nation))) return(state)
  state <- drop_ski_service(ensure_squad_budget(state))
  if (!isTRUE(state$world$juniors)) {
    state <- first_juniors(state)
    state$world$juniors <- TRUE
  }
  for (g in names(state$roster$assignments)) {
    squads <- state$roster$assignments[[g]]
    squads$practice <- squads$practice %||% squads$rest
    squads$rest     <- NULL
    state$roster$assignments[[g]] <- squads
  }
  state <- ensure_staff(ensure_potential(state))
  state <- ensure_roots(ensure_scouting(state))
  # The trial camp of an older save becomes a team day with the same juniors
  if (!is.null(state$offseason$camp)) {
    state$scouting$prospects <- bind_rows(state$scouting$prospects, mutate(state$offseason$camp$juniors, region = region_map(nation[1])$region[1]))
    state$offseason$camp <- NULL
    state$scouting$season <- as.integer(current_season(state) - 1)
    state <- open_team_day(state, character())
  }
  # Saves from before good juniors went to the IBU Cup: sort those two squads once
  if (!isTRUE(state$roster$juniors_sorted)) {
    state$roster$assignments <- map(state$roster$assignments, \(s) if (length(unlist(s))) s[c("wc", "practice")] else s)
    state$roster$juniors_sorted <- TRUE
  }
  if (is.null(state$offseason$team)) state <- settle_squads(state)
  state
}

# `leaving`: the player's athletes who think about stopping
open_team_day <- function(state, leaving) {
  own <- filter(own_athletes(state), fullName %in% leaving)
  state <- national_final(state)
  reasons <- map_chr(seq_len(nrow(own)), \(i) why_leaving(state, own[i, ]))
  state$offseason$team <- list(
    leaving = tibble(fullName = own$fullName, reason = reasons,
                     quote  = map2_chr(own$fullName, reasons, \(n, r) sample(if (years_talked_round(state, n) > 0) LAST_TIME else LEAVING_REASONS[[r]], 1)),
                     answer = NA_character_),
    released = character(), signed = character()
  )
  state
}
