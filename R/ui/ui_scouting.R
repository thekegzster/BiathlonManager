# The Scouting tab: a map of the country, what the scouts saw, and the shortlist.

career_scouting_ui <- function() {
  div(class = "scout",
      div(uiOutput("scout_map"), uiOutput("scout_list")),
      uiOutput("scout_panel", class = "scout-panel"))
}

# `note`: shown when hovering over the label
pips <- function(left, all, label, note = NULL) {
  span(class = "scout-pips", if (is.null(note)) label else span(class = "has-note", tabindex = 0, label, span(class = "note", role = "tooltip", note)), span(class = "scout-pips__row", `aria-label` = paste(left, "of", all, "left"),
                                         lapply(seq_len(max(left, all)), \(i) span(class = paste("pip", if (i <= left) "is-left")))))
}

# "+0:42", or the full time without `plus`
clock <- function(seconds, plus = TRUE) {
  s <- round(seconds)
  paste0(if (plus) "+", s %/% 60, ":", sprintf("%02d", s %% 60))
}

scout_map_ui <- function(st, selected) {
  s       <- st$scouting
  regions <- region_map(norm_code(st$roster$nation))
  visits  <- table(factor(map_chr(keep(s$races, \(r) r$season == s$season), "region"), regions$region))
  click   <- "Shiny.setInputValue('scout_region', this.dataset.region, {priority: 'event'})"
  size    <- max(regions$width[1], regions$height[1]) / 420
  # Long names stay inside the map
  label_x <- function(i) {
    half <- min(nchar(regions$region[i]) * 4.8, regions$width[1] / 2)
    clamp(regions$x[i], half, regions$width[1] - half)
  }
  tagList(
    coach_strip(st, "juniors"),
    div(class = "scout__top", pips(s$trips, scout_trips(st), "Trips"), pips(s$tryouts, scout_tryouts(st), "Tryouts", "For the whole season")),
    tags$svg(
      class = "scout-map", viewBox = sprintf("-16 -16 %.0f %.0f", regions$width[1] + 32, regions$height[1] + 32), role = "group", `aria-label` = "Regions",
      lapply(order(regions$region %in% selected), \(i) tags$path(
        class = paste("region", if (regions$region[i] %in% selected) "is-selected", paste0("is-known-", min(3, visits[[i]]))),
        d = regions$path[i], tabindex = 0, role = "button", `data-region` = regions$region[i], onclick = click,
        onkeydown = "if (event.key === 'Enter') this.onclick()", `aria-label` = regions$region[i], tags$title(regions$region[i])
      )),
      lapply(which(regions$region %in% names(s$events)), \(i) {
        seen <- !is.null(race_seen(s, regions$region[i]))
        tags$g(class = paste("region-race", if (seen) "is-seen"), transform = sprintf("translate(%.1f %.1f) scale(%.2f)", regions$x[i], regions$y[i], size),
               tags$circle(r = 11), if (seen) tags$path(d = "M-5 0 L-1.5 4 L5.5 -4") else tags$circle(class = "region-race__dot", r = 4))
      }),
      lapply(which(regions$region %in% selected), \(i) tags$text(x = label_x(i), y = regions$y[i] + 28 * size, `text-anchor` = "middle", regions$region[i]))
    )
  )
}

star_button <- function(s, name) {
  on <- name %in% s$starred
  hq_button("scout_star", name, paste("scout-star", if (on) "is-on"), `aria-label` = paste("Shortlist", name), `aria-pressed` = if (on) "true" else "false",
            if (on) "\u2605" else "\u2606")
}

# Results of one local race for one gender
race_sheet <- function(s, race, g) {
  rows <- filter(race$results, gender == g)
  if (nrow(rows) == 0) return(NULL)
  tagList(
    div(class = "sheet__row sheet__row--head", span(), span(), span(if (g == "M") "Men" else "Women"), span("Time"), span("Ski"), span("Misses"), span("Range")),
    pmap(select(rows, rank, fullName, age, time, behind, ski, ski_behind, misses_p, misses_s, range), function(rank, fullName, age, time, behind, ski, ski_behind, misses_p, misses_s, range) {
      around <- fullName %in% s$prospects$fullName
      div(class = "sheet__row",
          span(class = "sheet__place", rank),
          if (around) star_button(s, fullName) else span(),
          if (around) hq_button("scout_prospect", fullName, "sheet__name", fullName, span(age)) else span(class = "sheet__name is-gone", fullName),
          span(if (rank == 1) clock(time, FALSE) else clock(behind)),
          span(class = if (ski_behind == 0) "is-best", if (ski_behind == 0) clock(ski, FALSE) else clock(ski_behind)),
          span(paste0(misses_p, "+", misses_s)),
          span(clock(range, FALSE)))
    })
  )
}

