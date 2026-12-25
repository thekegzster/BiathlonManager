# Builds data/athlete_history.csv: every real season of the athletes in the game, from the
# official results (biathlonresults.com). Run it from the project folder once a year:
#   Rscript Season_history.R [folder to keep the downloads in]
# With the same folder, a second run only downloads what is missing.

library(tidyverse)
library(jsonlite)

FIRST_SEASON <- 2005
LAST_SEASON  <- 2026
API   <- "https://www.biathlonresults.com/modules/sportapi/api/"
cache <- c(commandArgs(TRUE), file.path(tempdir(), "biathlon"))[1]
dir.create(cache, showWarnings = FALSE, recursive = TRUE)

# Answers to these requests, as a list. Failed ones are tried again, then left out.
fetch <- function(paths) {
  files <- file.path(cache, paste0(gsub("[^A-Za-z0-9_]", "-", paths), ".json"))
  for (try in 1:4) {
    todo <- which(!file.exists(files))
    if (length(todo) == 0) break
    message(length(todo), " to download")
    for (part in split(todo, ceiling(seq_along(todo) / 40))) {
      temp <- paste0(files[part], ".part")
      done <- curl::multi_download(paste0(API, paths[part]), temp, progress = FALSE, multiplex = FALSE, timeout = 60,
                                   useragent = "Mozilla/5.0 (season history)")
      good <- done$success %in% TRUE & done$status_code %in% 200
      file.rename(temp[good], files[part][good])
      unlink(temp)
      Sys.sleep(0.5)
    }
  }
  map(set_names(files, paths), \(f) if (file.exists(f)) tryCatch(fromJSON(f), error = \(e) NULL))
}

# ---- Races -------------------------------------------------------------------

codes   <- map_chr(FIRST_SEASON:LAST_SEASON, \(y) sprintf("%02d%02d", (y - 1) %% 100, y %% 100))
events  <- fetch(paste0("Events?SeasonId=", rep(codes, each = 2), "&Level=", 1:2)) |> map(as_tibble) |> bind_rows() |>
  filter(grepl("^BT", EventId)) |>
  transmute(season = 2000L + as.integer(substr(SeasonId, 3, 4)), EventId, level = Level, class = EventClassificationId)
races   <- fetch(paste0("Competitions?EventId=", events$EventId)) |> set_names(events$EventId) |>
  map(\(x) if (length(x)) as_tibble(x)[c("RaceId", "DisciplineId", "catId", "HasAnalysis", "StatusText")]) |> bind_rows(.id = "EventId") |>
  inner_join(events, by = "EventId") |>
  filter(catId %in% c("SM", "SW", "MX"))
print(count(races, season, level))

columns <- c("ResultOrder", "IRM", "IBUId", "IsTeam", "FamilyName", "GivenName", "Nat", "Leg", "Rank", "Shootings", "WC", "NC", "Behind", "TotalTime")
results <- fetch(paste0("Results?RaceId=", races$RaceId)) |> set_names(races$RaceId) |>
  map(\(x) if (length(x$Results)) mutate(as_tibble(x$Results)[columns], across(everything(), as.character))) |> bind_rows(.id = "RaceId")
solo    <- filter(races, !DisciplineId %in% c("RL", "SR"), HasAnalysis)
# Time on the course; races with a time penalty have it under another name
skiing  <- fetch(paste0("AnalyticResults?RaceId=", solo$RaceId, "&TypeId=", if_else(solo$DisciplineId %in% c("IN", "SI"), "SKIT", "CRST"))) |> set_names(solo$RaceId) |>
  map(\(x) if (length(x$Results)) mutate(as_tibble(x$Results)[c("IBUId", "TotalTime")], across(everything(), as.character))) |> bind_rows(.id = "RaceId")
saveRDS(list(races = races, results = results, skiing = skiing), file.path(cache, "all.rds"))

# ---- Overall places ----------------------------------------------------------

listed <- fetch(paste0("Cups?SeasonId=", codes)) |> map(as_tibble) |> bind_rows() |>
  filter(DisciplineId == "TS", CatId %in% c("SM", "SW"), Level %in% 1:2, grepl("^BT", CupId)) |>
  transmute(CupId, season = 2000L + as.integer(substr(SeasonId, 3, 4)), level = Level)
