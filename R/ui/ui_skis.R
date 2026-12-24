# Snow, stars, and the workshop at career HQ.

# Snow with its colour, which skis made for it share
snow_name  <- function(snow, label = snow) span(class = paste0("snow snow--", tolower(snow)), if (label == ANY_SNOW) "Any snow" else label)
snow_label <- function(skis, i) {
  tagList(snow_name(skis$snow[i]), span(class = "snow-temp", paste0(sub("-", "\u2212", skis$temp[i]), "\u00b0")))
}

# `was`: stars before a tune-up, so the new one stands out
star_row <- function(stars, was = stars) {
  span(class = "stars", role = "img", `aria-label` = paste(stars, "of", MAX_STARS, "stars"),
       lapply(seq_len(MAX_STARS), \(i) span(class = if (i > stars) "" else if (i > was) "is-new" else "is-on", "\u2605")))
}

ski_podiums <- function(n) if (n > 0) span(class = "ski-podiums", title = paste(n, if (n == 1) "podium" else "podiums"), medal_dot(1), n)

ski_tile <- function(ski, ...) {
  tagList(div(class = "ski-tile__top", span(class = "ski-tile__name", ski$name), ski_podiums(ski$podiums)),
          div(class = "ski-tile__row", star_row(ski$stars), snow_name(ski$snow)), ...)
}

workshop_card <- function(card, fleet, i, chosen) {
  open <- identical(chosen, i)
  ski  <- function(stars = card$ski$stars) {
    tagList(div(class = "ski-tile__name", card$ski$name), div(class = "ski-tile__row", star_row(stars, card$ski$stars), snow_name(card$ski$snow)))
  }
  kind <- c(tune = "Tune-up", new = "New skis", crate = "Mystery crate", night = "Night shift")[[card$kind]]
  tags$button(
    type = "button", class = paste("ski-card", paste0("is-", card$kind), if (open) "is-chosen" else if (!is.null(chosen)) "is-gone"),
    disabled = if (!is.null(chosen)) NA,
    onclick = sprintf("Shiny.setInputValue('workshop_card', %d, {priority: 'event'})", i),
    div(class = "ski-card__kind", kind),
    switch(card$kind,
      tune  = ski(card$ski$stars + 1L),
      new   = ski(),
      # What is in the crate only shows once it's open
      crate = if (open) div(class = "ski-card__inside", ski()) else div(class = "ski-card__crate", "?"),
      night = tagList(div(class = "ski-tile__name", "All skis"),
                      div(class = "ski-tile__row", span(class = "stars", span(class = "is-new", "+\u2605")), span(class = "ski-card__note", "This week")))
    ),
    if (card$kind == "new" && is.null(chosen) && !is.null(pair_out(fleet))) div(class = "ski-card__note", paste("Replaces", fleet$name[pair_out(fleet)]))
  )
}

hq_workshop <- function(st) {
  shop <- st$workshop
  if (is.null(shop$cards)) return(NULL)
  tags$section(
    class = "hq-workshop",
    div(
      class = "hq-workshop__pick",
      tags$h2("Ski workshop", if (is.null(shop$chosen)) span(class = "hq-workshop__hint", "Pick one")),
      div(class = "ski-cards", lapply(seq_along(shop$cards), \(i) workshop_card(shop$cards[[i]], shop$fleet, i, shop$chosen)))
    ),
    div(
      class = "hq-workshop__fleet",
      tags$h2("Your skis"),
      div(class = "ski-rack", lapply(seq_len(nrow(shop$fleet)), \(i) div(class = "ski-tile", ski_tile(shop$fleet[i, ]))))
    )
  )
}
