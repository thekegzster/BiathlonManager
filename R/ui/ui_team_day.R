# Team day, after the season: who stays, who goes and who is new.

leaving_card <- function(st, a) {
  answered <- !is.na(a$answer)
  stays    <- a$answer %in% names(OFFERS)
  person   <- own_athletes(st) |> filter(fullName == a$fullName)
  text     <- if (!answered) a$quote else if (stays) OFFERS[[a$answer]]$yes else if (a$answer == "go") "Thank you for all of it. I'll miss the snow." else "Thank you. But I've made up my mind."
  div(
    class = paste("hq-moment leaving", if (answered) "is-answered"),
    goal_picture(list(face = a$fullName)),
    div(class = "hq-moment__talk",
        div(class = "hq-moment__who", span(class = "hq-moment__name", a$fullName), span(class = "leaving__age", person$age), overall_badge(st, a$fullName, person$overall_rating), mood_face(get_mood(st, a$fullName))),
        div(class = "hq-moment__text", paste0("\u201c", text, "\u201d"))),
    if (answered) div(class = "hq-moment__answer", if (stays) "Stays" else "Stops")
    else div(class = "hq-moment__options", imap(OFFERS, \(offer, key) {
      tags$button(type = "button", class = "hq-moment__option", `data-name` = a$fullName, disabled = if (key == "pay" && !can_pay(st)) NA,
                  onclick = sprintf("Shiny.setInputValue('team_offer', {name: this.dataset.name, offer: '%s'}, {priority: 'event'})", key),
                  offer$label, if (key == "pay") coins(OFFER_PAY))
    }) |> unname(), tags$button(type = "button", class = "hq-moment__option leaving__go", `data-name` = a$fullName,
                                onclick = "Shiny.setInputValue('team_offer', {name: this.dataset.name, offer: 'go'}, {priority: 'event'})", "Let them go"))
  )
}

# An athlete of another team who would rather race for the player's nation
guest_card <- function(st) {
  guest <- st$offseason$team$guest
  if (is.null(guest)) return(NULL)
  a <- guest$athlete
  div(
    class = paste("hq-moment leaving", if (!is.null(guest$answer)) "is-answered"),
    goal_picture(list(face = a$fullName)),
    div(class = "hq-moment__talk",
        div(class = "hq-moment__who", HTML(flag_img(a$nation, height = 14)), HTML(flag_img(norm_code(st$roster$nation), height = 14)),
            span(class = "hq-moment__name", a$fullName), if (!is.na(a$age)) span(class = "leaving__age", a$age), rating_badge(a$overall_rating)),
        div(class = "hq-moment__text", paste0("\u201c", guest$quote, "\u201d")),
        skill_chips(Ski = a$ski_rating, Prone = a$prone_rating, Stand = a$stand_rating)),
    if (!is.null(guest$answer)) div(class = "hq-moment__answer", if (guest$answer == "yes") "Joins your team" else "Turned down")
    else div(class = "hq-moment__options", hq_button("team_guest", "yes", "hq-moment__option", "Welcome"), hq_button("team_guest", "no", "hq-moment__option", "No, thanks"))
  )
}

places_ui <- function(squads, places, limit) {
  size <- length(unlist(squads))
  div(class = "mt-places", div(class = paste("mt-place mt-place--team", if (size > limit) "is-over"), span("Team"), span(class = "mt-place__n", paste(size, "/", limit))), unname(imap(SQUADS, function(title, key) {
    n <- length(squads[[key]])
    div(class = paste0("mt-place mt-place--", key, if (n > places[[key]]) " is-over"), span(title), span(class = "mt-place__n", if (is.finite(places[[key]])) paste(n, "/", places[[key]]) else n))
  })))
}

team_day_body <- function(st, g, open) {
  team    <- st$offseason$team
  s       <- st$scouting
  own     <- filter(own_athletes(st), gender == g) |> arrange(desc(known_rating(st, fullName, overall_rating)))
  undecided <- filter(team$leaving, is.na(answer))$fullName
  stops   <- filter(team$leaving, answer %in% c("no", "go"))$fullName
  results <- seen_results(s)
  known   <- filter(s$prospects, gender == g, fullName %in% c(results$fullName, names(s$tests)))
  # The shortlist first, then by how they usually finished
  usual   <- map_dbl(known$fullName, \(n) mean((results$rank / results$starters)[results$fullName == n]))
  known   <- known[order(!known$fullName %in% s$starred, usual), ]

  own_row <- function(a) {
    gone <- a$fullName %in% team$released
    div(class = paste("day-row", if (gone || a$fullName %in% stops) "is-gone"),
        overall_badge(st, a$fullName, a$overall_rating), span(class = "day-row__name", a$fullName, span(class = "scout-age", a$age)), potential_badge(st, a),
        if (a$fullName %in% stops) span(class = "day-row__note", "Stops")
        else if (a$fullName %in% undecided) span(class = "day-row__note", "Undecided")
        else hq_button("team_release", a$fullName, "day-btn", `aria-pressed` = if (gone) "true" else "false", if (gone) "Keep" else "Let go"))
  }
  prospect_row <- function(a) {
    signed <- a$fullName %in% team$signed
    tagList(
      div(class = paste("day-row", if (signed) "is-signed"),
          star_button(s, a$fullName),
          hq_button("team_prospect", a$fullName, "sheet__name day-row__name", `aria-expanded` = if (a$fullName %in% open) "true" else "false", a$fullName, span(a$age)),
          places_seen(results, a$fullName), potential_badge(st, a),
          hq_button("team_sign", a$fullName, "day-btn", `aria-pressed` = if (signed) "true" else "false", if (signed) "\u2713 Signed" else "Sign")),
      if (a$fullName %in% open) div(class = "day-more", prospect_panel(st, a$fullName, back = FALSE))
    )
  }

  div(
    class = "team-day",
    guest_card(st),
    lapply(seq_len(nrow(team$leaving)), \(i) leaving_card(st, team$leaving[i, ])),
    div(class = "team-day__bar",
        div(class = "day-tabs", role = "tablist", lapply(c("M", "W"), function(x) {
          over <- !team_fits(st, x, next_squads(st, x))
          hq_button("team_gender", x, paste("day-tab", if (x == g) "is-on", if (over) "is-over"), role = "tab", `aria-selected` = if (x == g) "true" else "false", if (x == "M") "Men" else "Women")
        })),
        places_ui(next_squads(st, g), own_places_in(st, g), team_limit(st, g)),
        if (!is.null(st$money)) div(class = "team-day__money", budget_row(st, "squad"), span(class = "budget__left", coins(budget_left(st)), "left"))),
    div(class = "team-day__cols",
        div(class = "season-panel",
            div(class = "team-day__head", span(class = "season-panel__title", "Your Team"), span(class = "day-head", "Potential")),
            lapply(seq_len(nrow(own)), \(i) own_row(own[i, ]))),
        div(class = "season-panel",
            div(class = "team-day__head", span(class = "season-panel__title", "Prospects"), pips(s$tryouts, scout_tryouts(st), "Tryouts")),
            if (nrow(known)) div(class = "day-row day-row--head", span(class = "day-row__name"), span("Potential"), span(class = "day-btn")),
            lapply(seq_len(nrow(known)), \(i) prospect_row(known[i, ]))))
  )
}