overall <- fetch(paste0("CupResults?CupId=", listed$CupId)) |> set_names(listed$CupId) |>
  map(\(x) if (length(x$Rows)) mutate(as_tibble(x$Rows)[c("IBUId", "Rank", "Score")], across(everything(), as.character))) |> bind_rows(.id = "CupId") |>
  inner_join(listed, by = "CupId") |>
  transmute(IBUId, season, level, place = suppressWarnings(as.integer(Rank)), points = as.numeric(Score)) |>
  filter(points > 0) |>
  distinct(IBUId, season, level, .keep_all = TRUE)

# ---- Who is who --------------------------------------------------------------

# Names as in the game's data; accents and capitals don't matter
plain   <- function(x) gsub("[^a-z]", "", tolower(iconv(x, to = "ASCII//TRANSLIT")))
game    <- read_csv("data/combined_data_2526.csv", show_col_types = FALSE)
people  <- results |> filter(IsTeam == "FALSE" | IsTeam == "false", !is.na(IBUId)) |>
  inner_join(select(races, RaceId, season, catId), by = "RaceId") |>
  mutate(key = plain(paste(GivenName, FamilyName)), gender = substr(IBUId, 6, 6))
ids     <- game |> transmute(fullName, key = plain(fullName), game_gender = gender) |>
  inner_join(distinct(filter(people, season >= LAST_SEASON - 1), key, IBUId, gender), by = "key", relationship = "many-to-many") |>
  filter(gender == if_else(game_gender == "M", "1", "2")) |>
  distinct(fullName, .keep_all = TRUE) |>
  select(fullName, gender = game_gender, IBUId)
# The others go by another first name here: same family name, nation and start of a first name
family <- \(x) gsub("oe", "o", gsub("ae", "a", plain(x)))
again  <- filter(people, season >= LAST_SEASON - 6) |> distinct(IBUId, FamilyName, GivenName, Nat, gender)
ids    <- game |> filter(!fullName %in% ids$fullName) |>
  mutate(code = if_else(gender == "M", "1", "2"), first = substr(plain(word(fullName, 1)), 1, 3), last = family(word(fullName, -1))) |>
  inner_join(transmute(again, IBUId, Nat, code = gender, last = family(FamilyName), given = GivenName), by = c(nation = "Nat", "code", "last"), relationship = "many-to-many") |>
  filter(map2_lgl(first, given, \(f, g) any(startsWith(plain(str_split_1(g, "[ -]")), f)))) |>
  filter(n_distinct(IBUId) == 1, .by = fullName) |>
  distinct(fullName, gender, IBUId) |>
  bind_rows(ids)
message("Found ", nrow(ids), " of ", nrow(game), " athletes. Missing: ", paste(setdiff(game$fullName, ids$fullName), collapse = ", "))

# ---- Seasons -----------------------------------------------------------------

person <- results |>
  filter(!IsTeam %in% c("TRUE", "true")) |>
  inner_join(select(races, RaceId, season, level, class, type = DisciplineId, positions = catId), by = "RaceId") |>
  mutate(rank = suppressWarnings(as.integer(Rank)), relay = type %in% c("RL", "SR"), champs = grepl("WRL(CH|OG)", class))
solo_runs <- filter(person, !relay, is.na(IRM))

# Misses by position: prone comes first and third in an individual, else in the first half.
# In a relay "penalties+spare rounds": three spare rounds are used before a penalty.
stages <- person |>
  filter(!is.na(Shootings), IBUId %in% ids$IBUId | !relay) |>
  mutate(stage = str_split(str_trim(Shootings), if_else(relay, "\\s+", "\\+"))) |>
  select(IBUId, season, RaceId, type, relay, stage) |>
  unnest_longer(stage, indices_to = "nr") |>
  mutate(all = max(nr), .by = c(IBUId, RaceId)) |>
  mutate(
    prone  = if_else(type %in% c("IN", "SI") | (relay & all > 2), nr %% 2 == 1, nr <= all / 2),
    first  = suppressWarnings(as.integer(str_extract(stage, "^\\d+"))),
    spares = if_else(relay, suppressWarnings(as.integer(str_extract(stage, "\\d+$"))), 0L),
    hits   = 5 - first, shots = 5 + spares
  ) |>
  filter(!is.na(hits), hits >= 0)
