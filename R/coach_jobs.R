# Jobs the player can hand to a coach. What the coach does is always there to see and to
# change; next week they decide again. How well they do it depends on their level, and
# some of it on their character. Without a coach a job is the player's.
#   state$jobs   named by job: TRUE when the coach does it

COACH_DUTIES <- list(
  training = list(label = "Training",     coach = "ski_coach"),
  squads   = list(label = "Squads",       coach = "ski_coach"),
  groups   = list(label = "Start groups", coach = "shooting_coach"),
  sights   = list(label = "Zeroing",      coach = "shooting_coach"),
  scouting = list(label = "Scouting",     coach = "juniors")
)

# How far off they are, by level
SEES_ENERGY  <- c(14, 8, 4, 1)          # judging how tired somebody is
SEES_SHAPE   <- c(4, 2.5, 1.2, 0.4)     # comparing two athletes, in rating points
KNOWS_WORK   <- c(0.3, 0.8, 1.3, 2)     # training what helps most: 0 is a guess
TRAINS_ILL   <- c(0.4, 0.2, 0.05, 0)    # chance to send someone ill to training
READS_SKY    <- c(0.65, 0.8, 0.92, 1)   # chance to read the forecast well
CLICKS_OFF   <- c(1.6, 1, 0.6, 0.25)    # sights, in clicks
PLANS_TRIPS  <- c(3, 1.6, 0.8, 0.3)     # choosing where to go: 0 is always the best place

runs_job  <- function(state, duty) isTRUE(state$jobs[[duty]]) && !is.null(state$staff[[COACH_DUTIES[[duty]]$coach]])
job_coach <- function(state, duty) state$staff[[COACH_DUTIES[[duty]]$coach]]

# Hand over a job or take it back. The coach starts at once.
set_job <- function(state, duty, on) {
  state$jobs[[duty]] <- on
  if (!runs_job(state, duty)) return(state)
  switch(duty, training = coach_training(state), squads = coach_squads(state), scouting = scout_week(state), state)
}

# At the start of a week
run_coaches <- function(state) {
  state$time$week <- state$time$week %||% 0L
  if (runs_job(state, "squads"))   state <- coach_squads(state)
  if (runs_job(state, "training")) state <- coach_training(state)
  state
}

champs_near <- function(state) isTRUE(weeks_to_champs(state) %in% 1:2)

# ---- Training ----------------------------------------------------------------

coach_training <- function(state) {
  coach <- job_coach(state, "training")
  mine  <- squad_names(state)
  team  <- current_athletes(own_athletes(state), state) |> filter(fullName %in% mine)
  # Where everyone's energy would be after next week's races
  usual <- state
  usual$training$assignments <- as.list(set_names(rep("prone", length(mine)), mine))
  after <- projected_energy(usual)[team$fullName] + rnorm(nrow(team), 0, SEES_ENERGY[coach$level])
  below <- rep(switch(coach$trait, strict = 48, careful = 68, friend = 63, 58), nrow(team))
  # The best go fresh into the championships
  if (champs_near(state)) below[team$fullName %in% squad_of(state, "wc")] <- if (coach$trait == "big") 84 else 74

  ill  <- !map_lgl(team$setback, is.null) & (team$out | runif(nrow(team)) >= TRAINS_ILL[coach$level])
  rest <- ill | after < below
  room <- function(rating) pmin(1.2, pmax(0.15, (99 - rating) / 25))
  weak <- team$prone_rating < team$stand_rating
  plan <- map_chr(seq_len(nrow(team)), function(i) {
    if (rest[i]) return("rest")
    worth <- c(ski = 0.6 * room(team$ski_rating[i]), prone = (if (weak[i]) 0.3 else 0.12) * room(team$prone_rating[i]),
               stand = (if (weak[i]) 0.12 else 0.3) * room(team$stand_rating[i]))
    sample(SKILLS, 1, prob = worth^KNOWS_WORK[coach$level])
  })
  state$training$assignments[team$fullName] <- as.list(plan)
  state
}

# ---- Squads ------------------------------------------------------------------

# Below this energy they take a week off racing
race_limit <- function(state, coach) {
  if (champs_on(state)) return(30)
  switch(coach$trait, strict = 35, careful = 56, big = if (champs_near(state)) 65 else 45, 45)
}

