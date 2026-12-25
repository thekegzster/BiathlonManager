# The player's ski coach, shooting coach and scout. How good they are is the level of their
# department in the budget (a coach of level 3 costs as much as three levels), and each has
# a character of their own. Other nations only have levels.
#   state$staff                    the coaches by job: list(name, nation, level, trait)
#   state$offseason$coaches        who can be hired this summer, by job, the present one included
#   state$offseason$coach_offer    another nation wants one: list(job, nation, pay)
#   state$offseason$coach_left     who is gone: list(name, nation, why)

COACH_JOBS <- c("ski_coach", "shooting_coach", "juniors")
coach_of   <- function(skill) if (skill == "ski") "ski_coach" else "shooting_coach"

COACH_TRAITS <- c(
  young   = "Great with juniors",
  strict  = "Strict",
  friend  = "Loved by everyone",
  big     = "Big-race specialist",
  careful = "Keeps everyone healthy"
)
SCOUT_TRAITS <- c(
  eye      = "Sharp eye for talent",
  roads    = "Always on the road",
  tester   = "Swears by tryouts",
  hopeful  = "Sees a champion in everyone",
  doubtful = "Hard to impress"
)
traits_for  <- function(job) if (job == "juniors") SCOUT_TRAITS else COACH_TRAITS
coach_trait <- function(coach) c(COACH_TRAITS, SCOUT_TRAITS)[[coach$trait]]
COACH_NATIONS <- c(NOR = 5, GER = 5, FRA = 4, SWE = 3, ITA = 3, AUT = 3, SLO = 2, CZE = 2, FIN = 2, UKR = 2, CAN = 1, SUI = 1, POL = 1, USA = 1)
COACH_WANTED  <- c(0, 0, 0.2, 0.3)  # chance that another nation asks for a coach, by level
COACH_QUITS   <- 0.35               # after a season without a single goal

# ---- What they do ------------------------------------------------------------

# Progress in training compared with a coach without a character
staff_gain <- function(coach, age) {
  if (is.null(coach)) return(1)
  switch(coach$trait, young = if (age <= 23) 1.4 else 0.85, strict = 1.2, 0.9)
}
staff_risk <- function(staff) 0.75^sum(map_lgl(staff, \(x) x$trait == "careful"))

# Form points at the championships
champs_boost <- function(state, names) {
  n <- sum(map_lgl(state$staff, \(x) x$trait == "big"))
  if (n == 0 || !champs_on(state)) return(rep(0, length(names)))
  1.5 * n * (names %in% own_athletes(state)$fullName)
}

# Every week
coach_moods <- function(state, names) {
  for (coach in state$staff) {
    if (coach$trait == "strict") state <- change_mood(state, names, -0.9, paste(coach$name, "is too hard on us."))
    if (coach$trait == "friend") state <- change_mood(state, names, 1)
  }
  state
}

# ---- Hiring ------------------------------------------------------------------

new_coach <- function(state, level, trait, taken) {
  own    <- norm_code(state$roster$nation)
  nation <- if (runif(1) < 0.4 && own %in% JUNIOR_NAMES$nation) own else sample(names(COACH_NATIONS), 1, prob = COACH_NATIONS)
  list(name = junior_name(nation, sample(c("M", "W"), 1, prob = c(0.65, 0.35)), taken), nation = nation, level = as.integer(level), trait = trait)
}

# Everyone's coaches match the budget. Saves from before there were coaches get some.
ensure_staff <- function(state) {
  levels <- team_levels(state)
  for (job in COACH_JOBS) {
    if (levels[[job]] == 0) {
      state$staff[[job]] <- NULL
    } else if (is.null(state$staff[[job]]) || state$staff[[job]]$level != levels[[job]]) {
      state$staff[[job]] <- new_coach(state, levels[[job]], sample(names(traits_for(job)), 1), coach_names(state))
    }
  }
  if (!is.null(state$offseason) && !is.null(state$money) && !all(COACH_JOBS %in% names(state$offseason$coaches))) state <- open_market(state)
  state
}

