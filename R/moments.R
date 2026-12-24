# Now and then an athlete comes to the player with something, and the player gives one of
# two answers. Moments grow out of the season: who is tired, who did well, what is on this
# week. A kind comes at most once a season.
#
# A moment is a list with id, who (the athlete), other (a second one, or NULL), text and
# two options: list(label, reply, effects). It is plain data, so it can wait in the save.
# An effect is list(do, ...):
#   mood, form, energy, base  name, by (form and base: for `skills`)
#   swap      name goes to the World Cup squad, `other` to the IBU Cup
#   away      name misses this week's races
#   heal      name is ill `weeks` longer or shorter; injure: a sore back
#   promise   see R/mood.R;  farewell / staying: this is, or isn't, their last season
#   money     coins for the next budget
#   chance    p, yes, no: effects of either outcome, with their own reply

MOMENT_CHANCE <- 0.65
IGNORED       <- -4  # mood of an athlete who gets no answer

mood_by   <- function(name, by) list(do = "mood", name = name, by = by)
form_by   <- function(name, by, skills = SKILLS) list(do = "form", name = name, by = by, skills = skills)
energy_by <- function(name, by) list(do = "energy", name = name, by = by)
base_by   <- function(name, by, skills = SKILLS) list(do = "base", name = name, by = by, skills = skills)
perhaps   <- function(p, yes, no, reply_yes, reply_no) {
  list(do = "chance", p = p, yes = yes, no = no, reply_yes = reply_yes, reply_no = reply_no)
}
option <- function(label, reply, ...) list(label = label, reply = reply, effects = list(...))
moment <- function(who, text, first, second, other = NULL) {
  list(who = who, other = other, text = text, options = list(first, second))
}
first_name <- function(name) sub(" .*", "", name)

# ---- What is going on --------------------------------------------------------

moment_context <- function(st) {
  nation <- norm_code(st$roster$nation)
  squads <- st$roster$assignments
  team   <- current_athletes(own_athletes(st), st) |>
    filter(fullName %in% squad_names(st), !fullName %in% st$team_life$asked) |>
    mutate(
      squad = case_when(fullName %in% unlist(map(squads, "wc")) ~ "wc", fullName %in% unlist(map(squads, "practice")) ~ "practice",
                        fullName %in% unlist(map(squads, "junior")) ~ "junior", TRUE ~ "ibu"),
      age   = coalesce(age, 27)
    )
  races <- st$history$races
  last  <- races[races[["week"]] %in% (st$time$week - 1), ]
  raced <- map(seq_len(NROW(last)), function(i) {
    r <- st$history$results[[last$key[i]]]
    if (!"fullName" %in% names(r)) return(NULL)
    r |> mutate(share = rank / n()) |> filter(nation == !!nation) |>
      transmute(fullName, rank, share, total_misses, series = last$series[i], race_type = last$race_type[i])
  }) |> bind_rows()
  if (nrow(raced) == 0) raced <- tibble(fullName = character(), rank = numeric(), share = numeric(), total_misses = numeric(), series = character(), race_type = character())
  cal <- st$calendar$race_calendar
  list(st = st, nation = nation, team = team, raced = raced, week = st$time$week, now = cal[cal$week == st$time$week, ])
}

# A random row, or NULL
any_of_them <- function(df) if (nrow(df) == 0) NULL else df[sample.int(nrow(df), 1), ]
# The World Cup athlete with the weakest claim to their place
weakest <- function(ctx, g, except = character()) {
  wc <- filter(ctx$team, squad == "wc", gender == g, !fullName %in% except)
  if (nrow(wc)) wc$fullName[which.min(wc$overall_rating + wc$form)]
}
# This week's relay the athletes can start in, of the World Cup or the championships
relay_now <- function(ctx) {
  relays <- filter(ctx$now, race_type == "RL", series != "IBU Cup")
  relays <- relays[map_lgl(relays$gender, \(g) nation_spots(ctx$nation, g, nation_pool(ctx$st)) > 1 && sum(ctx$team$gender == g & !ctx$team$out) >= 5), ]
  any_of_them(relays)
}

