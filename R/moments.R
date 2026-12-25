# Now and then an athlete comes to the player with something, and the player gives one of
# two answers. Moments grow out of the season: who is tired, who did well, what is on this
# week. A kind comes at most once a season, and not again while there are others
# (state$moments_seen: the last season of every kind).
#
# A moment is a list with id, who (the athlete), other (a second one, or NULL), text and
# two options: list(label, reply, effects). It is plain data, so it can wait in the save.
# An effect is list(do, ...):
#   mood, form, energy, base  name, by (form and base: for `skills`; mood: `why`)
#   swap      name goes to the World Cup squad, `other` to the IBU Cup
#   join      name goes to `squad`; if that is full its weakest athlete goes to practice
#   away      name misses the races of this many `weeks`, this one included
#   later     `effects` in this many `weeks`, with what they (`who`) say then
#   peak      name builds up for these weeks of the season (R/peaks.R)
#   promise   see R/mood.R;  farewell / staying: this is, or isn't, their last season
#   money     coins more or less for the next budget
#   chance    p, yes, no: effects of either outcome, with their own reply

MOMENT_CHANCE <- 0.65
IGNORED       <- -4  # mood of an athlete who gets no answer

mood_by   <- function(name, by, why = NULL) list(do = "mood", name = name, by = by, why = why)
form_by   <- function(name, by, skills = SKILLS) list(do = "form", name = name, by = by, skills = skills)
energy_by <- function(name, by) list(do = "energy", name = name, by = by)
base_by   <- function(name, by, skills = SKILLS) list(do = "base", name = name, by = by, skills = skills)
away_for  <- function(name, weeks) list(do = "away", name = name, weeks = weeks)
later     <- function(weeks, text, who, ...) list(do = "later", weeks = weeks, text = text, who = who, effects = list(...))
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
  list(st = st, nation = nation, team = team, raced = raced, week = st$time$week, now = cal[cal$week == st$time$week, ],
       # Everyone healthy, the weeks after this one, and those until the championships
       fit = filter(team, map_lgl(setback, is.null)), left = season_weeks(st) - st$time$week,
       to_champs = weeks_to_champs(st), champs = champs_name(current_season(st)))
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

# Kinds are drawn so that the ones the player hasn't seen for longest come first. Nobody
# ill or injured is ever in one: they get their rest without asking.

# One of several ways to put it
say <- function(...) pick_one(c(...))

