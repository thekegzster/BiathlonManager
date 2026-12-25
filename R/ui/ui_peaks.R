# Preseason: the season week by week, with the team's form above it. The championships are
# always a peak, and the player picks one more venue.
peaks_panel <- function(st) {
  weeks  <- season_weeks(st)
  nation <- norm_code(st$roster$nation)
  # Teams without World Cup places go to the IBU Cup venues
  series <- if (any(map_int(c("M", "W"), \(g) nation_spots(nation, g, nation_pool(st))) > 0)) "World Cup" else "IBU Cup"
  stops  <- st$calendar$race_calendar |> filter(series %in% c(!!series, CHAMPS)) |>
    summarise(from = min(week), to = max(week), .by = c(series, round, venue, country)) |> arrange(from)
  curve  <- peak_curve(st, own_peak(st))
  x      <- 100 * (seq_len(weeks) - 0.5) / weeks
  points <- spline(c(0, x, 100), c(curve[1], curve, curve[weeks]), n = 120)
  season_panel(
    "Peak Form",
    div(
      class = "peaks", style = paste0("--weeks:", weeks),
      tags$svg(class = "peaks__curve", viewBox = "0 0 100 40", preserveAspectRatio = "none", `aria-hidden` = "true",
               tags$path(d = paste0("M", paste(round(points$x, 2), round(27 - 5.5 * points$y, 2), collapse = " L")))),
      pmap(stops, function(series, round, venue, country, from, to) {
        champs <- series == CHAMPS
        picked <- champs || identical(own_peak(st), as.integer(round))
        tags$button(
          type = "button", class = paste("peaks__stop", if (picked) "is-picked", if (champs) "is-champs"),
          style = sprintf("grid-column: %d / %d", from, to + 1L), disabled = if (champs) NA, `aria-pressed` = if (picked) "true" else "false",
          onclick = if (!champs) sprintf("Shiny.setInputValue('peak_pick', %d, {priority: 'event'})", as.integer(round)),
          HTML(flag_img(country, height = 14)), span(if (champs) champs_name(current_season(st)) else venue)
        )
      })
    )
  )
}
