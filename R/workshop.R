# The ski workshop. Every week it deals a few cards and the player keeps one: new skis, a
# tune-up, a crate nobody has opened yet, or a night shift that helps every pair for the
# week. A better ski service deals more and better cards.
#   state$workshop$fleet  the good pairs (see new_pairs())
#                 $snow   the snow at each week's events: "series|week" = snow
#                 $cards  this week's cards; $chosen the one taken
#                 $extra  stars more on all skis this week
#                 $season, $week  what the cards were dealt for

FLEET_MAX   <- 6L
FLEET_START <- 3L  # stars of the first pairs, one for each snow
ANY_MAX     <- 4L  # stars of skis for any snow

workshop_cards <- function(level) 1L + as.integer(level)
top_stars      <- function(snow) if_else(snow == ANY_SNOW, ANY_MAX, MAX_STARS)

# The pair that makes room for a new one, or NULL while there is space
pair_out <- function(fleet) if (nrow(fleet) >= FLEET_MAX) order(fleet$stars, fleet$podiums)[1]

# Cards for a ski service of this level; a better one also finds better skis. `racing`: is
# there a race this week?
deal_cards <- function(fleet, level, racing = TRUE) {
  n     <- workshop_cards(level)
  taken <- fleet$name
  fresh <- function(snow, stars) {
    pair  <- new_pairs(snow, stars, taken)
    taken <<- c(taken, pair$name)
    pair
  }
  room  <- which(fleet$stars < top_stars(fleet$snow))
  tunes <- lapply(room[sample.int(length(room))], \(i) list(kind = "tune", ski = fleet[i, ]))
  special <- runif(1) < 0.25
  good    <- 0.15 + 0.1 * level
  others  <- list(
    list(kind = "new", ski = fresh(if (special) ANY_SNOW else sample(SNOW$snow, 1), if (special) 3 else 3 + rbinom(1, 1, good))),
    list(kind = "crate", ski = fresh(sample(SNOW$snow, 1), 2 + rbinom(1, 3, 0.35 + 0.075 * level))),
    list(kind = "night")
  )
  # From three cards on there is always something to tune
  if (!racing) others <- others[1:2]
  others <- others[sample(length(others))]
  deck   <- c(others[1], head(tunes, 1), others[2], tail(tunes, -1), others[-(1:2)],
            # Enough cards also when there is nothing left to tune
            list(list(kind = "crate", ski = fresh(sample(SNOW$snow, 1), 2 + rbinom(1, 3, 0.35 + 0.075 * level)))), list(list(kind = "new", ski = fresh(sample(SNOW$snow, 1), 3 + rbinom(1, 1, good)))))
  if (n < 3) deck <- sample(deck[1:2])
  deck <- head(deck, n)
  deck[sample(length(deck))]
}

# A new season: the skis lose a star over the summer and worn ones are thrown away, then
# there is at least one pair for each snow.
season_workshop <- function(st) {
  fleet <- st$workshop$fleet
  if (is.null(fleet)) fleet <- new_pairs(character(), integer())
  fleet <- fleet |> mutate(stars = stars - 1L) |> filter(stars > STANDARD_STARS)
  lacks <- setdiff(SNOW$snow, fleet$snow)
  fleet <- head(arrange(fleet, desc(stars), desc(podiums)), FLEET_MAX - length(lacks))
  fleet <- bind_rows(fleet, new_pairs(lacks, rep(FLEET_START, length(lacks)), fleet$name))

  events <- distinct(st$calendar$race_calendar, series, week)
  snow   <- sample(SNOW$snow, nrow(events), replace = TRUE)
  snow[events$series == CHAMPS] <- sample(SNOW$snow, 1)  # the same place for two weeks
  list(fleet = fleet, snow = setNames(snow, paste(events$series, events$week, sep = "|")), extra = 0L, season = current_season(st))
}

# The workshop is open, with cards for this week. Does nothing if they were dealt already.
ensure_workshop <- function(st) {
  if (!identical(st$workshop$season, current_season(st))) st$workshop <- season_workshop(st)
  # Races that joined the calendar later
  events <- distinct(st$calendar$race_calendar, series, week)
  new    <- setdiff(paste(events$series, events$week, sep = "|"), names(st$workshop$snow))
  st$workshop$snow <- c(st$workshop$snow, setNames(sample(SNOW$snow, length(new), replace = TRUE), new))
  week <- st$time$week %||% 0L
  if (!is.null(st$offseason) || identical(st$workshop$week, week)) return(st)
  st$workshop$week   <- week
  st$workshop$extra  <- 0L
  st$workshop$chosen <- NULL
  st$workshop$cards  <- deal_cards(st$workshop$fleet, team_levels(st)[["skis"]],
                                    racing = week %in% st$calendar$race_calendar$week)
  st
}

choose_card <- function(st, choice) {
  shop <- st$workshop
  if (is.null(shop) || !is.null(shop$chosen) || !choice %in% seq_along(shop$cards)) return(st)
  card <- shop$cards[[choice]]
  if (card$kind == "tune") {
    i <- match(card$ski$name, shop$fleet$name)
    shop$fleet$stars[i] <- shop$fleet$stars[i] + 1L
  } else if (card$kind == "night") {
    shop$extra <- 1L
  } else {
    # Nothing worth keeping is thrown out for what was in the crate
    out  <- pair_out(shop$fleet)
    keep <- card$kind == "new" || card$ski$stars > (if (is.null(out)) STANDARD_STARS else shop$fleet$stars[out])
    if (keep && !is.null(out)) shop$fleet <- shop$fleet[-out, ]
    if (keep) shop$fleet <- bind_rows(shop$fleet, card$ski)
  }
  shop$chosen <- as.integer(choice)
  st$workshop <- shop
  st
}

snow_for <- function(st, series, week) {
  snow <- st$workshop$snow
  key  <- paste(series, week, sep = "|")
  if (key %in% names(snow)) snow[[key]]
}

# What the player's team brings to a race, for run_race()
team_skis <- function(st, info) {
  list(nation = norm_code(st$roster$nation), fleet = st$workshop$fleet, extra = st$workshop$extra,
       service = support(st, unique(nation_pool(st)$nat), "skis"), snow = snow_for(st, info$series, st$time$week))
}

# Podiums are remembered by the skis they were won on. `worn`: pair by athlete.
remember_podiums <- function(st, results, worn) {
  if (is.null(st$workshop) || length(worn) == 0) return(st)
  on_podium <- if ("fullName" %in% names(results)) results$fullName[results$rank <= 3]
               else if (norm_code(st$roster$nation) %in% results$nation[results$rank <= 3]) names(worn)
  won <- worn[names(worn) %in% on_podium & worn > 0]
  st$workshop$fleet$podiums[won] <- st$workshop$fleet$podiums[won] + 1L
  st
}
