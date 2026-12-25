# The player's job. A federation trusts them more or less, going by the season's goals and
# medals. Contracts run out, other nations ask for them, and after a season on a final
# warning the job can be lost.
#   state$job     trust   at the start of this season, 0-100 (trust_now() for right now)
#                 until   last season of the contract; extra: coins a season it brings
#                 name    what other nations think of the player, 0-100
#                 hoped   medals the federation hopes for this season
#                 strict  one of the great nations, where missed goals weigh more
#                 warned  the season of the final warning, fired_by: list(nation, season)
#                 talks   after a season, while there is something to decide (open_talks)
#   state$record  one entry per finished season, see season_record()
#   state$found   juniors the player signed: fullName, nation, gender, season

TRUST_START <- 55
TRUST_WARN  <- 30   # a season that ends below this brings a final warning
TRUST_SAVED <- 45   # after the warning's goal was reached
TRUST_STAR  <- 75   # from here on others want the player, contract or not
WARNING_AIM <- 0.6  # chance to reach the warning's goal without any help
ASK_COST    <- 8    # trust lost by asking for more and getting a no
ASK_EXTRA   <- 2
LONG_YEARS  <- 3L
SHORT_YEARS <- 2L

# ---- Trust -------------------------------------------------------------------

# What changed the federation's trust this season: label and change. Places in the
# standings only count once the season is over (`final`).
trust_lines <- function(state, final = FALSE) {
  goals <- keep(goals_status(state), \(g) final || (g$missed && !isTRUE(g$must)) || (g$done && g$kind == "finishes"))
  lines <- map(goals, function(g) {
    if (isTRUE(g$must)) return(tibble(label = g$label, change = if (g$done) 16 else -60))
    home <- g$from == "Home fans"
    tibble(label = g$label, change = if (g$done) if (home) 16 else 12 else (if (home) -5 else -4) - (if (isTRUE(state$job$strict)) 2 else 0))
  })

  hoped <- state$job$hoped
  if (!is.null(hoped) && !is.null(state$calendar$championships) && (final || isTRUE(weeks_to_champs(state) < -1))) {
    won    <- sum(medal_table(nation_medals(state, current_season(state)))$total)
    champs <- champs_name(current_season(state))
    lines  <- c(lines, list(tibble(label = paste(if (won == 0) "No medals" else number_of(won, "medal"), "at the", champs),
                                   change = clamp(2 * (won - hoped), -8, 8))))
  }
  if (final) {
    nations <- filter(nation_pool(state), nat == norm_code(state$roster$nation))
    up      <- nations$wc_spots == 0 & best_overall(state$standings, "ibu_cup", nations) <= PROMOTION_PLACE
    down    <- nations$wc_spots == 1 & best_overall(state$standings, "world_cup", nations) > KEEP_PLACE &
      best_overall(state$standings, "ibu_cup", nations) > PROMOTION_PLACE
    if (any(up))   lines <- c(lines, list(tibble(label = "Up to the World Cup", change = 12)))
    if (any(down)) lines <- c(lines, list(tibble(label = "World Cup place lost", change = -6)))
  }
  bind_rows(tibble(label = character(), change = numeric()), lines) |> filter(change != 0)
}

trust_now <- function(state, final = FALSE) {
  clamp((state$job$trust %||% TRUST_START) + sum(trust_lines(state, final)$change), 0, 100)
}

# In their last chance?
on_warning <- function(state) identical(as.integer(state$job$warned), as.integer(current_season(state)))

# The one goal that decides it all: about as often reached as not, a bit more
warning_goal <- function(state, outlook) {
  must  <- \(g) replace(g, c("topic", "from", "flag", "pay", "must"), list("warning", "Final warning", norm_code(state$roster$nation), 0, TRUE))
  ideas <- goal_ideas(state, outlook, range = c(0.45, 0.75), aim = WARNING_AIM)
  goal  <- pick_goal(c(ideas$team, ideas$champs))
  if (length(goal) == 0) goal <- pick_goal(best_places(state, outlook, WARNING_AIM))
  map(goal, must)
}

# How many medals an average season would bring
hoped_medals <- function(outlook) {
  as.integer(round(sum(outlook$finishes$series == CHAMPS & outlook$finishes$rank <= 3) / OUTLOOK_RUNS))
}

# ---- Nations as employers ----------------------------------------------------

# Every nation that could hire the player: its strength, and where that puts it (0-100)
employers <- function(state) {
  athlete_pool(state) |>
    filter(nation %in% combined_df$nation, nation %in% REGIONS$nation) |>
    summarise(best = sum(head(sort(overall_rating, decreasing = TRUE), 4)) / 4, n = n(), .by = c(nation, gender)) |>
    summarise(strength = sum(best) / 2, n = sum(n), .by = nation) |>
    mutate(standing = 100 * percent_rank(strength))
}

standing_of <- function(state, nation, all = employers(state)) c(all$standing[all$nation == nation], 0)[1]

