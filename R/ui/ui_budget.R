# The budget on the off-season screen: one row per department, one box per level
# with its price.

coins <- function(n, sign = FALSE) span(class = "coins", if (sign) paste0("+", n) else n)

# What a level does compared with an average team
level_effect <- function(department, level) {
  d       <- level - AVERAGE_LEVEL
  percent <- function(share) paste0(round(100 * abs(d) * share), "%")
  if (department == "skis") {
    secs <- round(abs(d) * SERVICE_GLIDE / 100 * 1500, 1)
    return(paste0(test_runs(level), if (test_runs(level) == 1) " ski test" else " ski tests", if (d != 0) paste0(", ", secs, " sec ", if (d > 0) "faster" else "slower", " over 10 km")))
  }
  if (department == "juniors") {
    return(paste0(camp_tests(level), " extra trial tests", if (d != 0) paste0(", juniors ", if (d > 0) "+" else "\u2212", JUNIOR_POINTS * abs(d))))
  }
  if (d == 0) return("Average")
  switch(department,
    medical = paste(percent(MEDICAL_RISK), if (d > 0) "less illness" else "more illness"),
    paste(percent(COACH_GAIN), if (d > 0) "more progress" else "less progress")
  )
}

budget_panel <- function(st) {
  levels <- team_levels(st)
  left   <- budget_left(st)
  div(
    class = "season-panel budget",
    div(class = "budget__top", span(class = "season-panel__title", "Budget"), span(class = "budget__left", coins(left), "left")),
    div(class = "budget__income", imap(st$money$income, \(n, from) span(from, coins(n)))),
    imap(DEPARTMENTS, function(name, key) {
      level <- levels[[key]]
      div(
        class = "budget__row",
        div(class = "budget__name", name, div(class = "budget__effect", level_effect(key, level))),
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
    })
  )
}
