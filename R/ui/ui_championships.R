# Championships on screen: the medal table and medal lists.

medal_dot <- function(rank) span(class = paste0("medal-dot medal-dot--", medal_class(rank)))

# Medal table; `n` limits it to the top nations plus the player's own.
medal_table_ui <- function(medals, nation, n = Inf) {
  table <- medal_table(medals)
  if (nrow(table) == 0) return(div(class = "sp-no-results", "No medals yet"))
  table <- table[seq_len(nrow(table)) <= n | table$nation == nation, ]
  div(
    class = "medal-table",
    div(class = "medal-table__row medal-table__row--head", span(), span(), span(),
        lapply(1:3, \(r) span(class = "medal-table__n", medal_dot(r))), span(class = "medal-table__n", "Total")),
    lapply(seq_len(nrow(table)), function(i) {
      t <- table[i, ]
      div(class = paste("medal-table__row", if (t$nation == nation) "is-mine"),
          span(class = "medal-table__place", t$place), HTML(flag_img(t$nation, height = 14)), span(t$nation),
          lapply(c(t$gold, t$silver, t$bronze), \(x) span(class = "medal-table__n", x)),
          span(class = "medal-table__n medal-table__n--total", t$total))
    })
  )
}

# One line per medal: colour, race and (unless it's one athlete's page) who won it.
medal_lines <- function(medals, names = TRUE) {
  medals <- medals |>
    summarise(who = paste(fullName, collapse = ", "), .by = c(season, race_type, gender, rank)) |>
    arrange(desc(season), rank)
  lapply(split(medals, -medals$season), function(m) {
    div(class = "medal-list",
        div(class = "medal-list__event", paste(champs_name(m$season[1]), m$season[1])),
        pmap(select(m, race_type, gender, rank, who), function(race_type, gender, rank, who) {
          div(class = "medal-list__row", medal_dot(rank),
              span(class = "medal-list__race", if (names) race_title(race_type, gender) else race_label(race_type)),
              if (names) span(class = "medal-list__who", who))
        }))
  }) |> unname()
}

nation_medals <- function(st, seasons = NULL) {
  m <- filter(all_medals(st), nation == norm_code(st$roster$nation))
  if (is.null(seasons)) m else filter(m, season %in% as.integer(seasons))
}

# Opening and closing screens, shown when the weeks change
champs_modal <- function(st, closing = FALSE) {
  event  <- st$calendar$championships
  goal   <- keep(st$goals, \(g) g$kind %in% c("medals", "champs_finish"))
  nation <- norm_code(st$roster$nation)
  modalDialog(
    div(class = "champs-modal",
        HTML(flag_img(event$country, height = 54)),
        div(class = "champs-modal__name", paste(champs_name(current_season(st)), current_season(st))),
        div(class = "champs-modal__venue", event$name),
        if (closing) medal_table_ui(season_medals(st), nation, n = 6),
        lapply(goal, \(g) goal_line(goal_status(g, st)))),
    footer = modalButton("Continue"), easyClose = TRUE, size = "m", class = "bm-modal"
  )
}
