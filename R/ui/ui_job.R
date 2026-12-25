# The player's job on screen: trust at HQ and after the season, the talks about a
# contract, and the trophy room.

trust_bar <- function(trust) {
  div(class = "trust-bar", role = "img", `aria-label` = paste("Trust", round(trust), "of 100"),
      span(class = paste0("is-", if (trust < TRUST_WARN) "low" else if (trust >= TRUST_STAR) "high" else "fine"), style = paste0("width:", round(trust), "%")))
}

# HQ: how the federation feels, and until when the contract runs
hq_job <- function(st, nation) {
  if (is.null(st$job)) return(NULL)
  trust <- trust_now(st)
  hq_section("Federation", hq_button("hq_job", "job", "hq-job",
    mood_face(trust), trust_bar(trust),
    span(class = "hq-job__until", if (on_warning(st)) span(class = "is-warning", "Final warning") else paste("Contract to", st$job$until))))
}

# ---- After the season --------------------------------------------------------

VERDICT_WORDS <- list(
  fired   = "We told you what we needed. It's over. Thank you for everything.",
  warning = "We can't go on like this. You have one more season.",
  high    = "We wouldn't want anyone else on that range.",
  fine    = "Good. Let's keep working.",
  low     = "We hoped for more. You know that."
)
verdict_text <- function(verdict, trust) {
  VERDICT_WORDS[[if (verdict != "fine") verdict else if (trust >= TRUST_STAR) "high" else if (trust >= 45) "fine" else "low"]]
}

federation_says <- function(st, trust, text) {
  div(class = "fed", div(class = "fed__flag", HTML(flag_img(norm_code(st$roster$nation), height = 34))),
      div(class = "fed__text", paste0("\u201c", text, "\u201d")), mood_face(trust))
}

# In the season review: what the federation says, and what made up its mind
trust_panel <- function(st) {
  trust <- trust_now(st, TRUE)
  lines <- arrange(trust_lines(st, TRUE), desc(change))
  season_panel("Federation",
    federation_says(st, trust, verdict_text(season_verdict(st), trust)),
    trust_bar(trust),
    div(class = "trust-lines", pmap(lines, function(label, change) {
      marks <- if (abs(change) >= 10) 3 else if (abs(change) >= 5) 2 else 1
      div(class = "trust-line", span(label),
          span(class = if (change > 0) "is-up" else "is-down", `aria-label` = if (change > 0) "Up" else "Down", strrep(if (change > 0) "\u25b2" else "\u25bc", marks)))
    })))
}

# ---- Talks -------------------------------------------------------------------

counted_seasons <- function(n) number_of(n, "season")

job_option <- function(value, picked, class, ...) {
  hq_button("job_pick", value, paste("job-option", class, if (identical(value, picked)) "is-picked"),
            role = "radio", `aria-checked` = if (identical(value, picked)) "true" else "false", ...)
}

# Another nation: what it says, who is there, and the terms
offer_card <- function(st, offer, picked) {
  nations <- nation_pool(st)
  best    <- athlete_pool(st) |> filter(nation == offer$nation) |>
    slice_max(overall_rating, n = 2, by = gender, with_ties = FALSE) |> arrange(gender, desc(overall_rating))
  spots   <- map_int(c("M", "W"), \(g) nation_spots(offer$nation, g, nations))
  job_option(paste0("go|", offer$nation), picked, "offer",
    div(class = "offer__top", HTML(flag_img(offer$nation, height = 40)), span(class = "offer__nation", offer$nation)),
    div(class = "offer__text", paste0("\u201c", offer$text, "\u201d")),
    div(class = "offer__team", pmap(select(best, fullName, overall_rating), function(fullName, overall_rating) {
      div(class = "offer__athlete", goal_picture(list(face = fullName)), span(class = "offer__name", fullName), overall_badge(st, fullName, overall_rating))
    })),
    div(class = "offer__terms",
        span(if (sum(spots) == 0) "IBU Cup" else "World Cup"),
        span(counted_seasons(offer$years)),
        coins(federation_pay(nations, offer$nation) + offer$extra)))
}

job_body <- function(st, picked) {
  talks <- st$job$talks
  trust <- st$job$trust
  terms <- stay_terms(st)
  text  <- switch(talks$asked %||% "", yes = "All right. You've earned it.", no = "There is no more. And we didn't like being asked.",
                  if (talks$verdict != "fine") VERDICT_WORDS[[talks$verdict]] else if (talks$ends) "Your contract is up. We'd like you to stay." else "They've been calling us about you. We hope you'll stay.")
  stay <- if (!is.null(terms)) div(class = "job__stay", role = "radiogroup",
    imap(terms, function(extra, years) {
      job_option(paste0("stay|", years), picked, "", span(class = "job-option__name", if (years == "0") "Stay" else counted_seasons(as.integer(years))),
                 if (years != "0" && extra > 0) coins(extra, sign = TRUE))
    }) |> unname(),
    if (talks$ends && talks$verdict == "fine" && is.null(talks$asked)) {
      tags$button(type = "button", class = "job-option is-ask", onclick = "Shiny.setInputValue('job_ask', Math.random(), {priority: 'event'})", "Ask for more")
    })
  div(class = "job",
      div(class = "season-panel", federation_says(st, trust, text), stay),
      if (nrow(talks$offers) > 0) div(class = "offers", role = "radiogroup", lapply(seq_len(nrow(talks$offers)), \(i) offer_card(st, talks$offers[i, ], picked))))
}

