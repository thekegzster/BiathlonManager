# Team budget. Every off-season each nation gets money for its size and results and
# spends it on five departments (levels 0-4) that work for the coming season. Level
# 2 is average: it changes nothing. Saves from before budgets have everyone there.
#   state$budgets  levels by nation
#   state$money    the player's income by source, and what they saved for next year

AVERAGE_LEVEL <- 2L
MAX_LEVEL     <- 4L   # the nth level costs n
SERVICE_GLIDE <- 0.15 # percent of ski speed per level
COACH_GAIN    <- 0.30 # share of training progress per level
MEDICAL_RISK  <- 0.25 # share of illness and injury per level
JUNIOR_POINTS <- 3    # rating points of new juniors per level

DEPARTMENTS <- c(skis = "Ski Service", ski_coach = "Ski Coach", shooting_coach = "Shooting Coach",
                 medical = "Medical", juniors = "Juniors")

BASE_PAY <- 10
GOAL_PAY <- 2
SPOT_PAY <- 2
MAX_MEDAL_PAY <- 3
MAX_GLOBE_PAY <- 2

no_spending  <- function() setNames(integer(length(DEPARTMENTS)), names(DEPARTMENTS))
average_team <- function() setNames(rep(AVERAGE_LEVEL, length(DEPARTMENTS)), names(DEPARTMENTS))
budget_cost  <- function(levels) sum(levels * (levels + 1) / 2)

team_levels <- function(state, nation = norm_code(state$roster$nation)) state$budgets[[nation]] %||% average_team()

# Levels above average (negative if below) of one department for these nations
support <- function(state, nations, department) {
  levels <- map_int(set_names(unique(nations)), \(n) as.integer(team_levels(state, n)[[department]]))
  setNames(levels[nations] - AVERAGE_LEVEL, nations)
}

# ---- Income ------------------------------------------------------------------

# Enough, with an average season, for an average team
federation_pay <- function(nations, nation) BASE_PAY + round(sum(nations$wc_spots[nations$nat == nation]) / 2)

# What a nation earned, by source. `goal_pay`: for goals it reached; `moved_up`: World Cup
# spots won for a new team.
season_income <- function(nations, nation, goal_pay = 0, medals = 0, globes = 0, moved_up = 0) {
  lines <- c(Federation = federation_pay(nations, nation), Goals = goal_pay, Medals = min(MAX_MEDAL_PAY, medals),
             Globes = min(MAX_GLOBE_PAY, globes), "World Cup spot" = SPOT_PAY * moved_up)
  lines[lines > 0]
}

# ---- Spending ----------------------------------------------------------------

budget_total <- function(state) sum(state$money$income)
budget_left  <- function(state) budget_total(state) - budget_cost(team_levels(state))

# Set one department to `level`; NULL if there isn't enough money
set_level <- function(state, department, level) {
  levels <- team_levels(state)
  levels[[department]] <- as.integer(clamp(level, 0, MAX_LEVEL))
  if (budget_cost(levels) > budget_total(state)) return(NULL)
  state$budgets[[norm_code(state$roster$nation)]] <- levels
  state
}

# Buy one level after another, each nation with its own preferences
rival_spending <- function(money) {
  levels <- no_spending()
  taste  <- rexp(length(levels)) + 0.5
  repeat {
    open <- which(levels < MAX_LEVEL & levels + 1 <= money)
    if (length(open) == 0) return(levels)
    pick <- open[sample.int(length(open), 1, prob = taste[open])]
    money <- money - levels[[pick]] - 1
    levels[[pick]] <- levels[[pick]] + 1L
  }
}

# Last year's levels, cut back where they are highest until the money is enough
affordable <- function(levels, money) {
  while (budget_cost(levels) > money) levels[[which.max(levels)]] <- max(levels) - 1L
  levels
}

# New budgets for everyone. `income`: named list of what each nation earned.
settle_budgets <- function(state, income) {
  nation  <- norm_code(state$roster$nation)
  before  <- team_levels(state)
  saved   <- state$money$saved %||% 0
  budgets <- map(income, \(lines) rival_spending(sum(lines)))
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
  state
}

# After a season. `goal_pay`: what the player's goals earned. Other nations' goals
# aren't followed, so they reach about a third of theirs.
season_budgets <- function(state, goal_pay, old_nations, new_nations) {
  medals <- medal_table(season_medals(state))
  globes <- season_globes(state)
  income <- map(set_names(unique(new_nations$nat)), function(n) {
    season_income(
      new_nations, n,
      goal_pay = if (n == norm_code(state$roster$nation)) goal_pay else GOAL_PAY * rbinom(1, 4, 1 / 3),
      medals   = sum(medals$total[medals$nation == n]),
      globes   = sum(globes$nation == n),
      moved_up = sum(new_nations$wc_spots > 0 & old_nations$wc_spots == 0 & new_nations$nat == n)
    )
  })
  settle_budgets(state, income)
}
