# The record book: careers of everyone since 2005, from the real results
# (data/athlete_history.csv, and data/legends.csv for athletes who had stopped by 2026)
# and the seasons played in this career. Wins, podiums and points are those of individual
# World Cup races, medals those of championships, relays included.

LEGENDS <- read_csv("data/legends.csv", show_col_types = FALSE)

RECORDS     <- c(wins = "Wins", podiums = "Podiums", medals = "Medals", points = "Points")
BOOK_START  <- 2005L
BOOK_EMPTY  <- tibble(fullName = character(), gender = character(), nation = character(), first = numeric(), last = numeric(), wins = numeric(),
                      podiums = numeric(), gold = numeric(), silver = numeric(), bronze = numeric(), points = numeric())

# Totals of table rows with one season each
sum_careers <- function(rows) {
  sums <- \(x) sum(x, na.rm = TRUE)
  rows |>
    arrange(season) |>
    summarise(nation = last(nation), first = min(season), last = max(season), wins = sums(wc_wins), podiums = sums(wc_podiums),
              gold = sums(gold), silver = sums(silver), bronze = sums(bronze), points = sums(wc_points), .by = c(fullName, gender)) |>
    mutate(across(first:points, as.numeric))
}
with_gender <- function(rows, genders) mutate(rows, gender = genders[fullName])

REAL_BOOK <- bind_rows(LEGENDS, REAL_SEASONS |> with_gender(setNames(combined_df$gender, combined_df$fullName)) |> sum_careers())

# Everyone's career before the running season
past_book <- function(state) {
  played <- state$careers
  if (NROW(played) == 0) return(REAL_BOOK)
  # The careers don't say who ran with the men or the women; juniors who came and went are in the results
  raced   <- map(state$past_seasons, function(past) {
    part <- strsplit(names(past$history$results) %||% character(), "|", fixed = TRUE)
    map2(unname(past$history$results), part, \(r, p) if ("fullName" %in% names(r)) setNames(rep(p[4], nrow(r)), r$fullName)) |> list_c()
  }) |> unname() |> list_c()
  genders <- c(setNames(combined_df$gender, combined_df$fullName), setNames(athlete_pool(state)$gender, athlete_pool(state)$fullName), raced)
  columns <- c("wc_wins", "wc_podiums", "wc_points", "gold", "silver", "bronze")
  played[setdiff(columns, names(played))] <- NA_real_
  mine    <- played |> with_gender(genders[!duplicated(names(genders))]) |> filter(!is.na(gender)) |> sum_careers()
  add_books(REAL_BOOK, mine)
}

# `more` is the later one, with one row per athlete like `book`
add_books <- function(book, more) {
  row   <- match(paste(more$fullName, more$gender), paste(book$fullName, book$gender))
  known <- !is.na(row)
  old   <- row[known]
  now   <- more[known, ]
  book$nation[old] <- now$nation
  book$first[old]  <- pmin(book$first[old], now$first)
  book$last[old]   <- pmax(book$last[old], now$last)
  for (column in c("wins", "podiums", "points", "gold", "silver", "bronze")) book[[column]][old] <- book[[column]][old] + now[[column]]
  bind_rows(book, more[!known, ])
}

# The running season so far
season_book <- function(state) {
  keys  <- names(state$history$results) %||% character()
  part  <- strsplit(keys, "|", fixed = TRUE)
  cup   <- map_lgl(part, \(p) p[1] == "World Cup")
  races <- map2(state$history$results[cup], part[cup], \(r, p) if ("fullName" %in% names(r)) tibble(fullName = r$fullName, nation = r$nation, gender = p[4], rank = r$rank)) |> bind_rows()
  year  <- as.numeric(current_season(state))
  medals <- season_medals(state)
  if (nrow(races) == 0) races <- tibble(fullName = character(), nation = character(), gender = character(), rank = numeric())
  out <- races |>
    summarise(nation = last(nation), wins = sum(rank == 1, na.rm = TRUE), podiums = sum(rank <= 3, na.rm = TRUE), points = sum(points_for_place(rank)), .by = c(fullName, gender))
  if (nrow(medals) > 0) {
    pool <- athlete_pool(state)
    won  <- medals |> filter(!is.na(fullName)) |>
      mutate(gender = pool$gender[match(fullName, pool$fullName)]) |>
      summarise(nation = last(nation), gold = sum(rank == 1), silver = sum(rank == 2), bronze = sum(rank == 3), .by = c(fullName, gender))
    out <- full_join(out, won, by = c("fullName", "gender", "nation"))
  }
  bind_rows(BOOK_EMPTY, out) |> mutate(first = year, last = year, across(wins:points, \(x) coalesce(as.numeric(x), 0)))
}