sign_label <- function(st, picked) {
  if (is.null(picked)) return("Sign \u2192")
  part <- strsplit(picked, "|", fixed = TRUE)[[1]]
  if (part[1] == "go") paste("Sign with", part[2], "\u2192") else if (part[2] == "0") "Stay \u2192" else "Sign \u2192"
}

# ---- Trophy room -------------------------------------------------------------

GLOBE_SHORT <- c(Overall = "Overall", Sprint = "Sprint", Pursuit = "Pursuit", Individual = "Individual", `Mass Start` = "Mass start", Relay = "Relay")

globe_svg <- function(big) {
  size <- if (big) 64 else 42
  tags$svg(class = "globe", viewBox = "0 0 40 52", width = size, height = size * 1.3, `aria-hidden` = "true",
           tags$path(class = "globe__foot", d = "M12 50 H28 L25 44 H15 Z M18 36 H22 L23 44 H17 Z"),
           tags$circle(class = "globe__ball", cx = 20, cy = 20, r = 17),
           tags$path(class = "globe__cut", d = "M20 3 V37 M3 20 H37 M8 8 Q20 16 32 8 M8 32 Q20 24 32 32 M20 3 Q8 20 20 37 M20 3 Q32 20 20 37"),
           tags$path(class = "globe__shine", d = "M9 14 Q12 7 19 6"))
}

trophy_room_ui <- function(st) {
  record <- career_record(st)
  total  <- function(what) sum(map_dbl(record, \(r) sum(r[[what]])))
  medals <- if (length(record)) reduce(map(record, "medals"), `+`) else c(0, 0, 0)
  globes <- bind_rows(map(record, \(r) mutate(r$globes, season = r$season)))
  if (nrow(globes)) globes <- arrange(globes, globe != "Overall", season)
  number <- function(n, label, ...) div(class = "tally", div(class = "tally__n", n, ...), div(class = "tally__label", label))

  div(
    class = "trophies",
    div(class = "trophies__top",
        div(class = "trophies__name", st$meta$player_name %||% "Manager"),
        number(total("wins"), if (total("wins") == 1) "Win" else "Wins"), number(total("podiums"), "Podiums"),
        lapply(1:3, \(i) number(medals[i], c("Gold", "Silver", "Bronze")[i], medal_dot(i)))),
    if (nrow(globes)) div(class = "shelf", pmap(select(globes, season, globe, gender, fullName, nation), function(season, globe, gender, fullName, nation) {
      div(class = paste("shelf__item", if (globe == "Overall") "is-big"), globe_svg(globe == "Overall"),
          div(class = "shelf__what", paste(GLOBE_SHORT[[globe]], season)), div(class = "shelf__who", if (is.na(fullName)) nation else short_name(fullName)))
    })),
    div(class = "trophies__cols",
        hq_section("Seasons", if (length(record)) lapply(rev(record), season_row) else div(class = "hq-none", "Your first season is ahead")),
        div(best_athletes(st, record), found_juniors(st)))
  )
}

# One season: where, how it went, and the best athlete
season_row <- function(r) {
  best <- if (NROW(r$athletes)) slice_min(r$athletes, place, n = 1, with_ties = FALSE)
  div(class = "past",
      HTML(flag_img(r$nation, height = 18)), span(class = "past__year", r$season),
      span(class = "past__best", if (NROW(best) && !is.na(best$place)) tagList(best$fullName, span(ordinal(best$place))) ),
      span(class = "past__medals", lapply(1:3, \(i) if (r$medals[i] > 0) span(medal_dot(i), r$medals[i]))),
      span(class = "past__wins", number_of(r$wins, "win")),
      span(class = "past__goals", if (!isTRUE(r$running) && r$goals[2] > 0) paste(r$goals[1], "/", r$goals[2], "goals")))
}

# The athletes who won most for the player
best_athletes <- function(st, record) {
  all <- bind_rows(map(record, "athletes"))
  if (nrow(all) == 0) return(NULL)
  best <- all |> summarise(wins = sum(wins), podiums = sum(podiums), .by = fullName) |>
    filter(podiums > 0) |> arrange(desc(wins), desc(podiums)) |> head(6)
  if (nrow(best) == 0) return(NULL)
  hq_section("Your Best", pmap(best, function(fullName, wins, podiums) {
    div(class = "legend", goal_picture(list(face = fullName)), span(class = "legend__name", fullName),
        span(class = "legend__n", if (wins > 0) paste0(number_of(wins, "win"), ", "), number_of(podiums, "podium")))
  }))
}

# Juniors the player discovered, and what became of them
found_juniors <- function(st) {
  if (NROW(st$found) == 0) return(NULL)
  now  <- athlete_pool(st)
  rows <- st$found |> mutate(overall = now$overall_rating[match(fullName, now$fullName)]) |>
    arrange(desc(coalesce(overall, 0))) |> head(10)
  hq_section("Discovered", pmap(select(rows, fullName, nation, season, overall), function(fullName, nation, season, overall) {
    div(class = "legend", HTML(flag_img(nation, height = 13)), span(class = "legend__name", fullName), span(class = "legend__n", season),
        if (is.na(overall)) span(class = "legend__n", "Stopped") else overall_badge(st, fullName, overall))
  }))
}