region_panel <- function(st, region, shown) {
  s      <- st$scouting
  races  <- rev(keep(s$races, \(r) r$region == region))
  now    <- race_seen(s, region)
  here   <- region %in% names(s$events)
  race   <- if (length(races)) races[[clamp(shown, 1, length(races))]]
  tagList(
    div(class = "scout-panel__top",
        tags$h2(region),
        if (here && is.null(now)) span(class = "scout-wind", s$events[[region]]),
        if (here && is.null(now)) hq_button("scout_go", region, "scout-go", disabled = if (s$trips < 1) NA, if (s$trips < 1) "No trips left this week" else "Watch this race")
        else if (is.null(now)) span(class = "scout-wind", "No race this week")),
    if (length(races) > 1) div(class = "scout-weeks", lapply(seq_along(races), \(i) {
      r <- races[[i]]
      hq_button("scout_race", i, paste("scout-week", if (identical(r, race)) "is-on"), paste0(if (r$season != s$season) paste0(r$season, " "), "Week ", r$week))
    })),
    if (!is.null(race)) div(class = "sheet",
      div(class = "sheet__title", paste0(if (race$season != s$season) paste0(race$season, ", "), "Week ", race$week, ", ", tolower(race$wind))),
      race_sheet(s, race, "M"), race_sheet(s, race, "W"))
  )
}

# How a prospect did in every race seen, latest first
places_seen <- function(results, name) {
  own <- results[results$fullName == name, ]
  span(class = "scout-places", lapply(rev(seq_len(min(6, nrow(own)))), \(i) {
    span(class = paste("scout-place", if (own$rank[i] <= 3) "is-top"), title = paste0(own$race[i], if (!is.na(own$week[i])) paste(", week", own$week[i])), own$rank[i])
  }))
}

tryout_card <- function(test, name) {
  div(class = "tryout",
      div(class = "tryout__row tryout__row--head", span("Tryout"), span(paste(TRYOUT_KM, "km")), span("Prone"), span("Standing")),
      pmap(test$result, function(fullName, mine, ski, prone, stand) {
        div(class = paste("tryout__row", if (!mine) "is-prospect"), span(fullName), span(clock(ski, FALSE)), span(paste0(prone, "/10")), span(paste0(stand, "/10")))
      }))
}

# Everything known about one prospect
prospect_panel <- function(st, name, back = TRUE) {
  s       <- st$scouting
  a       <- s$prospects[s$prospects$fullName == name, ]
  results <- filter(seen_results(s), fullName == name)
  tagList(
    if (back) div(class = "scout-panel__top", hq_button("scout_back", "1", "scout-back", `aria-label` = "Back", "\u2190"),
        tags$h2(name, span(class = "scout-age", a$age)), star_button(s, name)),
    div(class = "scout-potential", span("Potential"), potential_badge(st, a)),
    div(class = "scout-panel__sub", if (back) hq_button("scout_region", a$region, "scout-link", a$region),
        hq_button("scout_tryout", name, "scout-go", disabled = if (s$tryouts < 1) NA, if (s$tryouts < 1) "No tryouts left" else "Invite to a tryout")),
    lapply(rev(s$tests[[name]]), tryout_card, name = name),
    if (nrow(results) > 0) div(class = "sheet sheet--own",
      div(class = "sheet__row sheet__row--head", span(), span("Race"), span("Behind"), span("Ski"), span("Misses"), span("Range")),
      pmap(select(results, rank, starters, race, week, season, behind, ski_behind, misses_p, misses_s, range), function(rank, starters, race, week, season, behind, ski_behind, misses_p, misses_s, range) {
        when <- paste0(if (race == NATIONAL_FINAL) race else paste("Week", week), if (season != current_season(st)) paste0(", ", season))
        div(class = "sheet__row", span(class = "sheet__place", rank, tags$small(paste0("/", starters))), span(when), span(if (rank == 1) "\u2013" else clock(behind)), span(if (ski_behind == 0) "Best" else clock(ski_behind)),
            span(paste0(misses_p, "+", misses_s)), span(clock(range, FALSE)))
      }))
  )
}

# A cross-country skier who wonders about biathlon
skier_ui <- function(st) {
  s <- st$scouting
  k <- s$skier
  if (is.null(k)) return(NULL)
  name <- k$athlete$fullName
  hq_section("From Cross-Country", class = "xc",
    div(class = "xc__who", span(class = "sheet__name", name, span(k$athlete$age)),
        if (is.null(k$answer)) div(class = "xc__do",
          hq_button("scout_tryout", name, "day-btn", disabled = if (s$tryouts < 1) NA, "Tryout"),
          hq_button("skier_ask", "1", "day-btn", "Ask to join"))
        else span(class = "scout-short__region", if (k$answer == "yes") "Joined your team" else "Said no")),
    if (is.null(k$answer) && k$tried) div(class = "scout-potential", span("Potential"), potential_badge(st, k$athlete)),
    div(class = "xc__quote", paste0("\u201c", k$reply %||% k$quote, "\u201d")),
    lapply(rev(s$tests[[name]]), tryout_card, name = name))
}

shortlist_ui <- function(st) {
  s <- st$scouting
  if (length(s$starred) == 0) return(NULL)
  results <- seen_results(s)
  rows    <- s$prospects[match(s$starred, s$prospects$fullName), ] |> filter(!is.na(fullName)) |> arrange(gender)
  hq_section("Shortlist", pmap(select(rows, fullName, age, region), function(fullName, age, region) {
    div(class = "scout-short", star_button(s, fullName), hq_button("scout_prospect", fullName, "sheet__name", fullName, span(age)),
        span(class = "scout-short__region", region), places_seen(results, fullName),
        potential_badge(st, s$prospects[s$prospects$fullName == fullName, ]))
  }))
}
