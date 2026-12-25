# The four squads of a team and how many athletes fit in each, for men and women:
#   wc        as many as the nation has World Cup places
#   ibu       the IBU Cup team
#   junior    up to 22 years old; three races a year (R/junior_races.R)
#   practice  trains and doesn't race: juniors to develop, the tired, the long-term injured
# The places in the last three come with the "squad" department of the budget. The largest
# team is the size of Norway's in 2026, 21 athletes.
# state$roster$assignments has the names, by gender and squad.

SQUADS     <- c(wc = "World Cup", ibu = "IBU Cup", junior = "Juniors", practice = "Practice")
JUNIOR_AGE <- 22
IBU_READY  <- 60   # a rating that beats a good part of an IBU Cup field

SQUAD_PLACES <- tibble(
  level    = 0:4,
  ibu      = c(3L, 5L, 5L, 7L, 7L),
  junior   = c(2L, 2L, 3L, 3L, 4L),
  practice = c(2L, 2L, 3L, 3L, 4L)
)

# Places by squad. A nation without World Cup places can fill an IBU Cup team.
squad_places <- function(level, wc_spots) {
  row <- SQUAD_PLACES[SQUAD_PLACES$level == level, ]
  c(wc = as.integer(wc_spots), ibu = row$ibu + max(0L, 2L - as.integer(wc_spots)), junior = row$junior, practice = row$practice)
}

# The player's own places
own_places_in <- function(state, g) {
  nation <- norm_code(state$roster$nation)
  squad_places(team_levels(state)[["squad"]], nation_spots(nation, g, nation_pool(state)))
}

# The budget level that fits the team a nation really had in 2026
REAL_SIZES <- count(combined_df, nation, gender)
real_size  <- function(nation, g) sum(REAL_SIZES$n[REAL_SIZES$nation == nation & REAL_SIZES$gender == g])
SQUAD_LEVELS <- map_int(set_names(unique(combined_df$nation)), function(n) {
  fits <- map_lgl(SQUAD_PLACES$level, \(l) all(map_lgl(c("M", "W"), \(g) sum(squad_places(l, nation_spots(n, g))) >= real_size(n, g))))
  c(SQUAD_PLACES$level[fits], 4L)[1]
})

is_junior <- function(age) coalesce(age, 27) <= JUNIOR_AGE

# Put a team into its squads. `wanted`: names by squad, best claim first; whoever doesn't
# fit there, or isn't named, gets a free place, the best athletes first. The IBU Cup is the
# better series: juniors who can keep up there go there. `team`: fullName, age, overall_rating.
# With too many athletes, practice ends up over its places.
arrange_squads <- function(wanted, team, places) {
  team   <- team[order(-team$overall_rating), ]
  young  <- team$fullName[is_junior(team$age)]
  ready  <- team$fullName[!is_junior(team$age) | team$overall_rating >= IBU_READY]
  squads <- map(set_names(names(SQUADS)), function(key) {
    names <- intersect(as.character(wanted[[key]]), if (key == "junior") young else team$fullName)
    head(names, places[[key]])
  })
  for (i in seq_along(squads)[-1]) squads[[i]] <- setdiff(squads[[i]], unlist(squads[seq_len(i - 1)]))
  for (name in setdiff(team$fullName, unlist(squads))) {
    order <- unique(c(if (name %in% ready) "ibu", if (name %in% young) "junior", "ibu", "practice", "wc"))
    free  <- order[lengths(squads)[order] < places[order]]
    key   <- if (length(free)) free[1] else "practice"
    squads[[key]] <- c(squads[[key]], name)
  }

  # Only juniors can use the junior places. If some are free while practice is too full,
  # a junior moves there, and makes room for someone else
  while (length(squads$practice) > places[["practice"]] && length(squads$junior) < places[["junior"]]) {
    from <- detect(c("practice", "ibu"), \(k) any(squads[[k]] %in% young))
    if (is.null(from)) break
    down <- tail(intersect(team$fullName, intersect(squads[[from]], young)), 1)
    squads[[from]] <- setdiff(squads[[from]], down)
    squads$junior  <- c(squads$junior, down)
    if (from == "ibu") {
      up <- intersect(team$fullName, squads$practice)[1]
      squads$practice <- setdiff(squads$practice, up)
      squads$ibu      <- c(squads$ibu, up)
    }
  }
  squads
}

# The squads of a new team: the best race the World Cup
first_squads <- function(team, places) {
  arrange_squads(list(wc = team$fullName[order(-team$overall_rating)]), team, places)
}

# Everyone on the player's team has a place in a squad, and nobody else does
settle_squads <- function(state) {
  team <- current_athletes(own_athletes(state), state)
  for (g in c("M", "W")) {
    now <- state$roster$assignments[[g]]
    fit <- if (length(unlist(now)) == 0) first_squads else \(team, places) arrange_squads(now, team, places)
    state$roster$assignments[[g]] <- fit(team[team$gender == g, ], own_places_in(state, g))
  }
  state
}
# A card was dragged from the squads `before` to `after`. In a full squad it changes places
# with its new neighbour; where it can't go, nothing changes. `young`: names of the juniors.
drop_card <- function(before, after, places, young) {
  to   <- detect(names(SQUADS), \(k) length(setdiff(after[[k]], before[[k]])) > 0)
  if (is.null(to)) return(after)
  name <- setdiff(after[[to]], before[[to]])[1]
  from <- detect(names(SQUADS), \(k) name %in% before[[k]])
  if (is.null(from) || (to == "junior" && !name %in% young)) return(before)
  if (length(after[[to]]) <= places[[to]] || (to == "practice" && length(before$practice) > places[["practice"]])) return(after)

  # The one below, or above if there is none
  others <- after[[to]][-match(name, after[[to]])]
  others <- others[order(abs(match(others, after[[to]]) - match(name, after[[to]]) - 0.5))]
  if (from == "junior") others <- intersect(others, young)
  if (length(others) == 0) return(before)
  after[[to]]   <- setdiff(after[[to]], others[1])
  after[[from]] <- append(after[[from]], others[1], after = min(match(name, before[[from]]) - 1, length(after[[from]])))
  after
}

team_fits <- function(squads, places) length(squads$practice) <= places[["practice"]]

# Names of the player's athletes in one squad, men and women
squad_of <- function(state, key) unlist(map(state$roster$assignments, key), use.names = FALSE)