# ---- The moments -------------------------------------------------------------

MOMENTS <- list(
  heavy_legs = function(ctx) {
    a <- any_of_them(filter(ctx$team, squad == "wc", energy < 65, !out))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "My legs are gone. Can I stay home this week?",
           option("Stay home", "Thank you. I'll be back next week.", energy_by(a$fullName, 18), mood_by(a$fullName, 8), list(do = "away", name = a$fullName)),
           option("We need you", "All right. If you say so.", mood_by(a$fullName, -8)))
  },
  wants_up = function(ctx) {
    good <- filter(ctx$raced, series == "IBU Cup", rank <= 6) |> slice_min(rank, n = 1, by = fullName, with_ties = FALSE)
    a    <- any_of_them(inner_join(filter(ctx$team, squad == "ibu", !out), good, by = "fullName"))
    if (is.null(a) || !any(ctx$now$series == "World Cup")) return(NULL)
    out  <- weakest(ctx, a$gender)
    if (is.null(out)) return(NULL)
    moment(a$fullName, paste0(str_to_title(ordinal(a$rank)), " last week. I'm ready for the World Cup."), other = out,
           option(paste("Take", first_name(out), "out"), "You won't regret it.", list(do = "swap", name = a$fullName, other = out), mood_by(a$fullName, 4)),
           option("Not yet", "Then I'll have to win next time.", mood_by(a$fullName, -7), mood_by(out, 3)))
  },
  last_leg = function(ctx) {
    race <- relay_now(ctx)
    if (is.null(race)) return(NULL)
    two  <- filter(ctx$team, gender == race$gender, squad == "wc", !out) |> slice_max(overall_rating, n = 2, with_ties = FALSE)
    if (nrow(two) < 2) return(NULL)
    pick <- function(yes, no) {
      option(yes, "I'll bring it home.", mood_by(yes, 8), mood_by(no, -6), form_by(yes, 0.6),
             list(do = "promise", kind = "anchor", name = yes, series = race$series, round = race$round, gender = race$gender, until = ctx$week))
    }
    moment(two$fullName[1], paste0("The last leg of the relay is mine. ", first_name(two$fullName[2]), " says it's theirs."), other = two$fullName[2],
           pick(two$fullName[1], two$fullName[2]), pick(two$fullName[2], two$fullName[1]))
  },
  skip_relay = function(ctx) {
    race <- relay_now(ctx)
    if (is.null(race)) return(NULL)
    a    <- filter(ctx$team, gender == race$gender, squad == "wc", !out) |> slice_max(overall_rating, n = 1, with_ties = FALSE)
    if (nrow(a) == 0) return(NULL)
    moment(a$fullName, "I'd like to skip the relay and save my legs for my own races.",
           option("Skip it", "Thanks. I'll make it count.", mood_by(a$fullName, 6), form_by(a$fullName, 0.8, "ski"),
                  list(do = "promise", kind = "no_relay", name = a$fullName, series = race$series, round = race$round, gender = race$gender, until = ctx$week)),
           option("The team comes first", "Fine. I'll be there.", mood_by(a$fullName, -6)))
  },
  dropped = function(ctx) {
    a <- any_of_them(filter(ctx$team, squad == "ibu", map_dbl(fullName, get_mood, state = ctx$st) < 50, overall_rating >= 65,
                            map_lgl(gender, \(g) nation_spots(ctx$nation, g, nation_pool(ctx$st)) > 0)))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "Back in the IBU Cup. Was that it for me?",
           option("You'll get your chance", "I'll hold you to that.", mood_by(a$fullName, 14),
                  list(do = "promise", kind = "chance", name = a$fullName, until = ctx$week + 3)),
           option("Earn it", "",
                  perhaps(0.5, list(form_by(a$fullName, 2.5), mood_by(a$fullName, 4)), list(mood_by(a$fullName, -10)), "Watch me.", "So that's how it is.")))
  },
  slump = function(ctx) {
    a <- any_of_them(filter(ctx$team, form <= -1.5, !out, squad != "practice"))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "Nothing works at the moment. I don't know why.",
           option("Take a week off", "Maybe that's what I need.", list(do = "away", name = a$fullName), energy_by(a$fullName, 12), mood_by(a$fullName, 8), form_by(a$fullName, 1.5)),
           option("Race through it", "",
                  perhaps(0.45, list(form_by(a$fullName, 3), mood_by(a$fullName, 8)), list(form_by(a$fullName, -0.8), mood_by(a$fullName, -7)),
                          "Something clicked in training today.", "It's getting worse.")))
  },
  sponsor = function(ctx) {
    a <- any_of_them(filter(ctx$team, squad == "wc", !out, fullName %in% ctx$raced$fullName[ctx$raced$rank <= 10]))
    if (is.null(a) || is.null(ctx$st$money)) return(NULL)
    moment(a$fullName, "A sponsor wants me at a dinner two days before the race. It pays well.",
           option("Go", "At least the food was good.", list(do = "money", by = 1), energy_by(a$fullName, -14), form_by(a$fullName, -0.6)),
           option("Stay and rest", "I wasn't keen anyway.", mood_by(a$fullName, 3), energy_by(a$fullName, 4)))
  },
  extra_hours = function(ctx) {
    a <- any_of_them(filter(ctx$team, age <= 23, energy >= 65, !out, map_lgl(setback, is.null)))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "Let me do extra hours. I want to get there faster.",
           option("Do it", "", perhaps(0.75, list(base_by(a$fullName, 0.8), energy_by(a$fullName, -15), mood_by(a$fullName, 5)),
                                       list(base_by(a$fullName, 0.3), energy_by(a$fullName, -15), list(do = "injure", name = a$fullName)),
                                       "I can feel it already.", "My back. I overdid it.")),
           option("Be patient", "Everyone tells me that.", mood_by(a$fullName, -5)))
  },
  quarrel = function(ctx) {
    g   <- pick_one(c("M", "W"))
    two <- filter(ctx$team, gender == g, !out)
    if (nrow(two) < 3) return(NULL)
    two <- slice_sample(two, n = 2)
    moment(two$fullName[1], paste0("I can't share a room with ", first_name(two$fullName[2]), " any longer."), other = two$fullName[2],
           option("Move rooms", "Finally, some sleep.", mood_by(two$fullName[1], 7), energy_by(two$fullName[1], 5), mood_by(two$fullName[2], -8)),
           option("Sort it out", "", perhaps(0.5, list(mood_by(two$fullName, 6)), list(mood_by(two$fullName, -7)),
                                             "We talked. It's fine now.", "We're not talking at all now.")))
  },
  only_a_cold = function(ctx) {
    a <- any_of_them(filter(ctx$team, !out, map_lgl(setback, \(s) !is.null(s) && s$level <= 2)))
    if (is.null(a)) return(NULL)
    moment(a$fullName, paste0(a$setback[[1]]$name, " or not, I want to race."),
           option("Go on, then", "", perhaps(0.55, list(mood_by(a$fullName, 9)), list(mood_by(a$fullName, 3), list(do = "heal", name = a$fullName, weeks = 1)),
                                             "I feel fine.", "I should have stayed in bed.")),
           option("Stay in bed", "If I have to.", mood_by(a$fullName, -4), list(do = "away", name = a$fullName), list(do = "heal", name = a$fullName, weeks = -1), energy_by(a$fullName, 8)))
  },
  wedding = function(ctx) {
    a <- any_of_them(filter(ctx$team, squad == "wc", !out))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "My best friend is getting married on Saturday.",
           option("Be there", "I danced all night.", list(do = "away", name = a$fullName), mood_by(a$fullName, 14)),
           option("You have a race", "I hope it's worth it.", mood_by(a$fullName, -11)))
  },
  home_race = function(ctx) {
    home <- filter(ctx$now, country == ctx$nation, series == "World Cup")
    a    <- if (nrow(home)) any_of_them(filter(ctx$team, squad == "ibu", !out, gender %in% ctx$team$gender[ctx$team$squad == "wc"]))
    if (is.null(a)) return(NULL)
    out  <- weakest(ctx, a$gender)
    moment(a$fullName, paste0("My whole village is coming to ", home$venue[1], ". Please let me race."), other = out,
           option(paste("Take", first_name(out), "out"), "They made a banner!", list(do = "swap", name = a$fullName, other = out), mood_by(a$fullName, 6), form_by(a$fullName, 1.2)),
           option("The team is set", "I'll have to tell them.", mood_by(a$fullName, -8)))
  },
  last_season = function(ctx) {
    a <- any_of_them(filter(ctx$team, age >= 32, ctx$week >= 6))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "I think this is my last season.",
           option("One more year", "", perhaps(0.55 * 0.4^years_talked_round(ctx$st, a$fullName), list(mood_by(a$fullName, 8), list(do = "staying", name = a$fullName)), list(mood_by(a$fullName, -4)),
                                               "You're right. I'm not done.", "I'll think about it.")),
           option("Enjoy it", "Then I'll go out with a bang.", mood_by(a$fullName, 15), form_by(a$fullName, 2), list(do = "farewell", name = a$fullName)))
  },
  new_rifle = function(ctx) {
    a <- any_of_them(filter(ctx$team, (prone_form + stand_form) / 2 < 0.5, !out))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "I tried a new rifle stock. It feels different. Better, I think.",
           option("Use it", "", perhaps(0.55, list(form_by(a$fullName, 2.5, c("prone", "stand")), mood_by(a$fullName, 4)), list(form_by(a$fullName, -2, c("prone", "stand"))),
                                        "It fits like a glove.", "I can't find my position.")),
           option("Not mid-season", "Next summer, then.", mood_by(a$fullName, -3)))
  },
  bad_skis = function(ctx) {
    bad <- filter(ctx$raced, share > 0.6)
    a   <- any_of_them(filter(ctx$team, fullName %in% bad$fullName, overall_rating >= 70, !out))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "I had no chance last week. The skis were slow.",
           option("They were", "At least somebody saw it.", mood_by(a$fullName, 6)),
           option("It wasn't the skis", "", perhaps(0.6, list(form_by(a$fullName, 1.8, "ski"), mood_by(a$fullName, -2)), list(mood_by(a$fullName, -10)),
                                                    "Okay. I'll work on it.", "Thanks for nothing.")))
  },
  party = function(ctx) {
    a <- any_of_them(filter(ctx$team, fullName %in% ctx$raced$fullName[ctx$raced$rank <= 3 & ctx$raced$series != "IBU Cup"]))
    if (is.null(a)) return(NULL)
    mates <- ctx$team$fullName[ctx$team$gender == a$gender & ctx$team$squad == a$squad]
    moment(a$fullName, "We should celebrate that podium. All of us.",
           option("Celebrate", "What a night.", mood_by(mates, 6), mood_by(a$fullName, 4), energy_by(mates, -9)),
           option("Early night", "Next time, then.", mood_by(a$fullName, -5), energy_by(mates, 3)))
  },
  mentor = function(ctx) {
    old   <- any_of_them(filter(ctx$team, age >= 29, !out, energy >= 55))
    young <- if (!is.null(old)) any_of_them(filter(ctx$team, age <= 22, gender == old$gender))
    if (is.null(young)) return(NULL)
    moment(old$fullName, paste0("I could take ", first_name(young$fullName), " under my wing for a few weeks."), other = young$fullName,
           option("Good idea", paste0(first_name(young$fullName), " asks a lot of questions."), base_by(young$fullName, 0.6), mood_by(young$fullName, 8), energy_by(old$fullName, -14)),
           option("Look after yourself", "You're the boss.", energy_by(old$fullName, 5), mood_by(young$fullName, -4)))
  }
)

