# Team budget. Every off-season each nation gets money for its size and results and
# spends it on five departments (levels 0-4) that work for the coming season. Level
# 2 is average: it changes nothing. Saves from before budgets have everyone there. The
# squad department is about size: how many athletes fit in the team (R/squads.R).
#   state$budgets  levels by nation
#   state$money    the player's income by source, and what they saved for next year

AVERAGE_LEVEL <- 2L
MAX_LEVEL     <- 4L   # the nth level costs n
COACH_GAIN    <- 0.30 # share of training progress per level
MEDICAL_RISK  <- 0.25 # share of illness and injury per level
JUNIOR_POINTS <- 1    # rating points of prospects per level

DEPARTMENTS <- c(ski_coach = "Ski Coach", shooting_coach = "Shooting Coach",
                 medical = "Medical", juniors = "Scouting", squad = "Squad Size")

BASE_PAY <- 7
GOAL_PAY <- 2
SPOT_PAY <- 2
MAX_MEDAL_PAY <- 3
MAX_GLOBE_PAY <- 2
MAX_JUNIOR_PAY <- 2  # medals at the Junior World Championships

# Every department at `level`, and places for a team as large as the nation's in 2026
all_at <- function(level, nation = NULL) {
  levels <- setNames(rep(as.integer(level), length(DEPARTMENTS)), names(DEPARTMENTS))
  if (!is.null(nation) && nation %in% names(SQUAD_LEVELS)) levels[["squad"]] <- as.integer(SQUAD_LEVELS[[nation]])
  levels
}
average_team <- function(nation = NULL) all_at(AVERAGE_LEVEL, nation)
budget_cost  <- function(levels) sum(levels * (levels + 1) / 2)

team_levels <- function(state, nation = norm_code(state$roster$nation)) state$budgets[[nation]] %||% average_team(nation)

# Levels above average (negative if below) of one department for these nations
support <- function(state, nations, department) {
  levels <- map_int(set_names(unique(nations)), \(n) as.integer(team_levels(state, n)[[department]]))
  setNames(levels[nations] - AVERAGE_LEVEL, nations)
}

# ---- Income ------------------------------------------------------------------

# Enough, with an average season, for an average team of the size the nation is used to
federation_pay <- function(nations, nation) {
  BASE_PAY + round(sum(nations$wc_spots[nations$nat == nation]) / 2) + budget_cost(average_team(nation)["squad"])
}

# What a nation earned, by source. `goal_pay`: for goals it reached; `moved_up`: World Cup
# spots won for a new team.
season_income <- function(nations, nation, goal_pay = 0, challenges = 0, medals = 0, globes = 0, moved_up = 0, juniors = 0) {
  lines <- c(Federation = federation_pay(nations, nation), Goals = goal_pay, Challenges = challenges, Medals = min(MAX_MEDAL_PAY, medals),
             Globes = min(MAX_GLOBE_PAY, globes), "Junior medals" = min(MAX_JUNIOR_PAY, juniors), "World Cup spot" = SPOT_PAY * moved_up)
  lines[lines > 0]
}

# ---- Spending ----------------------------------------------------------------

budget_total <- function(state) sum(state$money$income)
budget_left  <- function(state) budget_total(state) - budget_cost(team_levels(state))

# Set one department to `level`; NULL if there isn't enough money, or places for the team
set_level <- function(state, department, level) {
  levels <- team_levels(state)
  before <- levels[[department]]
  levels[[department]] <- as.integer(clamp(level, 0, MAX_LEVEL))
  if (budget_cost(levels) > budget_total(state)) return(NULL)
  state$budgets[[norm_code(state$roster$nation)]] <- levels
  if (department != "squad") return(state)
  if (is.null(state$offseason$team)) {
    state <- settle_squads(state)
    if (level < before && !all(map_lgl(c("M", "W"), \(g) team_fits(state, g, state$roster$assignments[[g]])))) return(NULL)
  }
  state
}

# Buy one level after another, each nation with its own preferences. The size of the team
# stays what it always was.
rival_spending <- function(money, nation) {
  levels <- all_at(0, nation)
  money  <- money - budget_cost(levels)
  taste  <- (rexp(length(levels)) + 0.5) * (names(levels) != "squad")
  repeat {
    open <- which(levels < MAX_LEVEL & levels + 1 <= money & taste > 0)
    if (length(open) == 0) return(levels)
    pick <- open[sample.int(length(open), 1, prob = taste[open])]
    money <- money - levels[[pick]] - 1
    levels[[pick]] <- levels[[pick]] + 1L
  }
}

