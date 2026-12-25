# The cards on My Team, and the quick look at an athlete.

# "J. Dale-Skjevdal", or "I. L. Tandrevold" when that is still long
with_initials <- function(name) {
  parts <- strsplit(name, " ", fixed = TRUE)[[1]]
  start <- function(x) paste0(substr(x, 1, 1), ".")
  short <- paste(c(start(parts[1]), parts[-1]), collapse = " ")
  if (nchar(short) > 14) paste(c(start(head(parts, -1)), tail(parts, 1)), collapse = " ") else short
}

# A long name comes with a short one for narrow cards; the CSS shows one of them
card_name <- function(name) {
  if (nchar(name) <= 14 || !grepl(" ", name, fixed = TRUE)) return(name)
  tagList(span(class = "name-full", name), span(class = "name-short", with_initials(name)))
}

# Someone ill or injured has that across the card
athlete_card <- function(st, row) {
  setback <- row$setback[[1]]
  open    <- "Shiny.setInputValue('mt_athlete', this.dataset.name, {priority: 'event'})"
  div(class = "mt-card", `data-name` = row$fullName, tabindex = 0, role = "link", `aria-label` = row$fullName, onclick = open,
      onkeydown = "if (event.key === 'Enter' && event.target === this) this.onclick()",
      div(class = "mt-card__top",
          overall_badge(st, row$fullName, row$overall_rating),
          div(class = "mt-card__name", card_name(row$fullName)),
          span(class = "peek-btn", `data-name` = row$fullName, tabindex = 0, role = "button", `aria-label` = paste("Quick look at", row$fullName),
               onclick = "event.stopPropagation()", "i"),
          mood_face(row$mood)),
      if (!is.null(setback)) div(class = paste0("mt-ill mt-ill--", setback$level), span(setback$name), span(paste(setback$weeks, if (setback$weeks == 1) "week" else "weeks"))))
}

# `a`: one row of current_athletes()
athlete_peek <- function(st, a) {
  photo  <- headshot_src(a$fullName)
  season <- season_stats(st, a)
  key    <- tolower(a$gender)
  tables <- list(`World Cup` = st$standings[[paste0("world_cup_", key)]], `IBU Cup` = st$standings[[paste0("ibu_cup_", key)]], `Junior Cup` = junior_standings(st, a$gender))
  ranks  <- compact(imap(tables, function(table, series) {
    mine <- table[table$fullName == a$fullName, ]
    if (NROW(mine) == 1) div(class = "peek__rank", span(series), span(class = "peek__pts", paste(mine$points, "pts")), tags$b(ordinal(mine$rank)))
  }))
  fact <- function(label, value) div(span(label), tags$b(value))
  div(class = "peek__card", `data-name` = a$fullName,
      div(class = "peek__head",
          if (is.null(photo)) div(class = "peek__photo", substr(a$fullName, 1, 1)) else tags$img(class = "peek__photo", src = photo, alt = ""),
          div(div(class = "peek__name", a$fullName),
              div(class = "peek__from", HTML(flag_img(a$nation, height = 14)), a$nation, if (!is.na(a$age)) span(paste("Age", a$age))),
              setback_chip(a$setback[[1]])),
          overall_badge(st, a$fullName, a$overall_rating)),
      div(class = "peek__ranks", if (length(ranks)) unname(ranks) else div(class = "peek__rank", span("Ranking"), tags$b("\u2013"))),
      skill_ratings(a, known = !is_unseen(st, a$fullName)),
      div(class = "peek__rank peek__potential", span("Potential"), potential_badge(st, a)),
      div(class = "peek__facts", fact("Prone hits", percent_text(season$prone)), fact("Standing hits", percent_text(season$stand)), fact("Energy", round(a$energy))),
      div(class = "peek__goal", lapply(keep(objectives_status(st, a$fullName), \(g) g$level == "challenge"), objective_line)))
}
