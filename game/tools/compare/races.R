# Races of the R version for races.ts to compare with: what they were made from and
# everything R works out from that.
#   Rscript game/tools/compare/races.R <race type> <seed> <file>
suppressMessages(source("R/globals.R"))
args <- commandArgs(TRUE); type <- args[1]; seed <- as.integer(args[2]); set.seed(seed)
nation <- sample(c("NOR", "GER", "FRA", "ITA", "SWE", "LAT", "FIN"), 1); g <- if (type %in% c("MX", "SMX")) "X" else sample(c("M", "W"), 1)

start   <- quick_startlist(type, g, nation, "OBE")
weather <- if (type %in% c("SP", "IN") && seed %% 2 == 0) draw_weather()
race    <- run_race(apply_venue_to_field(combined_df, "OBE"), type, start$roster, start$seed, coached = nation, weather = weather)
relay   <- is_team_race(type); pursuit <- type == "PU"
first_wins <- relay || pursuit || is_mass_start(type)
ready <- \(ev) mutate(ev, id = if (relay) nation else fullName, race_time = if (relay || pursuit) t_end else t_end - start_offset)

rows  <- \(x) if (NROW(x)) { attr(x, "engine") <- NULL; select(as_tibble(x), !any_of(c("country"))) }
plain <- \(engine) { engine$draws <- map(engine$draws, \(d) { d$athletes <- as.list(d$athletes); d$stages <- unname(d$stages); d }); engine$moves <- NULL; engine }

moments <- function(raw) {
  ev <- ready(raw); engine <- attr(raw, "engine")
  shoots <- filter(ev, checkpoint_type == "SHOOT") |> mutate(shoot_end = t_start + map_dbl(shot_times, sum) + RANGE_EXIT_SEC, short = short_names(fullName), relay = relay)
  shoots$mat <- assign_mats(shoots, first_wins)
  leaders <- leaders_shooting(shoots, nation, first_wins); runs <- finish_runs(ev, nation, NULL, first_wins)
  own <- unique(ev$fullName[ev$nation == nation]); rivals <- head(setdiff(unique(ev$id), c(own, nation)), 4)
  turns <- imap(engine$draws, \(d, leg) mutate(d$athletes, leg = leg)) |> bind_rows()
  list(
    events = rows(raw), results = rows(compute_results(raw, type, pursuit)), calls = rows(coach_calls(ev, nation, engine$moves)),
    story = rows(race_story(ev, nation, rivals, first_wins)), told = rows(move_story(ev, engine$moves, nation)), rivals = rivals,
    mats = shoots$mat, leaders = rows(leaders), runs = rows(select(runs, -bib)), names = map_chr(sort(unique(ev$checkpoint_index)), \(k) checkpoint_name(ev, k)),
    zero = map(own, \(n) c(list(name = n), zero_shots(engine, n))),
    at = map(c(runif(14, 0, max(ev$t_end)), 0), function(t) {
      focus <- focus_checkpoint(ev, nation, first_wins, t); out <- own[map_lgl(own, \(n) any(ev$fullName == n & ev$t_start <= t & ev$t_end > t & ev$checkpoint_type != "SHOOT"))]
      board <- leaderboard_at(ev, focus$k, t); range <- range_now(shoots, t)
      list(
        t = t, live = rows(live_places(ev, t)), latest = rows(latest_places(ev, own, t)), focus = focus, board = if (!is.null(board)) select(board, id, label, race_time, misses_cp, misses_total),
        speed = auto_speed(ev, shoots, nation, leaders, t), watch = auto_speed(ev, shoots, nation, leaders, t, runs), course = rows(course_positions(ev, t)),
        follow = I(rivals_to_follow(ev, nation, rivals, first_wins, t)), range = select(range, fullName, fired, place), finish = (\(b) if (!is.null(b)) modifyList(b, list(rows = mutate(b$rows, shooting = as.character(shooting)))))(finish_board(ev, t, nation)),
        targets = map(seq_len(nrow(range)), \(i) map_chr(target_states(range$shot_times[[i]], range$shot_hits[[i]], range$t_start[i], t), as.character)),
        legs = as.list(legs_at(ev, t)), status = rows(deriveState(ev, turns, t)),
        margin = if (first_wins) map_dbl(rivals, \(r) lap_margin(ev, live_places(ev, t), r, t)) |> (\(x) if_else(is.finite(x), x, -1))(),
        own = map(out, \(n) {
          feels <- athlete_feeling(raw, n, t); around <- others_around(ev, n, t, first_wins)
          who   <- if (nrow(around)) sample(around$id, 1) else ""
          list(name = n, feels = feels, around = rows(around), who = who, gap = pace_gap(ev, n, who, t), options = map(c("pace", "moment", "caught", "strain", "chase"), \(kind) ski_options(ev, n, t, first_wins, kind, who, feels$spare)))
        })
      )
    })
  )
}

first <- plain(attr(race, "engine"))
steps <- list(moments(race)); orders <- list(); now <- 0
for (i in 1:7) {
  now <- now + runif(1, 20, max(race$t_end) / 8)
  own <- unique(race$fullName[race$nation == nation & race$t_end > now])
  own <- own[map_lgl(own, \(n) any(race$fullName == n & race$t_start <= now & race$t_end > now))]
  if (!length(own)) next
  name  <- sample(own, 1); ev <- ready(race)
  where <- others_around(ev, name, now, TRUE)
  tactic <- sample(c(names(TACTICS), if (nrow(where)) rep(names(FOLLOW), 5)), 1)
  order <- list(tactic = tactic, target = if (tactic %in% names(FOLLOW)) sample(head(where$id[order(abs(where$ahead))], 6), 1), shoot = sample(-1:1, 1), click_x = sample(-1:1, 1), click_y = sample(-1:1, 1))
  race  <- order_athlete(race, name, order, now)
  orders <- c(orders, list(list(name = name, now = now, order = order)))
  steps <- c(steps, list(if (i >= 5) moments(race) else list(events = rows(race))))
}
jsonlite::write_json(list(type = type, nation = nation, engine = first, orders = orders, steps = steps), args[3], digits = NA, na = "null", null = "null", auto_unbox = TRUE)