MOMENTS <- list(
  # ---- Racing or not ----
  heavy_legs = function(ctx) {
    a <- any_of_them(filter(ctx$fit, squad == "wc", energy < 65))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("My legs are gone. Can I stay home this week?", "I'm skiing on empty. One week without a bib would help."),
           option("Stay home", "Thank you. I'll be back next week.", energy_by(a$fullName, 18), mood_by(a$fullName, 8), away_for(a$fullName, 1)),
           option("We need you", "All right. If you say so.", mood_by(a$fullName, -8)))
  },
  altitude = function(ctx) {
    if (ctx$to_champs %in% 0:3 || ctx$left < 4) return(NULL)
    a <- any_of_them(filter(ctx$fit, squad == "wc", energy >= 55))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("Two weeks up in the mountains now, and I'd fly in the second half of the season.", "I always came back from altitude a different skier. Give me two weeks."),
           option("Pack your bags", "You'll see me on the glacier.", away_for(a$fullName, 2),
                  later(2, "The air down here feels like cheating.", a$fullName, form_by(a$fullName, 4, "ski"), base_by(a$fullName, 0.5, "ski"))),
           option("Race here", "Then I'll race.", mood_by(a$fullName, -4)))
  },
  champs_focus = function(ctx) {
    if (!ctx$to_champs %in% 1:2 || !any(ctx$now$series == "World Cup")) return(NULL)
    a <- any_of_them(slice_max(filter(ctx$fit, squad == "wc"), overall_rating, n = 4, with_ties = FALSE))
    if (is.null(a)) return(NULL)
    moment(a$fullName, paste0("I want to skip this World Cup. All I think about is the ", ctx$champs, "."),
           option("Skip it", "I'll be ready.", away_for(a$fullName, 1), energy_by(a$fullName, 6),
                  later(ctx$to_champs, "I've never been this ready.", a$fullName, form_by(a$fullName, 2.5))),
           option("We need the points", "Every race, then.", mood_by(a$fullName, -6)))
  },
  never_rest = function(ctx) {
    all <- bind_rows(ctx$st$standings$world_cup_m, ctx$st$standings$world_cup_w)
    if (nrow(all) == 0 || ctx$week < 4) return(NULL)
    a <- any_of_them(inner_join(filter(ctx$fit, squad == "wc"), filter(all, rank <= 10, points > 0) |> select(fullName, rank), by = "fullName"))
    if (is.null(a)) return(NULL)
    moment(a$fullName, paste0(say("I'm ", "Me, "), ordinal(a$rank), " in the overall. ", say("No more easy weeks for me. I want it.", "Let me go all in for it.")),
           option("Go for it", "Watch the standings.", mood_by(a$fullName, 6), form_by(a$fullName, 2), energy_by(a$fullName, -16)),
           option("Save something", "You'd better be right.", energy_by(a$fullName, 10), mood_by(a$fullName, -5)))
  },
  home_race = function(ctx) {
    home <- filter(ctx$now, country == ctx$nation, series == "World Cup")
    a    <- if (nrow(home)) any_of_them(filter(ctx$fit, squad == "ibu"))
    out  <- if (!is.null(a)) weakest(ctx, a$gender)
    if (is.null(out)) return(NULL)
    moment(a$fullName, paste0("My whole village is coming to ", home$venue[1], ". Please let me race."), other = out,
           option(paste("Take", first_name(out), "out"), "They made a banner!", list(do = "swap", name = a$fullName, other = out), mood_by(a$fullName, 6), form_by(a$fullName, 1.2)),
           option("The team is set", "I'll have to tell them.", mood_by(a$fullName, -8)))
  },
  old_coach = function(ctx) {
    a <- any_of_them(filter(ctx$fit, squad != "practice", form - day_form(ctx$st, fullName) < 0.5, age >= 22))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("My first coach saw me on TV and noticed something. Can I train at home for a week?", "I'd like a week with the coach who taught me to shoot. Just the two of us."),
           option("Go", "I'd forgotten how simple it can be.", away_for(a$fullName, 1), base_by(a$fullName, 0.4), mood_by(a$fullName, 8)),
           option("Stay with us", "I'll call instead.", mood_by(a$fullName, -4), form_by(a$fullName, 0.4)))
  },

  # ---- Their place in the team ----
  wants_up = function(ctx) {
    good <- filter(ctx$raced, series == "IBU Cup", rank <= 6) |> slice_min(rank, n = 1, by = fullName, with_ties = FALSE)
    a    <- any_of_them(inner_join(filter(ctx$fit, squad == "ibu"), good, by = "fullName"))
    if (is.null(a) || !any(ctx$now$series == "World Cup")) return(NULL)
    out  <- weakest(ctx, a$gender)
    if (is.null(out)) return(NULL)
    moment(a$fullName, paste0(str_to_title(ordinal(a$rank)), " last week. ", say("I'm ready for the World Cup.", "What else do I have to show you?")), other = out,
           option(paste("Take", first_name(out), "out"), "You won't regret it.", list(do = "swap", name = a$fullName, other = out), mood_by(a$fullName, 4)),
           option("Not yet", "Then I'll have to win next time.", mood_by(a$fullName, -7)))
  },
  dropped = function(ctx) {
    a <- any_of_them(filter(ctx$fit, squad == "ibu", map_dbl(fullName, get_mood, state = ctx$st) < 50, overall_rating >= 65,
                            map_lgl(gender, \(g) nation_spots(ctx$nation, g, nation_pool(ctx$st)) > 0)))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("Back in the IBU Cup. Was that it for me?", "Do you still see me in the World Cup? Be honest."),
           option("You'll get your chance", "I'll hold you to that.", mood_by(a$fullName, 14),
                  list(do = "promise", kind = "chance", name = a$fullName, until = ctx$week + 3)),
           option("Earn it", "",
                  perhaps(0.5, list(form_by(a$fullName, 2.5), mood_by(a$fullName, 4)), list(mood_by(a$fullName, -10)), "Watch me.", "So that's how it is.")))
  },
  last_leg = function(ctx) {
    race <- relay_now(ctx)
    if (is.null(race)) return(NULL)
    a    <- any_of_them(filter(ctx$fit, gender == race$gender, squad == "wc") |> slice_max(overall_rating, n = 3, with_ties = FALSE))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("Give me the last leg of the relay. I want to be the one who brings it home.", "When the relay comes down to the last shooting, I want it to be me out there."),
           option("It's yours", "I won't look back once.", mood_by(a$fullName, 7), form_by(a$fullName, 0.8),
                  list(do = "promise", kind = "anchor", name = a$fullName, series = race$series, round = race$round, gender = race$gender, until = ctx$week)),
           option("I decide on the day", "Fair enough. I'm ready anyway.", mood_by(a$fullName, -4)))
  },
  skip_relay = function(ctx) {
    race <- relay_now(ctx)
    if (is.null(race)) return(NULL)
    a    <- filter(ctx$fit, gender == race$gender, squad == "wc") |> slice_max(overall_rating, n = 1, with_ties = FALSE)
    if (nrow(a) == 0) return(NULL)
    moment(a$fullName, "I'd like to skip the relay and save my legs for my own races.",
           option("Skip it", "Thanks. I'll make it count.", mood_by(a$fullName, 6), form_by(a$fullName, 0.8, "ski"),
                  list(do = "promise", kind = "no_relay", name = a$fullName, series = race$series, round = race$round, gender = race$gender, until = ctx$week)),
           option("The team comes first", "Fine. I'll be there.", mood_by(a$fullName, -6)))
  },
  grown_ups = function(ctx) {
    good <- filter(ctx$raced, series == JUNIOR, rank <= 10) |> slice_min(rank, n = 1, by = fullName, with_ties = FALSE)
    a    <- any_of_them(inner_join(filter(ctx$fit, squad == "junior"), good, by = "fullName"))
    if (is.null(a)) return(NULL)
    moment(a$fullName, paste0(str_to_title(ordinal(a$rank)), " among the juniors. I want to find out how good the others are."),
           option("Race the IBU Cup", "I'll start behind someone fast and hang on.", list(do = "join", name = a$fullName, squad = "ibu"), mood_by(a$fullName, 9), energy_by(a$fullName, -8)),
           option("Win there first", "", perhaps(0.6, list(base_by(a$fullName, 0.5), mood_by(a$fullName, 2)), list(mood_by(a$fullName, -8)), "Then I will.", "I thought I had shown enough.")))
  },
  junior_worlds = function(ctx) {
    if (!any(ctx$now$series == JUNIOR & ctx$now$round == JUNIOR_WORLDS)) return(NULL)
    a <- any_of_them(filter(ctx$fit, squad == "ibu", is_junior(age)))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "The Junior Worlds are this week. I could win a medal there, or keep fighting for places here.",
           option("Go for the medal", "I'll bring one back.", list(do = "join", name = a$fullName, squad = "junior"), mood_by(a$fullName, 9), form_by(a$fullName, 0.8)),
           option("Stay in the IBU Cup", "The big ones teach me more anyway.", base_by(a$fullName, 0.4), mood_by(a$fullName, -4)))
  },
  helper = function(ctx) {
    a     <- any_of_them(filter(ctx$fit, age >= 30, squad %in% c("ibu", "practice")))
    young <- if (!is.null(a)) filter(ctx$team, is_junior(age))$fullName
    if (length(young) == 0) return(NULL)
    moment(a$fullName, "I know my best races are behind me. Let me teach the juniors what I know.",
           option("They're all yours", "They already ask more questions than I can answer.", base_by(young, 0.4), energy_by(a$fullName, -20), mood_by(a$fullName, 6)),
           option("I need you racing", "Really? Then let's go.", form_by(a$fullName, 2), mood_by(a$fullName, 4)))
  },

  # ---- On the range ----
  fast_hands = function(ctx) {
    a <- any_of_them(filter(ctx$fit, squad != "practice", stand_rating >= 55))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("I lose ten seconds on the mat in every standing. Let me shoot faster.", "The best are gone from the mat while I'm still breathing. I want to be that quick."),
           option("Shoot faster", "", perhaps(0.5, list(form_by(a$fullName, 3.5, "stand"), mood_by(a$fullName, 4)), list(form_by(a$fullName, -3, "stand")), "Bang, bang, bang. Gone.", "I'm fast. The targets just don't fall.")),
           option("Hits first", "Slow is fine, as long as they fall.", form_by(a$fullName, 0.8, "stand"), mood_by(a$fullName, -2)))
  },
  new_position = function(ctx) {
    if (ctx$to_champs %in% 0:3 || ctx$left < 4) return(NULL)
    a <- any_of_them(filter(ctx$fit, stand_rating < prone_rating - 3 | stand_rating < 65))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "I want to rebuild my standing position from scratch. It'll be ugly for a few weeks.",
           option("Rebuild it", "Don't look at the results for now.", form_by(a$fullName, -3, "stand"),
                  later(3, "It clicked. I don't sway any more.", a$fullName, base_by(a$fullName, 2.2, "stand"), form_by(a$fullName, 2, "stand"))),
           option("Not this winter", "In spring, then.", form_by(a$fullName, 0.6, "stand")))
  },
  bad_shooting = function(ctx) {
    bad <- filter(ctx$raced, race_type %in% c("SP", "IN", "SI", "PU", "MS"), total_misses >= if_else(race_type %in% c("SP", "SI"), 4, 6)) |> slice_max(total_misses, n = 1, by = fullName, with_ties = FALSE)
    a   <- any_of_them(inner_join(ctx$fit, bad, by = "fullName"))
    if (is.null(a)) return(NULL)
    moment(a$fullName, paste(a$total_misses, say("misses. I see them when I close my eyes.", "misses. I counted every one of them on the penalty loop.")),
           option("Back to the range", "Two hundred shots a day, then.", form_by(a$fullName, 2, c("prone", "stand")), energy_by(a$fullName, -14)),
           option("Forget it", "", perhaps(0.55, list(mood_by(a$fullName, 9), form_by(a$fullName, 1)), list(form_by(a$fullName, -1.5, c("prone", "stand"))), "Forget what?", "I tried. They're still there.")))
  },
  windy_range = function(ctx) {
    a <- any_of_them(filter(ctx$fit, squad != "practice", energy >= 60))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("As soon as the flags move, I'm lost. What do I do?", "I had the wind from the left, then the right, then the left. I'm guessing out there."),
           option("Train in the wind", "I'll wait for the worst days.", energy_by(a$fullName, -12), base_by(a$fullName, 0.5, c("prone", "stand"))),
           option("Trust your sights", "One thing less to think about.", form_by(a$fullName, 1.3, "prone"), form_by(a$fullName, -0.5, "stand")))
  },
  new_rifle = function(ctx) {
    a <- any_of_them(filter(ctx$fit, (prone_form + stand_form) / 2 < 0.5))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("I tried a new rifle stock. It feels different. Better, I think.", "A rifle maker built me a new stock. Do I dare race with it?"),
           option("Use it", "", perhaps(0.55, list(form_by(a$fullName, 2.5, c("prone", "stand")), mood_by(a$fullName, 4)), list(form_by(a$fullName, -2, c("prone", "stand"))),
                                        "It fits like a glove.", "I can't find my position.")),
           option("Not mid-season", "Next summer, then.", mood_by(a$fullName, -3)))
  },
  better_barrel = function(ctx) {
    a <- if ((ctx$st$money$saved %||% 0) >= 1) any_of_them(filter(ctx$fit, squad == "wc"))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "There's a barrel that groups better in the cold than mine. It isn't cheap.",
           option("Buy it for 1 coin", "Five shots, one hole.", list(do = "money", by = -1), base_by(a$fullName, 1.2, c("prone", "stand"))),
           option("Yours is fine", "It's the shooter, not the barrel. I know.", mood_by(a$fullName, -3)))
  },
  trembling = function(ctx) {
    a <- any_of_them(filter(ctx$fit, squad == "wc", age <= 25))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("At the last standing the whole stadium goes quiet and my knees start shaking.", "In training I hit everything. With ten thousand people behind me I can't feel my finger."),
           option("Take your time", "Breathe. Then shoot.", form_by(a$fullName, 2, "stand"), form_by(a$fullName, -1.2, "ski")),
           option("Learn to love it", "", perhaps(0.5, list(base_by(a$fullName, 1.2, "stand"), mood_by(a$fullName, 8)), list(mood_by(a$fullName, -7), form_by(a$fullName, -1, "stand")), "They were cheering for me!", "I wanted to disappear.")))
  },
  only_a_skier = function(ctx) {
    if (ctx$left < 4) return(NULL)
    a <- any_of_them(filter(ctx$fit, ski_rating > (prone_rating + stand_rating) / 2 + 8))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("Everyone calls me the skier who can't shoot. Give me a month on the range.", "I ski past them all and then they pass me on the loop. I want to change that."),
           option("Shoot, shoot, shoot", "I'll bring my own mat.", base_by(a$fullName, -0.6, "ski"), later(3, "Now they'll have to find another nickname.", a$fullName, base_by(a$fullName, 1.6, c("prone", "stand")))),
           option("Ski even faster", "Then I'll need a big lead.", base_by(a$fullName, 0.6, "ski"), energy_by(a$fullName, -8)))
  },

  # ---- On skis ----
  only_a_shooter = function(ctx) {
    a <- any_of_them(filter(ctx$fit, (prone_rating + stand_rating) / 2 > ski_rating + 6, energy >= 60))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("I hit everything and they still beat me. I have to ski more.", "Ten out of ten, and I was a minute behind. It's my legs."),
           option("More kilometres", "See you at dawn.", base_by(a$fullName, 1, "ski"), base_by(a$fullName, -0.5, c("prone", "stand")), energy_by(a$fullName, -18)),
           option("Shooting is your weapon", "Then let them miss.", form_by(a$fullName, 1.8, c("prone", "stand")), mood_by(a$fullName, 2)))
  },
  new_technique = function(ctx) {
    if (ctx$to_champs %in% 0:3 || ctx$left < 4) return(NULL)
    a <- any_of_them(filter(ctx$fit, age <= 27))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "I waste power on every climb. I'd like to change my technique, but I'll be slower before I'm faster.",
           option("Change it", "Left, right, left. Like a beginner.", form_by(a$fullName, -2.8, "ski"),
                  later(3, "The climbs feel shorter now.", a$fullName, base_by(a$fullName, 1.3, "ski"), form_by(a$fullName, 1.5, "ski"))),
           option("Keep skiing your way", "It got me this far.", form_by(a$fullName, 0.6, "ski")))
  },
  first_lap = function(ctx) {
    a <- any_of_them(filter(ctx$fit, squad %in% c("wc", "ibu"), energy >= 60))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("I always have something left at the finish. Let me go out hard this week.", "I'm tired of being sensible. I want to ski the first lap like the last."),
           option("Go out hard", "", perhaps(0.5, list(form_by(a$fullName, 3, "ski"), energy_by(a$fullName, -8)), list(form_by(a$fullName, -1.5, "ski"), energy_by(a$fullName, -14)), "I found another gear.", "The last climb had no end.")),
           option("Stay patient", "I'll be there on the last lap.", energy_by(a$fullName, 5), form_by(a$fullName, 0.4, "ski")))
  },
  sprint_finish = function(ctx) {
    close <- filter(ctx$raced, race_type %in% c("PU", "MS"), rank %in% 4:8) |> slice_min(rank, n = 1, by = fullName, with_ties = FALSE)
    a     <- any_of_them(inner_join(ctx$fit, close, by = "fullName"))
    if (is.null(a)) return(NULL)
    moment(a$fullName, paste0(str_to_title(ordinal(a$rank)), " again. When it comes to a sprint, I'm always the one who loses."),
           option("Train your sprint", "Twenty times up the finish straight.", base_by(a$fullName, 0.5, "ski"), form_by(a$fullName, 1.2, "ski"), energy_by(a$fullName, -15)),
           option("Leave them earlier", "", perhaps(0.5, list(form_by(a$fullName, 2.2, "ski"), mood_by(a$fullName, 5)), list(form_by(a$fullName, -1, "ski"), mood_by(a$fullName, -3)), "They never saw me go.", "They were on my skis the whole way.")))
  },
  extra_hours = function(ctx) {
    a <- any_of_them(filter(ctx$fit, age <= 23, energy >= 65))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("Let me do extra hours. I want to get there faster.", "The older ones train twice as much as I do. I can take it, too."),
           option("Do it", "", perhaps(0.7, list(base_by(a$fullName, 0.8), energy_by(a$fullName, -15), mood_by(a$fullName, 5)),
                                       list(base_by(a$fullName, 0.2), form_by(a$fullName, -2), energy_by(a$fullName, -25)),
                                       "I can feel it already.", "I fell asleep in my ski boots.")),
           option("Be patient", "Everyone tells me that.", mood_by(a$fullName, -5)))
  },

  # ---- Head and heart ----
  slump = function(ctx) {
    a <- any_of_them(filter(ctx$fit, form - day_form(ctx$st, fullName) <= -1.5, squad != "practice"))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("Nothing works at the moment. I don't know why.", "I train like I always do and I'm slower every week."),
           option("Take a week off", "Maybe that's what I need.", away_for(a$fullName, 1), energy_by(a$fullName, 12), mood_by(a$fullName, 8), form_by(a$fullName, 1.5)),
           option("Race through it", "",
                  perhaps(0.45, list(form_by(a$fullName, 3), mood_by(a$fullName, 8)), list(form_by(a$fullName, -0.8), mood_by(a$fullName, -7)),
                          "Something clicked today.", "It's getting worse.")))
  },
  honest_answer = function(ctx) {
    a <- any_of_them(filter(ctx$fit, squad == "wc", between(overall_rating, 76, 91), age <= 31))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "Tell me honestly. Can I win a World Cup race?",
           option("Yes, you can", "", perhaps(0.6, list(mood_by(a$fullName, 10), form_by(a$fullName, 1.8)), list(mood_by(a$fullName, 3), form_by(a$fullName, -1.5)), "Then I will.", "Now I think about nothing else.")),
           option("Not yet", "", perhaps(0.5, list(base_by(a$fullName, 0.7), mood_by(a$fullName, 2)), list(mood_by(a$fullName, -9)), "Thanks. What do I have to work on?", "I shouldn't have asked.")))
  },
  the_goal = function(ctx) {
    if (ctx$week > 3 || !isTRUE(ctx$to_champs >= 2)) return(NULL)
    a <- any_of_them(slice_max(filter(ctx$fit, squad == "wc"), overall_rating, n = 6, with_ties = FALSE) |> filter(map_lgl(fullName, \(n) is.null(ctx$st$peaks[[n]]))))
    if (is.null(a)) return(NULL)
    moment(a$fullName, paste0("I can't be at my best all winter. Do I build up for the ", ctx$champs, ", or for the end of the season?"),
           option(paste("The", ctx$champs), "Circled in my calendar.", list(do = "peak", name = a$fullName, plan = "champs")),
           option("The final weeks", "When the others are tired, I'll come.", list(do = "peak", name = a$fullName, plan = "finish")))
  },
  big_nerves = function(ctx) {
    if (!ctx$to_champs %in% 0:1) return(NULL)
    a <- any_of_them(slice_max(filter(ctx$fit, squad == "wc"), overall_rating, n = 5, with_ties = FALSE))
    if (is.null(a)) return(NULL)
    moment(a$fullName, paste0("What if I'm not ready for the ", ctx$champs, "? I could still do a few hard sessions."),
           option("Do them", "One last push.", form_by(a$fullName, 1.8), energy_by(a$fullName, -16)),
           option("You are ready", "", perhaps(0.6, list(mood_by(a$fullName, 10), form_by(a$fullName, 1.2)), list(mood_by(a$fullName, -6)), "You're right. I am.", "I didn't sleep last night.")))
  },
  all_in = function(ctx) {
    if (!ctx$to_champs %in% c(0, -1)) return(NULL)
    a <- any_of_them(slice_max(filter(ctx$fit, squad == "wc", energy >= 45), overall_rating, n = 5, with_ties = FALSE))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "I've waited for this week all year. I want to leave everything out there.",
           option("Leave it all", "Nothing left to save.", form_by(a$fullName, 2.8), energy_by(a$fullName, -22)),
           option("Keep a cool head", "One race at a time.", form_by(a$fullName, 0.8, c("prone", "stand")), energy_by(a$fullName, 8)))
  },
  in_demand = function(ctx) {
    a <- any_of_them(filter(ctx$fit, fullName %in% ctx$raced$fullName[ctx$raced$rank <= 3 & ctx$raced$series %in% c("World Cup", CHAMPS)]))
    if (is.null(a) || is.null(ctx$st$money)) return(NULL)
    moment(a$fullName, "Since the podium my phone doesn't stop. Ski makers, television, everybody. It would bring in money.",
           option("Take the calls", "I've smiled for three days.", list(do = "money", by = 1), form_by(a$fullName, -1.2), energy_by(a$fullName, -14)),
           option("Turn the phone off", "Silence. Lovely.", form_by(a$fullName, 1), energy_by(a$fullName, 5)))
  },
  homesick = function(ctx) {
    a <- any_of_them(filter(ctx$fit, squad != "practice", age <= 25, mood < 62, ctx$week >= 3))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "Another hotel, another range. I haven't slept in my own bed since November.",
           option("Go home for a week", "I'll be back with clean socks.", away_for(a$fullName, 1), mood_by(a$fullName, 14), energy_by(a$fullName, 12)),
           option("Hang in there", "", perhaps(0.45, list(mood_by(a$fullName, 5), base_by(a$fullName, 0.3)), list(mood_by(a$fullName, -9), form_by(a$fullName, -1)), "It's not so bad once I'm on skis.", "I count the days.")))
  },
  harder_or_softer = function(ctx) {
    a <- any_of_them(filter(ctx$fit, age >= 28, energy >= 50))
    if (is.null(a)) return(NULL)
    moment(a$fullName, "I know my body by now. Let me write my own training plan.",
           option("Write it", "", perhaps(0.6, list(form_by(a$fullName, 2.2), mood_by(a$fullName, 8), energy_by(a$fullName, 6)), list(form_by(a$fullName, -1.5), energy_by(a$fullName, -10)), "I should have asked years ago.", "I did too much. As always.")),
           option("Stick to ours", "You're the coach.", base_by(a$fullName, 0.3), mood_by(a$fullName, -5)))
  },
  too_strict = function(ctx) {
    coach <- detect(ctx$st$staff, \(x) x$trait == "strict")
    a     <- if (!is.null(coach)) any_of_them(filter(ctx$fit, squad != "practice"))
    if (is.null(a)) return(NULL)
    moment(a$fullName, paste0(coach$name, " has us out there before sunrise every day. Can you talk to them?"),
           option("I'll talk to them", "We got to sleep in today!", energy_by(ctx$team$fullName, 8), mood_by(ctx$team$fullName, 4), base_by(ctx$team$fullName, -0.2)),
           option("It makes you better", "It had better.", base_by(ctx$team$fullName, 0.25), energy_by(ctx$team$fullName, -4), mood_by(a$fullName, -6)))
  },
  last_season = function(ctx) {
    a <- any_of_them(filter(ctx$team, age >= 32, ctx$week >= 6, !fullName %in% c(ctx$st$team_life$farewell, ctx$st$team_life$staying)))
    if (is.null(a)) return(NULL)
    moment(a$fullName, say("I think this is my last season.", "My skis are ready for another ten years. I'm not so sure about me."),
           option("One more year", "", perhaps(0.55 * 0.4^years_talked_round(ctx$st, a$fullName), list(mood_by(a$fullName, 8), list(do = "staying", name = a$fullName)), list(mood_by(a$fullName, -4)),
                                               "You're right. I'm not done.", "I'll think about it.")),
           option("Make it a good one", "Then I'll go out with a bang.", mood_by(a$fullName, 15), form_by(a$fullName, 2), list(do = "farewell", name = a$fullName)))
  }
)

