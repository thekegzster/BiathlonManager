# Before the season: when the best athletes of the team should peak.

peak_row <- function(st, name, rating) {
  plan <- st$peaks[[name]]
  curve <- if (is.null(plan)) rep(0, season_weeks(st)) else peak_curve(st, plan)
  x     <- seq(2, 78, length.out = length(curve))
  div(class = "peak", role = "group", `aria-label` = name,
      rating_badge(rating), span(class = "peak__name", name),
      tags$svg(class = paste("peak__curve", if (!is.null(plan)) "is-set"), viewBox = "0 0 80 26", `aria-hidden` = "true",
               tags$path(d = paste0("M", paste(round(x, 1), round(20 - 4.2 * curve, 1), collapse = " L")))),
      div(class = "peak__plans", lapply(names(PEAKS), function(p) {
        tags$button(type = "button", class = paste("peak__plan", if (identical(plan, p)) "is-picked"), `aria-pressed` = if (identical(plan, p)) "true" else "false",
                    `data-name` = name, onclick = sprintf("Shiny.setInputValue('peak_pick', {name: this.dataset.name, plan: '%s'}, {priority: 'event'})", p),
                    peak_label(st, p))
      })))
}

peaks_panel <- function(st) {
  team <- peak_team(st)
  if (nrow(team) == 0) return(NULL)
  season_panel("Peak Form", pmap(select(team, name = fullName, rating = overall_rating), \(name, rating) peak_row(st, name, rating)))
}