# ---- Playing them ------------------------------------------------------------

# Maybe a moment for the week that starts now. An unanswered one from last week is over.
next_moment <- function(st, chance = MOMENT_CHANCE) {
  old <- st$team_life$moment
  if (!is.null(old) && is.null(old$reply)) st <- change_mood(st, old$who, IGNORED)
  st$team_life$moment <- NULL
  if (runif(1) > chance || nrow(filter(st$calendar$race_calendar, week == st$time$week)) == 0) return(st)
  ctx <- moment_context(st)
  if (nrow(ctx$team) == 0) return(st)
  for (id in sample(setdiff(names(MOMENTS), st$team_life$seen))) {
    found <- MOMENTS[[id]](ctx)
    if (is.null(found)) next
    st$team_life$moment <- c(list(id = id), found)
    st$team_life$seen   <- c(st$team_life$seen, id)
    st$team_life$asked  <- c(found$who, found$other)
    return(st)
  }
  st
}

answer_moment <- function(st, choice) {
  m <- st$team_life$moment
  if (is.null(m) || !is.null(m$reply) || !choice %in% seq_along(m$options)) return(st)
  chosen <- m$options[[choice]]
  reply  <- chosen$reply
  todo   <- chosen$effects
  while (length(todo)) {
    e    <- todo[[1]]
    todo <- todo[-1]
    if (e$do == "chance") {
      lucky <- runif(1) < e$p
      todo  <- c(todo, if (lucky) e$yes else e$no)
      reply <- if (lucky) e$reply_yes else e$reply_no
    } else {
      st <- apply_effect(st, e)
    }
  }
  # Only the answer is kept, not what the other one would have done
  st$team_life$moment <- list(id = m$id, who = m$who, other = m$other, text = m$text, answer = chosen$label, reply = reply)
  st
}