# ---- Playing them ------------------------------------------------------------

# Maybe a moment for the week that starts now. An unanswered one from last week is over.
next_moment <- function(st, chance = MOMENT_CHANCE) {
  old <- st$team_life$moment
  if (!is.null(old) && is.null(old$reply) && is.null(old$coach)) st <- change_mood(st, old$who, IGNORED, paste0(old$text, "\u201d You never answered."))
  st$team_life$moment <- NULL
  # What was started some weeks ago shows now
  due <- map_lgl(st$team_life$later, \(x) x$week <= st$time$week)
  for (x in st$team_life$later[due]) {
    st <- reduce(x$effects, apply_effect, .init = add_news(st, x$who, x$text))
  }
  st$team_life$later <- st$team_life$later[!due]
  asked <- coach_question(st)
  if (!is.null(asked)) {
    st$team_life$moment      <- asked
    st$team_life$coach_asked <- c(st$team_life$coach_asked, asked$id)
    st$team_life$asked       <- c(asked$who, asked$other)
    return(st)
  }
  if (runif(1) > chance || nrow(filter(st$calendar$race_calendar, week == st$time$week)) == 0) return(st)
  ctx <- moment_context(st)
  if (nrow(ctx$team) == 0) return(st)
  open <- sample(setdiff(names(MOMENTS), st$team_life$seen))
  last <- map_dbl(open, \(id) st$moments_seen[[id]] %||% 0)
  for (id in open[order(last)]) {
    found <- MOMENTS[[id]](ctx)
    if (is.null(found)) next
    st$team_life$moment <- c(list(id = id), found)
    st$team_life$seen   <- c(st$team_life$seen, id)
    st$moments_seen[[id]] <- current_season(st)
    st$team_life$asked  <- c(found$who, found$other)
    return(st)
  }
  st
}