# Last year's levels, cut back where they are highest until the money is enough. The coaches
# are kept as long as possible, places in the team even longer.
affordable <- function(levels, money) {
  while (budget_cost(levels) > money) {
    cut <- names(levels)[levels > 0]
    cut <- detect(list(setdiff(cut, c(COACH_JOBS, "squad")), intersect(cut, COACH_JOBS), cut), \(x) length(x) > 0)
    cut <- cut[which.max(levels[cut])]
    # A coach takes all of the pay or none
    levels[[cut]] <- if (cut %in% COACH_JOBS) 0L else levels[[cut]] - 1L
  }
  levels
}

# New budgets for everyone. `income`: named list of what each nation earned.
settle_budgets <- function(state, income) {
  nation  <- norm_code(state$roster$nation)
  before  <- team_levels(state)
  saved   <- state$money$saved %||% 0
  budgets <- imap(income, \(lines, n) rival_spending(sum(lines), n))
  state$money <- list(income = c(income[[nation]], if (saved > 0) c(Saved = saved)))
  budgets[[nation]] <- affordable(before, sum(state$money$income))
  state$budgets <- budgets
  state
}

# A new career: everyone starts with what their federation pays, plus an average season
first_budgets <- function(state) {
  nations <- nation_pool(state)
  income  <- map(set_names(unique(nations$nat)), \(n) season_income(nations, n, goal_pay = GOAL_PAY))
  state   <- settle_budgets(state, income)
  state$offseason <- list(first = TRUE)
  open_market(ensure_staff(new_peaks(state)))
}

# Challenges of their own athletes that another nation's team met
rival_challenges <- function(state, nation) {
  rbinom(1, sum(athlete_pool(state)$nation == nation), 0.07)
}

# After a season. `goal_pay`, `challenge_pay`: what the player's goals and athletes earned. Other nations' goals
# aren't followed, so they reach about a third of theirs.
season_budgets <- function(state, goal_pay, challenge_pay, old_nations, new_nations) {
  medals <- medal_table(season_medals(state))
  globes <- season_globes(state)
  young  <- junior_medals(state)
  income <- map(set_names(unique(new_nations$nat)), function(n) {
    season_income(
      new_nations, n,
      goal_pay = if (n == norm_code(state$roster$nation)) goal_pay else GOAL_PAY * rbinom(1, 4, 1 / 3),
      challenges = if (n == norm_code(state$roster$nation)) challenge_pay else rival_challenges(state, n),
      medals   = sum(medals$total[medals$nation == n]),
      globes   = sum(globes$nation == n),
      juniors  = sum(young == n),
      moved_up = sum(new_nations$wc_spots > 0 & old_nations$wc_spots == 0 & new_nations$nat == n)
    )
  })
  nation <- norm_code(state$roster$nation)
  if ((state$job$extra %||% 0) > 0) income[[nation]] <- c(income[[nation]], Contract = state$job$extra)
  settle_budgets(state, income)
}

# Budgets from before the squads had a price: everyone gets their places, and the money for them
ensure_squad_budget <- function(state) {
  if (is.null(state$budgets) || all(map_lgl(state$budgets, \(levels) "squad" %in% names(levels)))) return(state)
  state$budgets <- imap(state$budgets, \(levels, n) replace(average_team(n), names(levels), levels))
  if (!is.null(state$money)) {
    price <- budget_cost(average_team(norm_code(state$roster$nation))["squad"])
    state$money$income[["Federation"]] <- sum(state$money$income["Federation"], na.rm = TRUE) + price
  }
  state
}

# There used to be a ski service. What the player spent on it is theirs again.
drop_ski_service <- function(state) {
  if (!any(map_lgl(state$budgets, \(levels) "skis" %in% names(levels)))) return(state)
  state$budgets <- map(state$budgets, \(levels) levels[names(levels) != "skis"])
  if (is.null(state$offseason) && !is.null(state$money)) state$money$saved <- budget_left(state)
  state
}
