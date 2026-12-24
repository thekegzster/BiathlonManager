# Career "Training" tab: one choice per athlete per week.

# `projected`: energy after next week's races, by athlete.
training_table <- function(st, g, projected) {
  athletes <- own_athletes(st) |>
    filter(fullName %in% squad_names(st, g)) |>
    current_athletes(st) |>
    arrange(desc(overall_rating))
  if (nrow(athletes) == 0) return(div(class = "bm-empty", "No athletes in this squad."))

  plan_buttons <- function(target, selected = "", prefix = "", disabled = FALSE) {
    div(class = "tr-plans", imap(TRAINING_PLANS, function(plan, key) {
      tags$button(
        type = "button", class = paste("tr-plan", if (key == selected) "is-selected"),
        `data-target` = target, `data-plan` = key, disabled = if (disabled) NA,
        onclick = "Shiny.setInputValue('training_pick', {target: this.dataset.target, plan: this.dataset.plan}, {priority: 'event'})",
        paste0(prefix, plan$label)
      )
    }) |> unname())
  }

  athlete_row <- function(a) {
    plan   <- get_plan(st, a$fullName)
    energy <- round(a$energy)
    after  <- round(projected[[a$fullName]])
    skill  <- function(key) {
      div(class = "tr-num", round(a[[paste0(key, "_rating")]]), form_arrow(a[[paste0(key, "_form")]]))
    }
    div(
      class = paste("tr-row", if (a$out) "is-out"),
      div(class = "tr-name", mood_face(a$mood), tags$span(a$fullName), setback_chip(a$setback[[1]])),
      div(class = "tr-num tr-num--dim", if (is.na(a$age)) "\u2013" else a$age),
      div(class = "tr-num tr-num--ovr", round(a$overall_rating)),
      lapply(SKILLS, skill),
      div(
        class = "tr-energy",
        div(class = "form-bar", div(class = "form-bar-fill", style = sprintf(
          "width:%d%%; background:%s;", energy, energy_color(energy)))),
        span(class = "tr-energy__now", style = paste0("color:", energy_color(energy)), energy),
        span(class = "tr-energy__after", style = paste0("color:", energy_color(after)), paste("\u2192", after))
      ),
      plan_buttons(a$fullName, plan, disabled = a$out)
    )
  }

  squad <- function(key, title) {
    rows <- filter(athletes, fullName %in% st$roster$assignments[[g]][[key]])
    if (nrow(rows) == 0) return(NULL)
    div(
      class = "tr-squad",
      div(
        class = "tr-row tr-row--head",
        div(class = "tr-name", title),
        lapply(c("Age", "OVR", "Ski", "Prone", "Stand"), \(x) div(class = "tr-num", x)),
        div(class = "tr-energy", "Energy"),
        plan_buttons(paste0("squad:", g, ":", key), prefix = "All ")
      ),
      lapply(seq_len(nrow(rows)), \(i) athlete_row(rows[i, ]))
    )
  }

  tagList(squad("wc", "World Cup"), squad("ibu", "IBU Cup"), squad("rest", "Resting"))
}

server_training <- function(input, output, session, career_state) {
  projected <- reactive(projected_energy(req(career_state())))
  output$training_m <- renderUI(training_table(req(career_state()), "M", projected()))
  output$training_w <- renderUI(training_table(req(career_state()), "W", projected()))

  # A choice applies to one athlete, or to a whole squad ("squad:M:wc")
  observeEvent(input$training_pick, {
    st   <- req(career_state())
    pick <- input$training_pick
    req(pick$plan %in% names(TRAINING_PLANS))
    part  <- strsplit(pick$target, ":", fixed = TRUE)[[1]]
    names <- if (part[1] == "squad") st$roster$assignments[[part[2]]][[part[3]]] else pick$target
    for (name in intersect(names, squad_names(st))) st$training$assignments[[name]] <- pick$plan
    career_state(st)
    session$userData$request_career_save()
  })
}