# The big names, who are never left out without asking: the best of the team, and anyone
# among the best 15 of the World Cup
big_names <- function(state, team) {
  overall <- state$standings[[paste0("world_cup_", tolower(team$gender[1]))]]
  c(team$fullName[which.max(team$overall_rating)], if (NROW(overall)) overall$fullName[overall$rank <= 15 & overall$points > 0])
}

# What an athlete is worth to the team this week
race_value <- function(team) team$overall_rating + 0.7 * team$form - 1.5 * map_dbl(team$setback, \(s) s$cost %||% 0)

coach_squads <- function(state) {
  coach  <- job_coach(state, "squads")
  limit  <- race_limit(state, coach)
  waits  <- map_chr(keep(state$team_life$promises, \(p) p$kind == "chance"), "name")
  all    <- current_athletes(own_athletes(state), state)
  for (g in c("M", "W")) {
    team <- all[all$gender == g, ]
    if (nrow(team) == 0) next
    now    <- state$roster$assignments[[g]]
    places <- own_places_in(state, g)
    young  <- is_junior(team$age)
    # Nobody loses their place for a point or two
    value  <- race_value(team) + rnorm(nrow(team), 0, SEES_SHAPE[coach$level]) + 3 * team$fullName %in% now$wc + 1.5 * team$fullName %in% now$ibu +
      if (coach$trait == "young") 4 * young else 0
    star   <- team$fullName %in% intersect(now$wc, big_names(state, team)) | team$fullName %in% waits
    value  <- value + 100 * star
    names  <- team$fullName[order(-value)]

    # A week off for the ill and the empty, as long as there is someone to race instead.
    # Those already resting come back when they have recovered.
    racing <- places[["wc"]] + places[["ibu"]]
    energy <- team$energy - if_else(team$fullName %in% now$practice, 15, 0)
    absent <- team$out | team$fullName %in% away_now(state)
    unfit  <- absent | map_lgl(team$setback, \(s) !is.null(s) && s$level >= 2)
    tired  <- team$fullName[order(!absent, !unfit, energy)]
    tired  <- tired[tired %in% team$fullName[unfit | energy < limit] & tired %in% head(names, racing)]
    must   <- sum(absent & team$fullName %in% tired)
    tired  <- head(tired, max(must, min(places[["practice"]], nrow(team) - places[["wc"]])))

    left   <- setdiff(names, tired)
    squads <- list(wc = head(left, places[["wc"]]))
    left   <- setdiff(left, squads$wc)
    juniors <- intersect(left, team$fullName[young])
    # In their own weeks the juniors race each other
    if (junior_week(state)) squads$junior <- head(juniors, places[["junior"]])
    ready  <- setdiff(intersect(left, team$fullName[!young | team$overall_rating >= IBU_READY | coach$trait == "young"]), squads$junior)
    squads$ibu <- head(ready, places[["ibu"]])
    if (is.null(squads$junior)) squads$junior <- head(setdiff(juniors, squads$ibu), places[["junior"]])
    squads$practice <- unique(c(tired, setdiff(left, c(squads$ibu, squads$junior))))
    state$roster$assignments[[g]] <- arrange_squads(squads, team, places)
  }
  state
}

# What changed for the World Cup and IBU Cup teams, for a message: list(up, rest)
squad_changes <- function(before, after) {
  was <- \(key) squad_of(before, key)
  now <- \(key) squad_of(after, key)
  list(up = setdiff(now("wc"), was("wc")), rest = intersect(now("practice"), c(was("wc"), was("ibu"))))
}

# ---- Start groups and sights -------------------------------------------------

# The best athletes start when the forecast is best. `picks`: fullName and overall_rating
coach_groups <- function(state, info, picks, reads = NULL) {
  weather <- race_weather(state, info)
  if (is.null(weather) || nrow(picks) == 0) return(integer())
  best <- order(weather_cost(weather$says))
  if (!(reads %||% reads_sky(state))) best <- rev(best)
  if (diff(range(weather_cost(weather$says))) < 5) return(integer())
  picks <- picks[order(-picks$overall_rating), ]
  setNames(rep(best, each = group_size(nrow(picks)))[seq_len(nrow(picks))], picks$fullName)
}
reads_sky <- function(state) runif(1) < READS_SKY[job_coach(state, "groups")$level]

# Clicks that bring an athlete's shots to the middle, about
coach_clicks <- function(state, engine, name) {
  draw <- detect(engine$draws, \(d) name %in% d$athletes$fullName)
  i    <- match(name, draw$athletes$fullName)
  off  <- rnorm(2, 0, CLICKS_OFF[job_coach(state, "sights")$level])
  list(click_x = round(-draw$sight_x[i, 1] / CLICK + off[1]), click_y = round(-draw$sight_y[i, 1] / CLICK + off[2]))
}