# The past changes only once a year, so it is kept until then
book_kept <- new.env()
kept_book <- function(state) {
  key <- list(state$meta$save_name, state$meta$created_at, current_season(state), NROW(state$careers))
  if (!identical(book_kept$key, key)) {
    book_kept$book <- past_book(state)
    book_kept$key  <- key
  }
  book_kept$book
}
record_book <- function(state) {
  # Once the season is over it belongs to the past
  now  <- if (!as.integer(current_season(state)) %in% state$careers$season) season_book(state)
  book <- kept_book(state)
  if (NROW(now)) book <- add_books(book, now)
  mutate(book, medals = gold + silver + bronze, active = fullName %in% athlete_pool(state)$fullName)
}

record_list <- function(book, what, gender, nation = NULL, n = 10) {
  rows <- book[book$gender == gender & book[[what]] > 0, ]
  if (!is.null(nation)) rows <- rows[rows$nation == nation, ]
  rows <- if (what == "medals") rows[order(-rows$medals, -rows$gold, -rows$silver), ] else rows[order(-rows[[what]], -rows$wins, -rows$podiums), ]
  head(mutate(rows, value = .data[[what]], place = min_rank(desc(value))), n)
}

# ---- New records -------------------------------------------------------------

# Records broken since `before` (an earlier record_book()): in the whole world, and in the
# player's nation. The nation's records are only of interest for its first times and once
# they are worth something; points change every week, so they only count for the world.
broken_records <- function(before, after, nation) {
  best <- function(book, what, g, own) max(0, book[[what]][book$gender == g & (!own | book$nation == nation)])
  found <- list()
  for (g in c("M", "W")) for (what in names(RECORDS)) for (own in c(FALSE, TRUE)) {
    if (own && what == "points") next
    old <- best(before, what, g, own)
    new <- best(after, what, g, own)
    if (new <= old || (!own && old == 0)) next
    who    <- after[after$gender == g & (!own | after$nation == nation) & after[[what]] == new, ][1, ]
    holder <- before[before$gender == g & (!own | before$nation == nation) & before[[what]] == old & old > 0, ]
    # They only make their own record better
    if (who$fullName %in% holder$fullName && nrow(holder) == 1) next
    if (own && any(map_lgl(found, \(r) r$name == who$fullName && r$what == what))) next
    found <- c(found, list(list(name = who$fullName, nation = who$nation, gender = g, what = what, value = new, world = !own,
                                old = if (nrow(holder)) holder$fullName[1])))
  }
  found
}

record_text <- function(r) {
  one   <- c(wins = "World Cup win", podiums = "World Cup podium", medals = "championship medal", points = "World Cup points")[[r$what]]
  group <- if (r$gender == "M") "men" else "women"
  if (is.null(r$old)) return(paste0("First ", one, " of the ", r$nation, " ", group, " since ", BOOK_START))
  paste0(if (r$world) "More " else paste0("Most "), one, if (r$what != "points") "s", if (r$world) paste0(" than any of the ", group, " before") else paste0(" of the ", r$nation, " ", group), ": ", r$value)
}

# Note the records a race broke. `before`: the book from before it.
note_records <- function(state, before) {
  new <- broken_records(before, record_book(state), norm_code(state$roster$nation))
  state$records <- c(state$records, map(new, \(r) c(r, list(season = as.integer(current_season(state)), week = as.integer(state$time$week)))))
  state
}

# ---- Hall of fame ------------------------------------------------------------

# Careers good enough, once they are over
famous <- function(book) book$wins >= 10 | book$gold >= 5 | (book$wins >= 5 & book$medals >= 5)

hall_of_fame <- function(state, book = record_book(state)) {
  nation <- norm_code(state$roster$nation)
  # Whoever won something for the player gets in more easily
  own    <- map(state$record, \(r) r$athletes$fullName[r$athletes$podiums > 0]) |> unlist()
  book |>
    filter(!active, famous(pick(everything())) | (fullName %in% own & (wins >= 1 | gold >= 1 | medals >= 3))) |>
    mutate(own = fullName %in% own) |>
    arrange(desc(own), desc(wins * 2 + gold * 3 + medals + podiums / 4))
}
