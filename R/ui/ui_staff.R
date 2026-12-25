# The coaches and the scout on the off-season screen and on the Training tab.

coach_card <- function(st, job, coach) {
  hired <- identical(st$staff[[job]]$name, coach$name)
  price <- coach$level * (coach$level + 1) / 2
  now   <- team_levels(st)[[job]]
  tags$button(
    type = "button", class = paste("coach", if (hired) "is-hired"), `aria-pressed` = if (hired) "true" else "false",
    disabled = if (!hired && price - now * (now + 1) / 2 > budget_left(st)) NA, `data-name` = coach$name,
    onclick = sprintf("Shiny.setInputValue('coach_hire', {job: '%s', name: this.dataset.name}, {priority: 'event'})", job),
    span(class = "coach__top", HTML(flag_img(coach$nation, height = 13)), span(class = "coach__name", coach$name), coins(price)),
    span(class = "coach__trait", coach_trait(coach)),
    coach_level(coach$level)
  )
}

coach_level <- function(level) {
  span(class = "scout-pips__row", role = "img", `aria-label` = paste("Level", level, "of", MAX_LEVEL), lapply(seq_len(MAX_LEVEL), \(i) span(class = paste("pip", if (i <= level) "is-left"))))
}

coach_row <- function(st, job) {
  div(class = "budget__row budget__row--coach",
      div(class = "budget__name", DEPARTMENTS[[job]], if (is.null(st$staff[[job]])) span(class = "coach__vacant", "Nobody")),
      div(class = "coaches", lapply(st$offseason$coaches[[job]], \(x) coach_card(st, job, x))))
}

# Who left, and who another nation wants
coach_news <- function(st) {
  offer <- st$offseason$coach_offer
  left  <- st$offseason$coach_left
  if (is.null(offer) && length(left) == 0) return(NULL)
  div(class = "team-day coach-news",
    if (!is.null(offer)) {
      coach  <- st$staff[[offer$job]]
      answer <- function(value, disabled, ...) tags$button(type = "button", class = "hq-moment__option", disabled = if (disabled) NA,
                                                           onclick = sprintf("Shiny.setInputValue('coach_offer', '%s', {priority: 'event'})", value), ...)
      tags$section(class = "hq-moment", HTML(flag_img(offer$nation, height = 34)),
        div(class = "hq-moment__talk", div(class = "hq-moment__who", span(class = "hq-moment__name", coach$name), span(class = "leaving__age", DEPARTMENTS[[offer$job]])),
            div(class = "hq-moment__text", paste0("\u201c", offer$nation, " called. They want me to start in May.\u201d"))),
        div(class = "hq-moment__options", answer("keep", budget_left(st) < offer$pay, "Pay to keep", coins(offer$pay)), answer("go", FALSE, "Let them go")))
    },
    lapply(left, \(x) tags$section(class = "hq-moment is-answered", HTML(flag_img(x$nation, height = 26)),
      div(class = "hq-moment__talk", div(class = "hq-moment__who", span(class = "hq-moment__name", x$name)), div(class = "hq-moment__text", paste0("\u201c", x$why, "\u201d"))),
      div(class = "hq-moment__answer", "Left the team"))))
}

# During the season: who does these `jobs`, and what each of them can take over
coach_strip <- function(st, jobs = setdiff(COACH_JOBS, "juniors")) {
  staff <- st$staff[intersect(jobs, names(st$staff))]
  if (length(staff) == 0) return(NULL)
  div(class = "coach-strip", unname(imap(staff, \(x, job) div(
    class = "coach-strip__coach",
    div(class = "coach-strip__who", HTML(flag_img(x$nation, height = 15)), span(class = "coach__name", x$name), coach_level(x$level),
        span(class = "coach__trait", coach_trait(x))),
    lapply(names(keep(COACH_DUTIES, \(d) d$coach == job)), \(duty) job_switch(st, duty))))))
}

# Who does a job: the player or their coach. `label`: name the job briefly, for other screens
job_switch <- function(st, duty, label = FALSE) {
  coach <- job_coach(st, duty)
  if (is.null(coach)) return(NULL)
  now    <- runs_job(st, duty)
  choice <- function(on, text) tags$button(
    type = "button", class = paste("duty__who", if (on == now) "is-picked"), `aria-pressed` = if (on == now) "true" else "false",
    onclick = sprintf("Shiny.setInputValue('coach_job', {duty: '%s', on: %s}, {priority: 'event'})", duty, tolower(on)), text)
  div(class = paste("duty", if (label) "duty--alone"), role = "group", `aria-label` = COACH_DUTIES[[duty]]$label,
      span(class = "duty__label", COACH_DUTIES[[duty]]$label),
      div(class = "duty__choice", choice(FALSE, "You"), choice(TRUE, coach$name)))
}