# ---- Scouting ----------------------------------------------------------------

# What the scout thinks of the prospects seen so far: where they could end up, and a little
# less for those who hardly have a sure place in that guess yet
scout_opinion <- function(state) {
  p <- state$scouting$prospects
  p <- p[p$fullName %in% names(state$looks), ]
  if (NROW(p) == 0) return(tibble(fullName = character(), gender = character(), region = character(), worth = numeric(), looks = numeric()))
  tibble(fullName = p$fullName, gender = p$gender, region = p$region, looks = unname(state$looks[p$fullName]),
         worth = map_dbl(seq_len(nrow(p)), \(i) mean(potential_range(state, p[i, ]) %||% 0)) - 4 / (1 + looks))
}

# A week of the scout: races in regions that promise most or that nobody has seen for long,
# the best names on the shortlist, and now and then a tryout for one of them
scout_week <- function(state) {
  s <- state$scouting
  # In the preseason the player may still hire another scout
  if (is.null(s$trips) || !is.null(state$offseason)) return(state)
  coach <- job_coach(state, "scouting")
  weight <- region_map(norm_code(state$roster$nation)) |> select(region, weight) |> deframe()
  while (state$scouting$trips > 0) {
    s    <- state$scouting
    open <- keep(names(s$events), \(r) is.null(race_seen(s, r)))
    if (length(open) == 0) break
    good   <- scout_opinion(state) |> slice_max(worth, n = 8, by = gender, with_ties = FALSE)
    visits <- map_int(open, \(r) sum(map_lgl(s$races, \(x) x$region == r && x$season == s$season)))
    value  <- weight[open] + map_dbl(open, \(r) sum(good$region == r)) - 1.2 * visits + rnorm(length(open), 0, PLANS_TRIPS[coach$level])
    state  <- watch_race(state, open[which.max(value)])
  }
  # A few names for the player to look at. What the player takes off the list stays off; the
  # scout only drops own tips that others have overtaken
  liked <- scout_opinion(state) |> filter(looks >= 1)
  top   <- \(n) slice_max(liked, worth, n = n, by = gender, with_ties = FALSE)$fullName
  s     <- state$scouting
  over  <- setdiff(intersect(s$starred, s$tips), c(top(6), names(s$tests)))
  new   <- setdiff(top(4), s$tips)
  state$scouting$starred <- union(setdiff(s$starred, over), new)
  state$scouting$tips    <- c(setdiff(s$tips, over), new)
  # Tryouts are for the second half of the season, when it's clear who is worth one
  weeks <- season_weeks(state) - state$time$week + 1
  while (state$scouting$tryouts > 0 && state$scouting$tryouts >= weeks) {
    best <- scout_opinion(state) |> mutate(worth = worth - 5 * map_int(fullName, \(n) length(state$scouting$tests[[n]]))) |>
      filter(looks >= 1)
    if (nrow(best) == 0) break
    state <- hold_tryout(state, best$fullName[which.max(best$worth)])
  }
  state
}

# ---- Questions ---------------------------------------------------------------
# The big calls stay with the player. A question is a moment (R/moments.R) that comes from
# a coach: it also has `coach`, their job.

ASK_CHANCE <- 0.6

