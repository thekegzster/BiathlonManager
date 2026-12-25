# End of season: the review (globes, your season). Then the news and decisions of the preseason.

season_screen_ui <- function() {
  div(
    class = "mode-shell",
    div(class = "season-topbar", div(class = "bm-h1", textOutput("season_title", inline = TRUE)), uiOutput("season_next_btn")),
    div(class = "season-body", uiOutput("season_body"))
  )
}

season_panel <- function(title, ...) {
  div(class = "season-panel", div(class = "season-panel__title", title), ...)
}

# One line: flag, name, and something on the right
season_line <- function(nation, name, right, highlight = FALSE) {
  div(class = paste("season-line", if (highlight) "is-mine"),
      HTML(flag_img(nation, height = 14)), span(class = "season-line__name", name), span(class = "season-line__right", right))
}

# Who wants it, what, and how far it is. Without pay it is about how an athlete feels.
goal_line <- function(goal, class = NULL) {
  div(class = paste("goal", if (goal$done) "is-done" else if (goal$missed) "is-missed", if (isTRUE(goal$must)) "is-must", class),
      goal_picture(goal),
      div(class = "goal__text", div(class = "goal__from", goal$from), div(class = "goal__label", goal$label)),
      span(class = "goal__now", if (goal$done) span(`aria-label` = "Reached", "\u2713") else if (goal$missed) span(`aria-label` = "Missed", "\u2715") else goal$now),
      if (is.null(goal$pay)) mood_face(90) else if (goal$pay > 0) coins(goal$pay, sign = TRUE))
}

# On the page of an athlete who is unhappy: why, and what would help
unhappy_ui <- function(st, name) {
  goal <- detect(comeback_status(st), \(g) g$from == name)
  div(class = "ath-mood",
      div(class = "ath-mood__why", mood_face(get_mood(st, name)), div(lapply(mood_reasons(st, name), \(why) div(paste0("\u201c", why, "\u201d"))))),
      if (!is.null(goal)) goal_line(goal))
}

goal_picture <- function(goal) {
  photo <- if (!is.null(goal$face)) headshot_src(goal$face)
  if (!is.null(photo)) return(tags$img(class = "goal__picture", src = photo, alt = ""))
  if (!is.null(goal$face)) return(span(class = "goal__picture goal__initial", `aria-hidden` = "true", substr(goal$face, 1, 1)))
  span(class = "goal__picture", HTML(flag_img(goal$flag, height = 18)))
}