apply_effect <- function(st, e) {
  change_dev <- function(change) {
    for (n in e$name) st$athlete_development[[n]] <<- change(get_dev(st, n))
    st
  }
  life <- st$team_life
  switch(e$do,
    mood   = change_mood(st, e$name, e$by),
    energy = change_dev(\(d) { d$energy <- clamp(d$energy + e$by, 0, 100); d }),
    form   = change_dev(\(d) { d$form[e$skills] <- limit_form(d$form[e$skills] + e$by); d }),
    base   = change_dev(\(d) { d$base[e$skills] <- d$base[e$skills] + e$by; d }),
    injure = change_dev(\(d) { d$setback <- list(name = "Sore back", level = 1L, cost = 2, weeks = 2); d }),
    heal   = change_dev(\(d) {
      if (!is.null(d$setback)) d$setback$weeks <- d$setback$weeks + e$weeks
      if (isTRUE(d$setback$weeks <= 0)) d["setback"] <- list(NULL)
      d
    }),
    swap = {
      for (g in names(st$roster$assignments)) {
        s <- st$roster$assignments[[g]]
        if (!e$other %in% s$wc || !e$name %in% s$ibu) next
        s$wc[s$wc == e$other] <- e$name
        s$ibu[s$ibu == e$name] <- e$other
        st$roster$assignments[[g]] <- s
      }
      st  # their moods follow with the new squads next week
    },
    away = {
      st$team_life$away <- list(names = union(away_now(st), e$name), week = st$time$week)
      st
    },
    promise = {
      st$team_life$promises <- c(life$promises, list(e[names(e) != "do"]))
      st
    },
    farewell = { st$team_life$farewell <- union(life$farewell, e$name); st },
    staying  = { st$team_life$staying  <- union(life$staying, e$name); st },
    money    = {
      had <- if ("Sponsors" %in% names(st$money$income)) st$money$income[["Sponsors"]] else 0
      st$money$income[["Sponsors"]] <- had + e$by
      st
    },
    st
  )
}