JOB_WORDS <- list(
  up      = c("Second place is a bad season here. We think you can live with that.",
              "You did it with less. We want to see what you do with more."),
  level   = c("We've watched you beat us for long enough.",
              "We don't need a miracle. We need someone like you.",
              "Our last coach went home in January. When can you start?"),
  project = c("Nobody expects anything of us. Come and change that.",
              "We have a range, a van and a few who never give up.",
              "Our best athlete learned to ski behind the school. There are more like that.")
)

# Offers for the player, best first: nation, kind, years, extra, text
find_offers <- function(state, n, humble = FALSE) {
  now    <- employers(state)
  own    <- norm_code(state$roster$nation)
  here   <- standing_of(state, own, now)
  name   <- state$job$name
  lost   <- state$job$fired_by
  others <- filter(now, nation != own, n >= 6)
  if (!is.null(lost) && current_season(state) - lost$season <= 4) others <- filter(others, nation != lost$nation)
  # `humble`: after a bad end only smaller nations ask. There is always one that does.
  open   <- filter(others, standing <= if (humble) min(name, here) else name + 5)
  if (nrow(open) < 2) open <- slice_min(others, standing, n = 3, with_ties = FALSE)
  open   <- mutate(open, kind = case_when(standing > here + 6 ~ "up", standing < here - 15 ~ "project", TRUE ~ "level"))
  # One of each kind first, and rather those near the player's own name
  picked <- slice_sample(open, prop = 1, weight_by = exp(-abs(standing - name) / 25)) |>
    mutate(turn = row_number(), .by = kind) |>
    arrange(turn, match(kind, c("up", "level", "project"))) |>
    head(n)
  words  <- map(JOB_WORDS, sample)
  tibble(
    nation = picked$nation, kind = picked$kind,
    years  = if_else(picked$kind == "project", LONG_YEARS, SHORT_YEARS),
    extra  = sample(0:2, nrow(picked), replace = TRUE, prob = c(0.4, 0.4, 0.2)),
    text   = map2_chr(picked$kind, picked$turn, \(k, i) words[[k]][(i - 1) %% length(words[[k]]) + 1])
  )
}

# ---- After a season ----------------------------------------------------------

# What the federation makes of the finished season: "fired", "warning" or "fine"
season_verdict <- function(state) {
  if (on_warning(state)) {
    must <- detect(goals_status(state), \(g) isTRUE(g$must))
    if (!is.null(must)) return(if (must$done) "fine" else "fired")
  }
  if (trust_now(state, TRUE) < TRUST_WARN) "warning" else "fine"
}

number_of <- function(n, what) paste0(n, " ", what, if (n != 1) "s")

# Settle trust and the player's name, and see whether there is something to decide:
#   talks: verdict, ends (the contract is over), offers, asked ("yes"/"no" to more money)
open_talks <- function(state, verdict = season_verdict(state)) {
  season <- as.integer(current_season(state))
  job    <- state$job
  trust  <- trust_now(state, TRUE)
  gained <- trust - job$trust
  here   <- standing_of(state, norm_code(state$roster$nation))
  if (on_warning(state) && verdict == "fine") trust <- max(trust, TRUST_SAVED)

  job$name  <- clamp(job$name + gained * (if (gained > 0) 0.6 else 0.4) + 0.1 * (here - job$name), 5, 100)
  job$trust <- 50 + 0.8 * (trust - 50)
  ends      <- job$until <= season
  job$warned <- if (verdict == "warning") season + 1L
  if (verdict == "fired") job$fired_by <- list(nation = norm_code(state$roster$nation), season = season)
  state$job <- job

  wanted <- if (verdict == "fired") sample(2:3, 1)
            else if (ends) (if (verdict == "warning") 1 else sample(1:3, 1, prob = c(2, 2, 1)))
            else if (trust >= TRUST_STAR && gained > 0 && runif(1) < 0.6) sample(1:2, 1)
            else 0
  if (wanted > 0) state$job$talks <- list(verdict = verdict, ends = ends, offers = find_offers(state, wanted, verdict != "fine"))
  state
}

ask_chance <- function(trust) approx(c(30, 50, 70, 90), c(0.08, 0.35, 0.65, 0.9), trust, rule = 2)$y

# Ask the federation for more money, once
ask_for_more <- function(state) {
  talks <- state$job$talks
  if (is.null(talks) || !talks$ends || talks$verdict != "fine" || !is.null(talks$asked)) return(state)
  yes <- runif(1) < ask_chance(state$job$trust)
  state$job$talks$asked <- if (yes) "yes" else "no"
  if (!yes) state$job$trust <- max(0, state$job$trust - ASK_COST)
  state
}

# Contracts the player can sign with their own federation: years = extra coins a season
stay_terms <- function(state) {
  talks <- state$job$talks
  if (talks$verdict == "fired") return(NULL)
  if (!talks$ends) return(c("0" = state$job$extra))
  if (talks$verdict == "warning") return(c("1" = 0))
  more <- if (identical(talks$asked, "yes")) ASK_EXTRA else 0
  setNames(c(0, 1) + more, c(SHORT_YEARS, LONG_YEARS))
}

