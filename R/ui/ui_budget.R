# The budget on the off-season screen: one row per department, one box per level
# with its price.

coins <- function(n, sign = FALSE) span(class = "coins", if (sign) paste0("+", n) else n)

# What a level does compared with an average team
level_effect <- function(department, level) {
  d       <- level - AVERAGE_LEVEL
  percent <- function(share) paste0(round(100 * abs(d) * share), "%")
  if (department == "juniors") {
    trips <- scout_trips(level)
    return(paste(trips, if (trips == 1) "scout trip" else "scout trips", "a week,", scout_tryouts(level), "tryouts a season"))
  }
  if (d == 0) return("Average")
  switch(department,
    medical = paste(percent(MEDICAL_RISK), if (d > 0) "less illness" else "more illness"),
    paste(percent(COACH_GAIN), if (d > 0) "more progress" else "less progress")
  )
}

# "21 men and 20 women"
squad_effect <- function(st, level) {
  places <- map_int(c("M", "W"), \(g) as.integer(team_limit(st, g, level)))
  paste("Up to", places[1], "men and", places[2], "women")
}

# One department: what it does and its levels to buy
budget_row <- function(st, key) {
  name  <- DEPARTMENTS[[key]]
  level <- team_levels(st)[[key]]
  left  <- budget_left(st)
  div(
    class = "budget__row",
    div(class = "budget__name", name, div(class = "budget__effect", if (key == "squad") squad_effect(st, level) else level_effect(key, level))),
    div(class = "budget__levels", lapply(seq_len(MAX_LEVEL), function(i) {
      bought <- i <= level
      price  <- sum(seq_len(i)) - sum(seq_len(level))
      tags$button(
        type = "button", class = paste("level", if (bought) "is-bought"), disabled = if (!bought && price > left) NA,
        `aria-label` = paste(name, "level", i, "for", i), `aria-pressed` = if (bought) "true" else "false",
        # Clicking the highest level again gives it back
        onclick = sprintf("Shiny.setInputValue('budget_level', {department: '%s', level: %d}, {priority: 'event'})", key, if (i == level) i - 1L else i),
        i
      )
    }))
  )
}

budget_panel <- function(st) {
  left   <- budget_left(st)
  div(
    class = "season-panel budget",
    div(class = "budget__top", span(class = "season-panel__title", "Budget"), span(class = "budget__left", coins(left), "left")),
    div(class = "budget__income", imap(st$money$income, \(n, from) span(from, coins(n)))),
    lapply(names(DEPARTMENTS), \(key) if (key %in% COACH_JOBS && !is.null(st$offseason$coaches)) coach_row(st, key) else budget_row(st, key))
  )
}