coach_names <- function(state) {
  c(athlete_pool(state)$fullName, combined_df$fullName, map_chr(state$staff, "name"), map_chr(list_flatten(unname(state$offseason$coaches %||% list())), "name"))
}

# Three to choose from for each job that isn't on the market yet, one of them cheap and one
# of them good
open_market <- function(state) {
  market <- state$offseason$coaches %||% list()
  for (job in setdiff(COACH_JOBS, names(market))) {
    now    <- state$staff[[job]]
    levels <- c(sample(1:2, 1), sample(2:3, 1), sample(3:4, 1))
    traits <- sample(setdiff(names(traits_for(job)), now$trait), 3)
    found  <- list()
    for (i in 1:3) found[[i]] <- new_coach(state, levels[i], traits[i], c(coach_names(state), map_chr(found, "name"), map_chr(list_flatten(unname(market)), "name")))
    market[[job]] <- c(if (!is.null(now)) list(now), found)
  }
  state$offseason$coaches <- market
  state
}

# Hire someone, or let the present one go by choosing them again; NULL without the money
hire_coach <- function(state, job, name) {
  coach <- detect(state$offseason$coaches[[job]], \(x) x$name == name)
  if (is.null(coach)) return(NULL)
  if (identical(state$staff[[job]]$name, name)) return(lose_coach(state, job))
  before <- state
  state  <- set_level(state, job, coach$level)
  if (is.null(state)) return(NULL)
  state$staff[[job]] <- coach
  if (job == "juniors") state <- change_scout(state, before)
  if (is.null(state)) return(NULL)
  # The one another nation wanted doesn't work here any more
  if (identical(state$offseason$coach_offer$job, job)) state$offseason$coach_offer <- NULL
  state
}

# `gone`: it isn't the player's choice, so it always works
lose_coach <- function(state, job, gone = FALSE) {
  before <- state
  state$staff[[job]] <- NULL
  if (identical(state$offseason$coach_offer$job, job)) state$offseason$coach_offer <- NULL
  state <- set_level(state, job, 0)
  if (job == "juniors") change_scout(state, before, gone) else state
}

# ---- Summer ------------------------------------------------------------------

# After the new budget is known: who leaves, who is wanted elsewhere, and who can be hired
staff_summer <- function(state) {
  levels <- team_levels(state)
  gone   <- function(state, job, why) {
    coach <- state$staff[[job]]
    state$offseason$coach_left <- c(state$offseason$coach_left, list(list(name = coach$name, nation = coach$nation, why = why)))
    lose_coach(state, job, gone = TRUE)
  }
  goals <- state$past_seasons[[as.character(current_season(state))]]$goals
  bad   <- length(goals) > 0 && !any(map_lgl(goals, \(g) isTRUE(g$done)))
  for (job in COACH_JOBS) {
    coach <- state$staff[[job]]
    if (is.null(coach)) next
    if (levels[[job]] < coach$level) {
      state <- gone(state, job, "I'd have stayed, but there was no money.")
    } else if (bad && length(state$offseason$coach_left) == 0 && runif(1) < COACH_QUITS) {
      state <- gone(state, job, "A whole winter for nothing. I'm done here.")
    } else if (is.null(state$offseason$coach_offer) && runif(1) < COACH_WANTED[coach$level]) {
      others <- setdiff(names(COACH_NATIONS), norm_code(state$roster$nation))
      state$offseason$coach_offer <- list(job = job, nation = sample(others, 1, prob = COACH_NATIONS[others]), pay = coach$level - 2L)
    }
  }
  state$offseason$coaches <- NULL
  open_market(ensure_staff(state))
}

answer_coach_offer <- function(state, keep) {
  offer <- state$offseason$coach_offer
  if (is.null(offer) || (keep && budget_left(state) < offer$pay)) return(state)
  if (keep) {
    state$money$income <- c(state$money$income, Raise = -offer$pay)
    state$offseason$coach_offer <- NULL
    return(state)
  }
  name  <- state$staff[[offer$job]]$name
  state <- lose_coach(state, offer$job, gone = TRUE)
  state$offseason$coaches[[offer$job]] <- discard(state$offseason$coaches[[offer$job]], \(x) x$name == name)
  state
}