answer_moment <- function(st, choice) {
  m <- st$team_life$moment
  if (is.null(m) || !is.null(m$reply) || !choice %in% seq_along(m$options)) return(st)
  chosen <- m$options[[choice]]
  away   <- away_now(st)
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
      # What they asked for and what they were told
      if (e$do == "mood" && is.null(e$why) && is.null(m$coach)) e$why <- paste0(m$text, "\u201d You said \u201c", chosen$label)
      st <- apply_effect(st, e)
    }
  }
  # A coach who picks the squads finds someone for a free place
  if (runs_job(st, "squads") && !setequal(away, away_now(st))) st <- coach_squads(st)
  # Only the answer is kept, not what the other one would have done
  st$team_life$moment <- list(id = m$id, coach = m$coach, who = m$who, other = m$other, text = m$text, answer = chosen$label, reply = reply)
  st
}

apply_effect <- function(st, e) {
  change_dev <- function(change) {
    for (n in e$name) st$athlete_development[[n]] <<- change(get_dev(st, n))
    st
  }
  life <- st$team_life
  switch(e$do,
    mood   = change_mood(st, e$name, e$by, e$why),
    energy = change_dev(\(d) { d$energy <- clamp(d$energy + e$by, 0, 100); d }),
    form   = change_dev(\(d) { d$form[e$skills] <- limit_form(d$form[e$skills] + e$by); d }),
    base   = change_dev(\(d) { d$base[e$skills] <- d$base[e$skills] + e$by; d }),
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
      gone <- if (is.list(life$away)) set_names(rep(st$time$week, length(away_now(st))), away_now(st)) else life$away
      gone[e$name]      <- st$time$week + (e$weeks %||% 1) - 1
      st$team_life$away <- gone
      st
    },
    join = {
      for (g in names(st$roster$assignments)) {
        s <- st$roster$assignments[[g]]
        if (!e$name %in% unlist(s)) next
        s    <- map(s, setdiff, e$name)
        full <- length(s[[e$squad]]) >= own_places_in(st, g)[[e$squad]]
        if (full) {
          team <- filter(current_athletes(own_athletes(st), st), fullName %in% s[[e$squad]])
          out  <- team$fullName[which.min(team$overall_rating)]
          s[[e$squad]] <- setdiff(s[[e$squad]], out)
          s$practice   <- c(s$practice, out)
        }
        s[[e$squad]] <- c(s[[e$squad]], e$name)
        st$roster$assignments[[g]] <- s
      }
      st
    },
    later = {
      st$team_life$later <- c(life$later, list(list(week = st$time$week + e$weeks, who = e$who, text = e$text, effects = e$effects)))
      st
    },
    peak = {
      st$peaks[[e$name]] <- e$plan
      st
    },
    promise = {
      st$team_life$promises <- c(life$promises, list(e[names(e) != "do"]))
      st
    },
    farewell = { st$team_life$farewell <- union(life$farewell, e$name); st },
    staying  = { st$team_life$staying  <- union(life$staying, e$name); st },
    money    = {
      st$money$saved <- max(0, (st$money$saved %||% 0) + e$by)
      st
    },
    st
  )
}