COACH_QUESTIONS <- list(
  # A star with little left, just before the championships
  tired_star = function(ctx) {
    weeks <- weeks_to_champs(ctx$st)
    if (!isTRUE(weeks %in% 1:3)) return(NULL)
    a <- any_of_them(filter(ctx$fit, squad == "wc", energy < 66) |> slice_max(overall_rating, n = 3, with_ties = FALSE))
    if (is.null(a)) return(NULL)
    name <- first_name(a$fullName)
    moment(a$fullName, paste0(name, " looks tired, and the ", champs_name(current_season(ctx$st)), " start in ", weeks, if (weeks == 1) " week." else " weeks.", " I'd leave them at home."),
           option("Leave them home", "Good. They'll be fresh when it counts.", away_for(a$fullName, 1), energy_by(a$fullName, 6)),
           option("They race", "Your call. I'll keep an eye on them.", mood_by(a$fullName, 3)))
  },
  # A star in bad shape, and someone in better shape without a place
  drop_star = function(ctx) {
    if (!runs_job(ctx$st, "squads") || !any(ctx$now$series == "World Cup")) return(NULL)
    for (g in sample(c("M", "W"))) {
      team <- filter(ctx$fit, gender == g)
      team$value <- race_value(team)
      star <- filter(team, squad == "wc", fullName %in% big_names(ctx$st, team)) |> slice_min(value, n = 1, with_ties = FALSE)
      next_one <- filter(team, squad == "ibu") |> slice_max(value, n = 1, with_ties = FALSE)
      if (nrow(star) == 0 || nrow(next_one) == 0 || next_one$value < star$value + 1) next
      return(moment(star$fullName, paste0(first_name(star$fullName), " isn't skiing well. ", first_name(next_one$fullName), " deserves the place more."), other = next_one$fullName,
                    option(paste("Take", first_name(next_one$fullName)), "I'll tell them both.", list(do = "swap", name = next_one$fullName, other = star$fullName), mood_by(next_one$fullName, 4)),
                    option(paste("Keep", first_name(star$fullName)), "Then I hope they find their legs.", mood_by(star$fullName, 5))))
    }
    NULL
  },
  # A first World Cup start for a junior
  young_start = function(ctx) {
    if (!runs_job(ctx$st, "squads") || !any(ctx$now$series == "World Cup")) return(NULL)
    worst <- map_dbl(c(M = "M", W = "W"), \(g) suppressWarnings(min(ctx$team$overall_rating[ctx$team$squad == "wc" & ctx$team$gender == g])))
    a <- any_of_them(filter(ctx$fit, squad == "ibu", is_junior(age), energy >= TIRED_BELOW, overall_rating >= worst[gender] - 10))
    if (is.null(a)) return(NULL)
    out <- weakest(ctx, a$gender)
    if (is.null(out)) return(NULL)
    moment(a$fullName, paste0("I'd give ", first_name(a$fullName), " a World Cup start. ", a$age, " years old and not afraid of anyone."), other = out,
           option("Give them the start", paste0("You should have seen ", first_name(a$fullName), "'s face."), list(do = "swap", name = a$fullName, other = out), mood_by(a$fullName, 8), base_by(a$fullName, 0.4)),
           option("Too early", "Next year, then.", mood_by(a$fullName, -3, "You think I'm too young for the World Cup.")))
  },
  # A gamble in training
  hard_block = function(ctx) {
    if (ctx$to_champs %in% 0:1 || ctx$left < 2) return(NULL)
    a <- any_of_them(filter(ctx$fit, squad %in% c("wc", "ibu"), energy >= 70, age <= 28))
    if (is.null(a)) return(NULL)
    moment(a$fullName, paste0("I'd like to try a much harder programme with ", first_name(a$fullName), ". It could be a big step, or too much."),
           option("Try it", "", perhaps(0.6, list(base_by(a$fullName, 0.9), energy_by(a$fullName, -18)), list(form_by(a$fullName, -2), energy_by(a$fullName, -26)), "I haven't seen anyone work like that.", "That was too much. My fault.")),
           option("Keep it steady", "Step by step, then.", form_by(a$fullName, 0.5)))
  }
)

# A question for this week, or NULL. Every kind comes at most once a season.
coach_question <- function(st, chance = ASK_CHANCE) {
  if (!(runs_job(st, "training") || runs_job(st, "squads")) || runif(1) > chance) return(NULL)
  ctx <- moment_context(st)
  for (id in sample(setdiff(names(COACH_QUESTIONS), st$team_life$coach_asked))) {
    found <- COACH_QUESTIONS[[id]](ctx)
    if (is.null(found)) next
    return(c(list(id = id, coach = "ski_coach"), found))
  }
  NULL
}

# ---- Moving on ---------------------------------------------------------------

# One week later: training, moods, what the coaches do and what comes up
next_week <- function(st) {
  st <- apply_training_week(st)
  st$time$week <- as.integer(st$time$week + 1L)
  st <- rest_comebacks(st)
  st$team_life$cheered <- c(st$team_life$cheered, keep(comeback_status(st), "done"))
  weekly_moods(st) |> run_coaches() |> next_moment() |> set_comebacks() |> ensure_scouting()
}

# Something in this week is for the player to decide or to see
needs_player <- function(st) !is.null(st$team_life$moment) || isTRUE(weeks_to_champs(st) %in% c(0L, -2L))

# The coaches can run whole weeks: they train the team and choose who races
can_skip <- function(st) runs_job(st, "training") && runs_job(st, "squads")
