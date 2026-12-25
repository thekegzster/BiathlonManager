# The record book and the hall of fame, next to the player's own career.

# Not every nation of the past has a flag here
book_flag <- function(nation, height = 14) {
  if (file.exists(file.path("www/CountryFlags", paste0(nation, ".png")))) HTML(flag_img(nation, height = height)) else span(class = "book__code", nation)
}

career_page_ui <- function() {
  div(class = "career-page", tabsetPanel(
    id = "career_page",
    tabPanel("Your Career", uiOutput("trophy_room")),
    tabPanel("Record Book",
      div(class = "book-tabs", div(class = "series-tabs", radioButtons("book_gender", NULL, c(Men = "M", Women = "W"), inline = TRUE)),
          div(class = "series-tabs", uiOutput("book_scope_ui"))),
      uiOutput("record_book")),
    tabPanel("Hall of Fame", uiOutput("hall_of_fame"))
  ))
}

record_book_ui <- function(st, gender, nation = NULL) {
  book <- record_book(st)
  mine <- norm_code(st$roster$nation)
  news <- keep(st$records, \(r) r$gender == gender && (is.null(nation) || r$nation == nation))
  div(
    div(class = "book", imap(RECORDS, function(title, what) {
      rows <- record_list(book, what, gender, nation)
      hq_section(title, if (nrow(rows) == 0) div(class = "hq-none", "Nobody yet") else
        pmap(select(rows, place, fullName, nation, value, active), function(place, fullName, nation, value, active) {
          inside <- tagList(span(class = "book__place", place), book_flag(nation), span(class = "book__name", fullName), span(class = "book__value", format(value, big.mark = ",")))
          class  <- paste("book__line", if (active) "is-active", if (nation == mine) "is-mine")
          if (active) hq_button("hq_athlete", fullName, class, inside) else div(class = class, inside)
        }))
    }) |> unname()),
    if (length(news)) hq_section("Broken Records", class = "book-news", lapply(head(rev(news), 8), \(r) {
      div(class = "legend", goal_picture(list(face = r$name)), div(class = "legend__name", r$name, div(class = "legend__n", record_text(r))), span(class = "legend__n", r$season))
    })),
    div(class = "book__since", paste("Since", BOOK_START))
  )
}

hall_of_fame_ui <- function(st) {
  rows <- hall_of_fame(st)
  div(div(class = "hall", pmap(select(rows, fullName, nation, first, last, wins, gold, silver, bronze, own), function(fullName, nation, first, last, wins, gold, silver, bronze, own) {
    div(class = paste("hall__card", if (own) "is-own"),
        div(class = "hall__top", book_flag(nation, 18), span(class = "hall__years", if (first <= BOOK_START) paste("until", last) else paste0(first, "\u2013", last))),
        div(class = "hall__name", fullName),
        div(class = "hall__won", span(number_of(wins, "win")), lapply(1:3, \(i) { n <- c(gold, silver, bronze)[i]; if (n > 0) span(medal_dot(i), n) })))
  })), div(class = "book__since", paste("Since", BOOK_START)))
}

record_news <- function(r) {
  div(class = "goal goal--news", goal_picture(list(face = r$name)),
      div(class = "goal__text", div(class = "goal__from", r$name), div(class = "goal__label", record_text(r))))
}
