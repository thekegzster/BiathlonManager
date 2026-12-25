# The forecast before a sprint or individual, and who starts when.

snow_flake <- function(level) {
  if (level == 0) return(NULL)
  span(class = "snow", role = "img", `aria-label` = snow_word(level), lapply(seq_len(level), \(i) {
    tags$svg(viewBox = "0 0 20 20", tags$path(d = "M10 1 V19 M2.2 5.5 L17.8 14.5 M17.8 5.5 L2.2 14.5 M7.5 2.5 L10 5 L12.5 2.5 M7.5 17.5 L10 15 L12.5 17.5"))
  }), span(snow_word(level)))
}

forecast_ui <- function(weather, groups) {
  says <- weather$says
  div(class = "forecast", role = "group", `aria-label` = "Forecast and start groups",
    lapply(1:3, function(g) {
      div(class = "forecast__part",
        div(class = "forecast__top", span(class = "forecast__name", START_GROUPS[g]), wind_flag(says$wind[g]), snow_flake(says$snow[g]),
            if (!says$sure && g == 3) span(class = "forecast__unsure", "Uncertain")),
        div(class = "forecast__who", lapply(names(groups)[groups == g], function(name) {
          move <- function(to, sign, label) tags$button(
            type = "button", class = "starter__move", disabled = if (to < 1 || to > 3) NA, `aria-label` = paste(name, label), `data-name` = name,
            onclick = sprintf("Shiny.setInputValue('start_group', {name: this.dataset.name, group: %d}, {priority: 'event'})", to), sign)
          div(class = "starter", move(g - 1L, "\u2039", "earlier"), span(name), move(g + 1L, "\u203a", "later"))
        })))
    }))
}