shooting <- stages |>
  summarise(hits = sum(hits), shots = sum(shots), .by = c(IBUId, season, prone))

# Skiing: how much slower than the best, with every race compared through the athletes in it
seconds <- function(x) map_dbl(str_split(sub("^\\+", "", x), ":"), \(p) sum(suppressWarnings(as.numeric(p)) * 60^(rev(seq_along(p)) - 1)))
runs <- skiing |>
  filter(!is.na(TotalTime), !is.na(IBUId)) |>
  inner_join(select(races, RaceId, season, catId), by = "RaceId") |>
  mutate(time = log(seconds(TotalTime))) |>
  filter(is.finite(time)) |>
  mutate(off = time - median(time), .by = RaceId) |>
  filter(abs(off) < 0.25)
speed <- map(split(runs, paste(runs$season, runs$catId)), function(r) {
  own <- setNames(rep(0, n_distinct(r$IBUId)), unique(r$IBUId))
  for (i in 1:60) {
    race <- tapply(r$time - own[r$IBUId], r$RaceId, mean)
    left <- r$time - race[r$RaceId]
    own  <- tapply(left, r$IBUId, sum) / (tapply(left, r$IBUId, length) + 0.5)
    own  <- own[unique(r$IBUId)]
  }
  starts <- table(r$IBUId)[names(own)]
  best   <- mean(head(sort(own[starts >= 5]), 30))
  tibble(IBUId = names(own), season = r$season[1], gender = substr(r$catId[1], 2, 2), behind = 100 * (own - best), runs = as.integer(starts))
}) |> bind_rows()

# Ratings: what this skiing and shooting was worth in the season the game's ratings come from
form <- speed |>
  left_join(pivot_wider(mutate(shooting, prone = if_else(prone, "prone", "stand")), names_from = prone, values_from = c(hits, shots)), by = c("IBUId", "season")) |>
  mutate(hit = ((coalesce(hits_prone, 0) + 16) / (coalesce(shots_prone, 0) + 20) + (coalesce(hits_stand, 0) + 14) / (coalesce(shots_stand, 0) + 20)) / 2)
known <- form |> filter(season == LAST_SEASON) |> inner_join(select(ids, fullName, IBUId), by = "IBUId") |>
  inner_join(select(game, fullName, ski_rating, shoot_accuracy_rating, overall_rating), by = "fullName") |> filter(runs >= 4)
rate <- function(data, from, to, up, x) {
  o   <- order(data[[from]])
  fit <- isoreg(data[[from]][o], if (up) data[[to]][o] else -data[[to]][o])
  smooth <- lowess(fit$x, if (up) fit$yf else -fit$yf, f = 0.12)
  pmin(99, pmax(20, approx(smooth$x, smooth$y, x, rule = 2, ties = mean)$y))
}
ratings <- map(c("M", "W"), function(g) {
  k <- filter(known, gender == g)
  f <- filter(form, gender == g, runs >= 4)
  f$ski      <- rate(k, "behind", "ski_rating", FALSE, f$behind)
  f$shooting <- rate(k, "hit", "shoot_accuracy_rating", TRUE, f$hit)
  k$both     <- 2.1 * k$ski_rating + k$shoot_accuracy_rating
  f$overall  <- rate(k, "both", "overall_rating", TRUE, 2.1 * f$ski + f$shooting)
  f
}) |> bind_rows() |> transmute(IBUId, season, overall = round(overall), ski = round(ski), shooting = round(shooting))

