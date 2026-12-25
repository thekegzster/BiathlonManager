# Plays whole careers with the R version, like seasons.ts. After every season the file is
# written anew, so a run can be stopped at any time.
#   Rscript game/tools/compare/seasons.R <nation> <seasons> <seed> <out.json>
suppressMessages(source("R/globals.R"))
args <- commandArgs(TRUE); nation <- args[1]; set.seed(as.integer(args[3]))
st <- default_career_state("Test", "zz_claude_test"); st$roster$nation <- nation
st <- suppressWarnings(ensure_scouting(ensure_goals(ensure_team(first_budgets(ensure_calendar_in_state(st))))))
lines <- list(); avg <- \(x) mean(as.numeric(x)); genders <- c("M", "W")
for (s in seq_len(as.integer(args[2]))) {
  st <- start_season(st)
  for (d in names(COACH_DUTIES)) st <- set_job(st, d, TRUE)
  start <- list(all = avg(athlete_pool(st)$overall_rating), own = avg(own_athletes(st)$overall_rating)); week <- list(); moments <- 0
  repeat {
    if (!is.null(st$team_life$moment)) { moments <- moments + 1; st <- answer_moment(st, 1) }
    st  <- simulate_week(st)
    all <- current_athletes(athlete_pool(st), st); team <- filter(all, nation == !!nation)
    week[[length(week) + 1]] <- c(avg(team$energy), avg(team$mood), avg(all$energy), avg(all$form), avg(lengths(all$setback) > 0), avg(all$out))
    if (st$time$week >= max(st$calendar$race_calendar$week)) break
    st <- next_week(st)
  }
  at <- \(i) avg(map_dbl(week, i)); st <- settle_objectives(st, final = TRUE); h <- st$history; r <- h$races
  solo <- keep(h$results[r$key[r$series == "World Cup"]], \(x) "fullName" %in% names(x)); goals <- goals_status(st); pool <- athlete_pool(st)
  obj <- unlist(map(names(st$objectives), \(n) objectives_status(st, n)), FALSE); top <- bind_rows(map(solo, \(x) head(x, 10))); own <- own_athletes(st)
  share <- \(level) avg(map_lgl(keep(obj, \(o) o$level == level), "done"))
  line <- list(
    races = nrow(r), wc_starters = avg(map_int(solo, nrow)), top10_miss = avg(top$total_misses), miss = avg(bind_rows(solo)$total_misses),
    top10_rating = avg(pool$overall_rating[match(top$fullName, pool$fullName)]), gap10 = avg(map_dbl(solo, \(x) x$race_seconds[10] - x$race_seconds[1])),
    winners = n_distinct(map_chr(solo, \(x) x$fullName[1])), own_wc_wins = sum(map_chr(solo, \(x) x$nation[1]) == nation), own_wc_top10 = sum(top$nation == nation),
    own_medals = sum(season_medals(st)$nation == nation), energy = at(1), mood = at(2), all_energy = at(3), form = at(4), setback = at(5), out = at(6),
    growth = avg(all$overall_rating) - start$all, own_growth = avg(team$overall_rating) - start$own, grown_base = avg(map_dbl(st$athlete_development, \(d) d$base[["ski"]])),
    moments = moments, goals_done = avg(map_lgl(goals, "done")), steady = share("steady"), good = share("good"), challenge = share("challenge"), money = budget_total(st),
    junior_races = sum(r$series == JUNIOR), standings_top = st$standings$world_cup_m$points[1], standings_30 = st$standings$world_cup_m$points[30],
    prospects = nrow(st$scouting$prospects), starred = length(st$scouting$starred), local_races = length(st$scouting$races), tests = length(st$scouting$tests), looked = avg(unlist(st$looks)),
    records = NROW(st$records), trust = trust_now(st, TRUE), young_own = sum(own$age <= 22)
  )
  st <- finish_season(st)
  if (!is.null(st$job$talks)) {
    if (st$job$talks$verdict == "fired") { nation <- st$job$talks$offers[[1]]$nation; st <- sign_contract(st, paste0("go|", nation)) }
    else st <- sign_contract(st, paste0("stay|", if (st$job$talks$ends) if (st$job$talks$verdict == "warning") 1 else 2 else 0))
  }
  day <- st$offseason$team; line$leaving <- NROW(day$leaving)
  if (!is.null(day$guest)) st <- answer_guest(st, FALSE)
  for (n in if (is.data.frame(day$leaving)) day$leaving$fullName else map_chr(day$leaving, "fullName")) st <- make_offer(st, n, "go")
  for (g in genders) {
    seen <- st$scouting$prospects |> filter(gender == g, fullName %in% names(st$looks)) |> arrange(desc(overall_rating)) |> head(2)
    for (n in seen$fullName) st <- sign_prospect(st, n)
  }
  while (!team_ready(st)) {
    own <- own_athletes(st) |> filter(!fullName %in% st$offseason$team$released) |> arrange(overall_rating)
    st <- release_athlete(st, own$fullName[1])
  }
  st <- ensure_scouting(ensure_goals(close_team_day(st)))
  pool <- athlete_pool(st); n <- nation_pool(st)
  line <- c(line, list(
    retired_world = NROW(st$offseason$stars), size = nrow(pool), own_size = nrow(own_athletes(st)), mean_rating = avg(pool$overall_rating), mean_age = avg(coalesce(pool$age, 27)),
    top60 = avg(head(sort(pool$overall_rating[pool$gender == "M"], decreasing = TRUE), 60)), wc_nations = sum(n$wc_spots > 0), wc_spots = avg(n$wc_spots),
    squad_sizes = avg(unlist(map(genders, \(g) lengths(st$roster$assignments[[g]][c("wc", "ibu", "junior", "practice")]))))
  ))
  lines[[length(lines) + 1]] <- line
  jsonlite::write_json(lines, args[4], auto_unbox = TRUE, digits = 6)
}