# End the talks. `choice`: "stay|<years>" or "go|<nation>". The new season follows.
sign_contract <- function(state, choice) {
  talks  <- state$job$talks
  part   <- strsplit(choice %||% "", "|", fixed = TRUE)[[1]]
  season <- as.integer(current_season(state))
  if (is.null(talks) || length(part) != 2) return(state)
  if (part[1] == "stay") {
    terms <- stay_terms(state)
    if (!part[2] %in% names(terms)) return(state)
    if (talks$ends) {
      state$job$until <- season + as.integer(part[2])
      state$job$extra <- terms[[part[2]]]
    }
  } else {
    offer <- filter(talks$offers, nation == part[2])
    if (nrow(offer) != 1) return(state)
    state <- move_to(state, offer$nation)
    state$job[c("trust", "until", "extra")] <- list(TRUST_START, season + offer$years, offer$extra)
    state$job$warned <- NULL
  }
  state$job$talks <- NULL
  next_season(state)
}

# Take over another nation between two seasons. The old team stays in the world.
move_to <- function(state, nation) {
  state$roster$nation      <- nation
  state$roster$assignments <- list(M = list(), W = list())
  state$training$assignments <- list()
  state$scouting       <- NULL
  state$staff          <- NULL
  state$first_strength <- NULL
  state$last_topics    <- NULL
  state$money$saved    <- 0
  # Their goals were never followed, so they had an average season
  state$job$goal_pay      <- GOAL_PAY * rbinom(1, 4, 1 / 3)
  state$job$challenge_pay <- rival_challenges(state, nation)
  state <- settle_squads(fill_regions(state))
  state$scouting$season  <- as.integer(current_season(state))
  state$scouting$tryouts <- scout_tryouts(team_levels(state)[["juniors"]])
  state
}

# ---- Looking back ------------------------------------------------------------

# A season in numbers: season, nation, wins and podiums (World Cup and championships,
# relays too), medals (gold, silver, bronze), globes, goals reached and set, and `athletes`
# of the team: fullName, gender, wins, podiums, place in the World Cup overall
season_record <- function(state, season = current_season(state)) {
  nation  <- norm_code(state$roster$nation)
  results <- state$history$results
  series  <- sub("\\|.*", "", names(results) %||% character())
  results <- results[series %in% c("World Cup", CHAMPS)]
  ranks   <- as.numeric(unlist(map(results, \(r) r$rank[r$nation == nation]), use.names = FALSE))
  solo    <- imap(results, function(r, key) {
    if (!"fullName" %in% names(r)) return(NULL)
    part <- strsplit(key, "|", fixed = TRUE)[[1]]
    transmute(r, fullName, nation, gender = part[4], rank, points = if (part[1] == CHAMPS) 0 else points_for_place(rank))
  }) |> bind_rows()
  athletes <- if (nrow(solo) > 0) {
    summarise(solo, wins = sum(rank == 1), podiums = sum(rank <= 3), points = sum(points), .by = c(fullName, nation, gender)) |>
      mutate(place = if_else(points > 0, min_rank(desc(points)), NA_integer_), .by = gender) |>
      filter(nation == !!nation, points > 0 | podiums > 0) |>
      select(fullName, gender, wins, podiums, place)
  }
  medals <- medal_table(filter(season_medals(state, season), nation == !!nation))
  goals  <- goals_status(state)
  list(
    season = as.integer(season), nation = nation, wins = sum(ranks == 1), podiums = sum(ranks <= 3),
    medals = c(sum(medals$gold), sum(medals$silver), sum(medals$bronze)),
    globes = filter(season_globes(state), nation == !!nation),
    goals  = c(sum(map_lgl(goals, "done")), length(goals)), athletes = athletes
  )
}

# Everything the player has done, the running season included
career_record <- function(state) {
  now <- if (is.null(state$offseason) && is.null(state$job$talks) && NROW(state$history$races) > 0) {
    r <- season_record(state)
    # Globes are only won at the end
    r$globes <- r$globes[0, ]
    r$running <- TRUE
    list(r)
  }
  c(unname(state$record), now)
}

# Careers from before there was a job, or new ones
ensure_job <- function(state) {
  if (!is.null(state$job)) return(state)
  season <- as.integer(current_season(state))
  own    <- norm_code(state$roster$nation)
  state$job <- list(trust = TRUST_START, until = season + 1L, extra = 0, name = clamp(standing_of(state, own), 5, 100))
  state$record <- unname(imap(state$past_seasons %||% list(), function(past, year) {
    then <- state
    then$history <- past$history
    then$goals   <- NULL
    r <- season_record(then, as.integer(year))
    r$globes <- filter(past$globes, nation == own)
    r$goals  <- c(sum(map_lgl(past$goals, \(g) isTRUE(g$done))), length(past$goals))
    r
  }))
  state
}