counts <- function(rows, prefix) {
  rows |>
    summarise(starts = n(), wins = sum(rank == 1, na.rm = TRUE), podiums = sum(rank <= 3, na.rm = TRUE), top10 = sum(rank <= 10, na.rm = TRUE),
              best = suppressWarnings(min(rank, na.rm = TRUE)), .by = c(IBUId, season)) |>
    mutate(best = if_else(is.finite(best), best, NA)) |>
    rename_with(\(x) paste0(prefix, x), -c(IBUId, season))
}
place <- function(l, prefix) filter(overall, level == l) |> transmute(IBUId, season, "{prefix}place" := place, "{prefix}points" := points)
team_rank <- results |> filter(IsTeam %in% c("TRUE", "true")) |> transmute(RaceId, Nat, team = suppressWarnings(as.integer(Rank)))
relays    <- person |> filter(relay, level == 1) |> left_join(distinct(team_rank, RaceId, Nat, .keep_all = TRUE), by = c("RaceId", "Nat")) |> distinct(IBUId, RaceId, .keep_all = TRUE)
medals    <- bind_rows(filter(solo_runs, champs), mutate(filter(relays, champs), rank = team)) |>
  summarise(gold = sum(rank == 1, na.rm = TRUE), silver = sum(rank == 2, na.rm = TRUE), bronze = sum(rank == 3, na.rm = TRUE), .by = c(IBUId, season))

history <- person |>
  summarise(nation = last(Nat), .by = c(IBUId, season)) |>
  left_join(ratings, by = c("IBUId", "season")) |>
  left_join(place(1, "wc_"), by = c("IBUId", "season")) |>
  left_join(counts(filter(solo_runs, level == 1, !champs), "wc_"), by = c("IBUId", "season")) |>
  left_join(place(2, "ibu_"), by = c("IBUId", "season")) |>
  left_join(counts(filter(solo_runs, level == 2, class == "BTSIBUCP"), "ibu_"), by = c("IBUId", "season")) |>
  left_join(summarise(relays, relays = n(), relay_podiums = sum(team <= 3, na.rm = TRUE), .by = c(IBUId, season)), by = c("IBUId", "season")) |>
  left_join(medals, by = c("IBUId", "season")) |>
  left_join(pivot_wider(transmute(shooting, IBUId, season, prone = if_else(prone, "prone", "stand"), hit = if_else(shots >= 20, round(hits / shots, 3), NA)),
                        names_from = prone, values_from = hit), by = c("IBUId", "season")) |>
  inner_join(select(ids, fullName, IBUId), by = "IBUId") |>
  filter(coalesce(wc_starts, 0) + coalesce(ibu_starts, 0) + coalesce(relays, 0) > 0) |>
  select(fullName, season, nation, everything(), -IBUId) |>
  arrange(fullName, desc(season))
write_csv(history, "data/athlete_history.csv", na = "")
message(nrow(history), " seasons of ", n_distinct(history$fullName), " athletes")
saveRDS(list(form = form, known = known, ratings = ratings, ids = ids), file.path(cache, "check.rds"))

# ---- Record book -------------------------------------------------------------

# Careers of athletes who aren't in the game, for those who won something in the World Cup or
# at championships: data/legends.csv. Complete from FIRST_SEASON on.
grown   <- solo_runs |> filter(level == 1)
known   <- unique(c(ids$IBUId, people$IBUId[people$key %in% plain(game$fullName)]))
named   <- people |> arrange(season) |> summarise(fullName = str_to_title(paste(last(GivenName), last(FamilyName))), nation = sub("ROC", "RUS", last(Nat)),
                                                  gender = if_else(last(gender) == "1", "M", "W"), .by = IBUId)
legends <- grown |>
  summarise(first = min(season), last = max(season), wins = sum(rank == 1 & !champs, na.rm = TRUE), podiums = sum(rank <= 3 & !champs, na.rm = TRUE), .by = IBUId) |>
  full_join(summarise(medals, gold = sum(gold), silver = sum(silver), bronze = sum(bronze), .by = IBUId), by = "IBUId") |>
  left_join(summarise(filter(overall, level == 1), points = sum(points), .by = IBUId), by = "IBUId") |>
  mutate(across(c(wins, podiums, gold, silver, bronze, points), \(x) coalesce(x, 0))) |>
  filter(!IBUId %in% known, podiums + gold + silver + bronze > 0 | points >= 200) |>
  inner_join(named, by = "IBUId") |>
  select(fullName, gender, nation, first, last, wins, podiums, gold, silver, bronze, points) |>
  arrange(desc(wins), desc(podiums), desc(points))
write_csv(legends, "data/legends.csv", na = "")
message(nrow(legends), " careers for the record book")