season_review_body <- function(st) {
  nation <- norm_code(st$roster$nation)
  globes <- season_globes(st)

  champion <- function(g) {
    w <- filter(globes, globe == "Overall", gender == g)
    if (nrow(w) == 0) return(NULL)
    photo <- headshot_src(w$fullName)
    div(class = paste("champion", if (w$nation == nation) "is-mine"),
        if (is.null(photo)) div(class = "champion__photo", HTML(flag_img(w$nation, height = 48)))
        else tags$img(class = "champion__photo", src = photo, alt = ""),
        div(class = "champion__title", if (g == "M") "Men's Overall" else "Women's Overall"),
        div(class = "champion__name", w$fullName),
        div(class = "champion__sub", HTML(flag_img(w$nation, height = 14)), paste(w$points, "pts")))
  }
  small <- filter(globes, globe != "Overall")
  lines <- pmap(small, function(globe, gender, fullName, nation, points) {
    label <- paste(switch(gender, M = "Men's", W = "Women's", ""), globe)
    season_line(nation, if (is.na(fullName)) nation else fullName, trimws(label), nation == norm_code(st$roster$nation))
  })

  cup <- nations_cup(st)
  if (NROW(cup)) lines <- c(lines, list(season_line(cup$nation[1], cup$nation[1], "Nations Cup", cup$nation[1] == nation)))

  finishes <- bind_rows(own_finishes(st, "World Cup"), own_finishes(st, "IBU Cup"), own_finishes(st, CHAMPS))
  medal    <- function(cls, label, n) {
    div(class = paste0("sp-medal sp-medal--", cls), div(class = "sp-medal__n", n), div(class = "sp-medal__lbl", label))
  }
  ranks    <- finishes[["rank"]]
  before   <- own_athletes(st)
  improved <- current_athletes(before, st) |>
    mutate(old = round(before$overall_rating), new = round(overall_rating)) |>
    filter(new > old, !is_unseen(st, fullName)) |>
    arrange(desc(overall_rating - before$overall_rating[match(fullName, before$fullName)])) |>
    head(4)

  div(
    class = "season-grid",
    season_panel("Crystal Globes", div(class = "champions", champion("M"), champion("W")), lines),
    div(
      if (!is.null(st$job)) trust_panel(st),
      if (!is.null(st$calendar$championships)) {
        season_panel(champs_name(current_season(st)), medal_table_ui(season_medals(st), nation, n = 5))
      },
      season_panel("Your Goals", lapply(goals_status(st), goal_line)),
      reached_panel(st),
      season_panel("Your Season", div(class = "sp-medals",
        medal("gold", "Gold", sum(ranks == 1)), medal("silver", "Silver", sum(ranks == 2)),
        medal("bronze", "Bronze", sum(ranks == 3)), medal("top10", "Top 10", sum(ranks <= 10)))),
      if (nrow(improved) > 0) season_panel("Most Improved", pmap(
        select(improved, fullName, nation, old, new),
        \(fullName, nation, old, new) season_line(nation, fullName, paste(old, "\u2192", new))))
    )
  )
}

# The decisions and news before a season, below the first event at HQ
preseason_ui <- function(st) {
  news  <- st$offseason
  goals <- tagList(
    season_panel("Goals", lapply(st$goals, \(g) goal_line(c(g, list(now = "", done = FALSE, missed = FALSE))))),
    challenges_panel(st)
  )
  # Saves from before budgets can already be in their off-season
  budget <- if (!is.null(st$money)) budget_panel(st)
  # A new career only has its budget to settle
  if (isTRUE(news$first)) return(div(class = "preseason", peaks_panel(st), div(class = "season-grid", div(budget), div(goals))))

  # Whose career will be remembered
  famed <- hall_of_fame(st)$fullName
  aged <- function(df) {
    if (nrow(df) == 0) return(div(class = "sp-no-results", "Nobody this year"))
    pmap(df, function(fullName, nation, age, overall_rating, ...) {
      season_line(nation, if (fullName %in% famed) tagList(fullName, span(class = "globe-chip", "Hall of Fame")) else fullName, paste0(if (is.na(age)) "" else paste0("age ", age, " \u00b7 "), round(overall_rating)))
    })
  }
  juniors <- pmap(news$juniors, function(fullName, nation, age, overall_rating, ski_rating, prone_rating, stand_rating) {
    div(class = "junior", div(class = "junior__name", fullName, if (!is.na(age)) span(class = "junior__age", age)),
        if (!is_unseen(st, fullName)) skill_chips(Ski = ski_rating, Prone = prone_rating, Stand = stand_rating), overall_badge(st, fullName, overall_rating))
  })

  moves <- pmap(news$moves %||% tibble(), function(nation, gender, up) {
    season_line(nation, paste(nation, if (gender == "M") "men" else "women"),
                span(class = if (up) "move is-up" else "move is-down", if (up) "\u2191 World Cup" else "\u2193 IBU Cup"),
                nation == norm_code(st$roster$nation))
  })

  div(
    class = "preseason", coach_news(st), peaks_panel(st), div(
    class = "season-grid",
    div(budget, season_panel("New Athletes", if (length(juniors)) juniors else div(class = "sp-no-results", "Nobody this year"))),
    div(
      goals,
      if (length(moves)) season_panel("World Cup Spots", moves),
      season_panel("Retired From Your Team", aged(select(news$retired, -any_of("gender")))),
      season_panel("Retired Stars", aged(head(news$stars, 8)))
    )
  ))
}
