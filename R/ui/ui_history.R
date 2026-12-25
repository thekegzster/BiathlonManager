# Past seasons and this season's objectives on an athlete's page.

history_ui <- function(st, name) {
  rows <- career_history(st, name)
  if (nrow(rows) == 0) return(NULL)
  text <- function(x) if (length(x) == 0 || is.na(x)) "" else x
  all  <- function(column) if (column %in% names(rows)) rows[[column]] else rep(NA, nrow(rows))
  cell <- function(x, class = "") tags$td(class = class, x)
  # A series without a start stays empty
  series <- function(i, prefix) {
    value <- \(x) all(paste0(prefix, x))[i]
    if (is.na(value("starts")) || value("starts") == 0) return(tagList(cell("", "is-first"), rep(list(cell("")), 5)))
    tagList(cell(if (is.na(value("place"))) "\u2013" else ordinal(value("place")), paste("is-first is-place", if (value("place") %in% 1:10) "is-top")),
            cell(if (is.na(value("points"))) if (is.na(value("place"))) 0 else "" else value("points"), if (is.na(value("points")) || value("points") == 0) "is-zero"),
            cell(value("starts")), lapply(c("wins", "podiums", "top10"), \(x) cell(value(x), if (value(x) %in% 0) "is-zero")))
  }
  ibu <- any(coalesce(all("ibu_starts"), 0) > 0)
  wc  <- any(coalesce(all("wc_starts"), 0) > 0) || !ibu
  columns <- function() tagList(tags$th(class = "is-first", "Overall"), lapply(c("Points", "Starts", "Wins", "Podiums", "Top 10"), tags$th))
  div(class = "ath-history",
      div(class = "bm-ath-season__title", "Past Seasons"),
      div(class = "ath-history__wrap", tags$table(
        tags$thead(
          tags$tr(tags$th(), tags$th(colspan = 3, "Ratings"), if (wc) tags$th(class = "is-first", colspan = 6, "World Cup"), if (ibu) tags$th(class = "is-first", colspan = 6, "IBU Cup"),
                  tags$th(class = "is-first", colspan = 2, "Shooting"), tags$th(class = "is-first", "Medals")),
          tags$tr(tags$th("Season"), lapply(c("", "Ski", "Shoot"), tags$th), if (wc) columns(), if (ibu) columns(), tags$th(class = "is-first", "Prone"), tags$th("Standing"), tags$th(class = "is-first"))),
        tags$tbody(lapply(seq_len(nrow(rows)), function(i) {
          medals <- c(all("gold")[i], all("silver")[i], all("bronze")[i])
          tags$tr(cell(rows$season[i], "is-year"), cell(if (!is.na(all("overall")[i])) rating_badge(rows$overall[i])), cell(if (!is.na(all("ski")[i])) rating_badge(rows$ski[i])), cell(if (!is.na(all("shooting")[i])) rating_badge(rows$shooting[i])),
                  if (wc) series(i, "wc_"), if (ibu) series(i, "ibu_"),
                  cell(if (is.na(all("prone")[i])) "" else percent_text(rows$prone[i]), "is-first"), cell(if (is.na(all("stand")[i])) "" else percent_text(rows$stand[i])),
                  cell(lapply(1:3, \(m) if (coalesce(medals[m], 0) > 0) span(class = "ath-history__medal", medal_dot(m), if (medals[m] > 1) medals[m])), "is-first"))
        }))
      ))
  )
}

# An athlete's three objectives
objectives_ui <- function(st, name) {
  goals <- objectives_status(st, name)
  if (length(goals) == 0) return(NULL)
  div(class = "ath-objectives", div(class = "bm-ath-season__title", "Objectives"), lapply(goals, objective_line))
}
objective_line <- function(goal, who = FALSE) {
  div(class = paste("objective", paste0("is-", goal$level), if (goal$done) "is-done"),
      if (who) goal_picture(goal),
      div(class = "goal__text", if (who) div(class = "goal__from", goal$from), div(class = "goal__label", goal$label)),
      span(class = "goal__now", if (goal$done) span(`aria-label` = "Reached", "\u2713") else goal$now),
      if (goal$pay > 0) coins(goal$pay, sign = TRUE))
}

# Before the season: the challenges of the World Cup team, or of the best there are
challenges_panel <- function(st) {
  team  <- own_athletes(st) |> arrange(!fullName %in% squad_of(st, "wc"), desc(overall_rating))
  goals <- compact(map(team$fullName, \(n) detect(st$objectives[[n]], \(g) g$level == "challenge")))
  if (length(goals) == 0) return(NULL)
  season_panel("Challenges", lapply(head(goals, max(6, length(squad_of(st, "wc")))), \(g) objective_line(c(g, list(now = "", done = FALSE)), who = TRUE)))
}

# After the season: the challenges that were met
reached_panel <- function(st) {
  met <- keep(unlist(unname(settle_objectives(st, final = TRUE)$objectives), FALSE), \(g) g$level == "challenge" && isTRUE(g$given))
  if (length(met)) season_panel("Challenges Met", lapply(met, \(g) objective_line(c(g, list(now = "", done = TRUE)), who = TRUE)))
}
