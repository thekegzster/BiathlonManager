# The junior trial camp: one row per candidate, so they are easy to compare.

# Places at the last three junior championships; higher is better
places_line <- function(places) {
  y <- 6 + 28 * (places - 1) / 59
  x <- c(24, 48, 72)
  tags$svg(
    class = "camp-line", viewBox = "0 0 96 40", role = "img", `aria-label` = paste("Places", paste(places, collapse = ", ")),
    tags$polyline(points = paste(x, round(y, 1), sep = ",", collapse = " ")),
    lapply(1:3, \(i) tags$circle(cx = x[i], cy = round(y[i], 1), r = 2.5)),
    tags$text(x = 18, y = round(y[1], 1) + 4, `text-anchor` = "end", places[1]),
    tags$text(x = 78, y = round(y[3], 1) + 4, places[3])
  )
}

camp_row <- function(camp, junior, slowest, fastest) {
  name   <- junior$fullName
  runs   <- camp$runs[[name]]
  shots  <- camp$shots[[name]]
  picked <- name %in% camp$picked
  fresh  <- function(kind) if (identical(camp$new, "all") || identical(camp$new, paste(name, kind, sep = "|"))) "is-new"
  test   <- function(kind, label) {
    tags$button(type = "button", class = "camp-test", disabled = if (camp$left < 1) NA, `aria-label` = paste(label, "test for", name),
                `data-name` = name, onclick = sprintf("Shiny.setInputValue('camp_test', {name: this.dataset.name, kind: '%s'}, {priority: 'event'})", kind),
                label)
  }
  div(
    class = paste("camp-row", if (picked) "is-picked"),
    div(class = "camp-row__who", div(class = "junior__name", name), div(class = "camp-row__age", junior$age)),
    places_line(camp$places[[name]]),
    div(class = "camp-ski",
        div(class = "camp-ski__track", lapply(seq_along(runs), function(i) {
          span(class = paste("camp-ski__run", if (i == length(runs)) fresh("ski")),
               style = sprintf("left:%.1f%%", 100 * (slowest - runs[i]) / (slowest - fastest)))
        })),
        span(class = "camp-ski__time", sprintf("%d:%02d", round(min(runs)) %/% 60, round(min(runs)) %% 60))),
    test("ski", "Ski"),
    div(class = paste("camp-targets", fresh("shoot")),
        lapply(shots, \(s) target_svg(NULL, s$x, s$y, s$hits))),
    test("shoot", "Shoot"),
    tags$button(type = "button", class = "camp-sign", `aria-pressed` = if (picked) "true" else "false", `data-name` = name,
                onclick = "Shiny.setInputValue('camp_pick', this.dataset.name, {priority: 'event'})",
                if (picked) "\u2713 Signed" else "Sign")
  )
}

camp_body <- function(st) {
  camp   <- st$offseason$camp
  groups <- map(names(camp$spots)[camp$spots > 0], function(g) {
    juniors <- filter(camp$juniors, gender == g)
    times   <- unlist(camp$runs[juniors$fullName])
    gone    <- st$offseason$retired$fullName[st$offseason$retired$gender == g]
    div(
      class = "season-panel camp-group",
      div(class = "camp-group__top",
          span(class = "season-panel__title", if (g == "M") "Men" else "Women"),
          span(class = "camp-group__spots", `aria-label` = paste(length(picks_of(camp, g)), "of", camp$spots[[g]], "signed"),
               lapply(seq_len(camp$spots[[g]]), \(i) span(class = paste("camp-spot", if (i <= length(picks_of(camp, g))) "is-filled")))),
          if (length(gone)) span(class = "camp-group__gone", paste("Retired:", paste(gone, collapse = ", ")))),
      div(class = "camp-row camp-row--head", span(), span("Last winters"), span("Ski test"), span(),
          span(class = "camp-targets", span("Prone"), span("Standing")), span(), span()),
      lapply(seq_len(nrow(juniors)), \(i) camp_row(camp, juniors[i, ], max(times) + 3, min(times) - 3))
    )
  })
  div(
    class = "camp",
    div(class = "camp__top", span(class = "camp__title", "Junior Trials"),
        span(class = "ski-room__runs", `aria-label` = paste(camp$left, "extra tests left"),
             lapply(seq_len(camp$tests), \(i) span(class = paste("run-pip", if (i <= camp$left) "is-left"))))),
    groups
  )
}
