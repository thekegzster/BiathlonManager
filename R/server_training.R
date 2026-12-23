# Career "Training" tab: weekly focus, recommendations and season objectives.

FOCUS_CHOICES <- c(
  "Volume Training"   = "volume",
  "Intensity Work"    = "intensity",
  "Shooting Practice" = "shooting",
  "Race Preparation"  = "race_prep",
  "Active Recovery"   = "recovery",
  "Rest"              = "rest"
)

FOCUS_LABELS <- c(
  volume    = "Volume",
  intensity = "Intensity",
  shooting  = "Shooting",
  race_prep = "Race Prep",
  recovery  = "Recovery",
  rest      = "Rest"
)

FOCUS_DESC <- c(
  volume    = "Builds base fitness. Good early-season foundation. Moderate fatigue.",
  intensity = "Sharpens ski speed significantly. Highest OT risk \u2014 use before peaking.",
  shooting  = "Improves prone & standing accuracy. Low fatigue, sustainable.",
  race_prep = "Taper block: drops fatigue, raises form. Use 1-2 weeks before target races.",
  recovery  = "Cuts fatigue significantly. Some fitness loss. Essential after hard blocks.",
  rest      = "Full rest. Biggest fatigue drop, most fitness loss. Forced when injured."
)

FOCUS_COLORS <- c(
  volume    = "#e8a838",
  intensity = "#e05c5c",
  shooting  = "#5c9ee0",
  race_prep = "#7ec87e",
  recovery  = "#9b7fd4",
  rest      = "#888888"
)

# Suggested focus for the coming week, with the reason shown to the player.
recommend_focus <- function(dev, archetype, weeks_to_peak) {
  fitness <- dev$fitness
  fatigue <- dev$fatigue
  ot      <- dev$overtraining
  status  <- dev$status

  if (identical(status, "injured")) return(list(focus = "rest",     reason = "Forced — injured"))
  if (identical(status, "ill"))     return(list(focus = "recovery", reason = "Forced — ill"))

  if (ot > 0.50) return(list(focus = "rest",     reason = "Critical overtraining — must rest immediately"))
  if (ot > 0.35) return(list(focus = "recovery", reason = "High overtraining risk — ease off"))
  if (fatigue > 0.72) return(list(focus = "recovery", reason = "Very high fatigue — recovery needed"))

  if (!is.null(weeks_to_peak)) {
    if (weeks_to_peak == 0)
      return(list(focus = "race_prep", reason = "Race week — stay sharp and fresh"))
    if (weeks_to_peak <= 2)
      return(list(focus = "race_prep", reason = paste0("Target race in ", weeks_to_peak, " week(s) — taper now")))
  }

  if (fitness < 0.42) {
    if (archetype == "marksman") return(list(focus = "shooting", reason = "Build shooting base before heavy training"))
    return(list(focus = "volume", reason = "Low fitness — build aerobic base"))
  }

  if (fatigue < 0.28 && fitness > 0.50) {
    if (archetype == "sprinter")   return(list(focus = "intensity", reason = "Fresh and fit — push hard for speed gains"))
    if (archetype == "marksman")   return(list(focus = "shooting",  reason = "Peak condition for technical shooting work"))
    if (archetype == "endurance")  return(list(focus = "volume",    reason = "Good condition — load up on volume"))
  }

  strong <- ARCHETYPE_INFO[[archetype]]$strong
  if (length(strong) > 0 && fatigue < 0.55)
    return(list(focus = strong[1], reason = paste0(ARCHETYPE_INFO[[archetype]]$label, " strength — play to it")))

  if (fatigue > 0.50) return(list(focus = "recovery", reason = "Elevated fatigue — protect the athlete"))
  list(focus = "race_prep", reason = "Maintain race readiness")
}

# Give every squad member an archetype and season objectives.
ensure_archetypes_and_objectives <- function(st) {
  for (nm in squad_names(st)) {
    dev <- get_dev(st, nm)
    if (!is.null(dev$archetype) && !is.null(dev$objectives)) next

    if (is.null(dev$archetype)) {
      ath <- combined_df[match(nm, combined_df$fullName), ]
      dev$archetype <- assign_archetype(ath$ski_rating, ath$shoot_accuracy_rating,
                                        ath$shoot_speed_rating, ath$overall_rating)
    }
    dev$objectives <- dev$objectives %||%
      generate_athlete_objectives(dev$archetype, st$calendar$race_calendar)
    st$athlete_development[[nm]] <- dev
  }
  st
}

focus_input_id <- function(g, name) paste0("training_", g, "_", gsub("[^A-Za-z0-9]", "_", name))

training_card <- function(nm, st, g) {
  dev        <- get_dev(st, nm)
  arch       <- dev$archetype %||% "allrounder"
  arch_info  <- ARCHETYPE_INFO[[arch]]
  is_injured <- dev$status == "injured"
  is_ill     <- dev$status == "ill"
  cur_focus  <- if (is_injured) "rest" else st$training$assignments[[nm]] %||% "race_prep"
  cur_round  <- current_wc_round(st)
  objectives <- dev$objectives
  tlog       <- dev$training_log

  # Stats
  form_pct <- round(dev$form * 100)
  fit_pct  <- round(dev$fitness * 100)
  fat_pct  <- round(dev$fatigue * 100)
  ot       <- dev$overtraining
  ot_pct   <- round(ot * 100)

  form_norm  <- max(0, min(100, round((form_pct - 55) / (120 - 55) * 100)))
  form_color <- if (form_pct >= 105) "var(--green)" else if (form_pct >= 88) "var(--yellow)" else "var(--red)"
  fit_color  <- if (fit_pct  >= 65)  "var(--green)" else if (fit_pct >= 42)  "var(--yellow)" else "var(--red)"
  fat_color  <- if (fat_pct  <= 25)  "var(--green)" else if (fat_pct <= 55)  "var(--yellow)" else "var(--red)"
  ot_color   <- if (ot_pct   <= 20)  "var(--yellow)" else if (ot_pct <= 45)  "#e8a838"       else "var(--red)"

  peak_round    <- objectives$peak$round
  weeks_to_peak <- if (!is.null(peak_round)) max(0L, peak_round - cur_round)
  rec           <- recommend_focus(dev, arch, weeks_to_peak)

  # Status badge
  status_badge <- if (is_injured) {
    wks <- dev$injury_weeks_left
    tags$span(class = "training-status-badge training-status-badge--injured",
      paste0("\u26a0 INJURED \u2014 ", wks, " wk", if (wks != 1) "s" else "", " left"))
  } else if (is_ill) {
    wks <- dev$illness_weeks_left
    tags$span(class = "training-status-badge training-status-badge--ill",
      paste0("\ud83e\udd22 ILL \u2014 ", wks, " wk", if (wks != 1) "s" else "", " left"))
  } else {
    tags$span(class = "training-status-badge training-status-badge--healthy", "\u2713 Healthy")
  }

  # Bar helper
  make_bar <- function(fill_pct, bar_color, label, value_text) {
    tags$div(class = "form-bar-wrap", style = "margin-bottom:5px;",
      tags$div(class = "form-bar-label", label),
      tags$div(class = "form-bar",
        tags$div(class = "form-bar-fill", style = paste0("width:", fill_pct, "%; background:", bar_color, ";"))
      ),
      tags$div(style = paste0("font-size:11px; font-weight:700; color:", bar_color, ";"), value_text)
    )
  }

  # Training log sparkline (last 8 weeks as colored dots)
  log_ui <- if (length(tlog) > 0) {
    dots <- lapply(rev(tlog), function(entry) {
      tags$div(
        class = "tlog-dot",
        style = paste0("background:", FOCUS_COLORS[entry$focus], "; opacity:", max(0.4, entry$form / 120), ";"),
        title = paste0(FOCUS_LABELS[entry$focus], " — Form: ", entry$form, "%")
      )
    })
    tags$div(class = "training-log-row",
      tags$span(class = "training-log-label", "Recent:"),
      tags$div(class = "training-log-dots", dots)
    )
  }

  # Objectives
  make_objective <- function(label, progress_pct, done) {
    cls <- if (done) "training-obj training-obj--done" else "training-obj"
    icon <- if (done) "\u2713" else "\u25cb"
    tags$div(class = cls,
      tags$div(class = "training-obj-label",
        tags$span(class = "training-obj-icon", icon),
        tags$span(label)
      ),
      if (!done) {
        tags$div(class = "form-bar", style = "height:4px; margin-top:3px;",
          tags$div(class = "form-bar-fill",
            style = paste0("width:", round(min(100, max(0, progress_pct))), "%;",
                           " background: var(--accent);"))
        )
      }
    )
  }

  # Progress towards an objective in percent
  progress <- function(value, target) min(100, value / target * 100)
  skill_bonus <- if (identical(objectives$skill$type, "shooting")) {
    max(dev$prone_bonus, dev$stand_bonus)
  } else dev$ski_bonus

  objectives_ui <- tags$div(class = "training-objectives",
    tags$div(class = "training-objectives-title", "Season Objectives"),
    if (length(objectives) > 0) tagList(
      make_objective(objectives$peak$label,  progress(cur_round, peak_round), objectives$peak$done),
      make_objective(objectives$skill$label, progress(skill_bonus, objectives$skill$target), objectives$skill$done),
      make_objective(objectives$load$label,  progress(objectives$load$weeks_clean, objectives$load$target), objectives$load$done)
    )
  )

  # Focus selector
  focus_select_ui <- if (is_injured) {
    tagList(
      tags$div(style = "font-size:11px; color:var(--text-dim); margin-bottom:4px;", "Training focus:"),
      tags$div(
        style = "padding:6px 10px; border-radius:6px; font-size:13px; background:rgba(255,255,255,0.05); color:#888; border:1px solid #444;",
        "\ud83d\udecc Rest (forced — injured)"
      )
    )
  } else {
    tagList(
      selectInput(focus_input_id(g, nm), label = tags$span(style = "font-size:11px; color:var(--text-dim);", "Training focus:"),
        choices = FOCUS_CHOICES, selected = cur_focus, width = "100%"),
      # Recommendation callout
      tags$div(class = "training-rec",
        tags$span(class = "training-rec-icon", "\ud83d\udca1"),
        tags$span(class = "training-rec-focus",
          paste0(FOCUS_LABELS[rec$focus], ":")),
        tags$span(class = "training-rec-reason", rec$reason)
      ),
      tags$div(style = "font-size:11px; color:var(--text-dim); margin-top:4px;",
        FOCUS_DESC[cur_focus])
    )
  }

  # OT warning
  ot_warning <- if (ot > 0.10) {
    tags$div(class = "training-ot-warning",
      style = paste0("color:", ot_color, "; font-size:11px; font-weight:600;",
                     " margin-top:4px; padding:3px 6px; border-radius:4px;",
                     " background:rgba(255,255,255,0.05); border:1px solid ", ot_color, ";"),
      paste0("\u26a1 Overtraining Risk: ", ot_pct, "%",
        if (ot_pct >= 45) " — CRITICAL" else if (ot_pct >= 30) " — HIGH" else if (ot_pct >= 15) " — Elevated" else "")
    )
  }

  # Context line: peak race distance
  context_ui <- if (!is.null(weeks_to_peak)) {
    wtp_label <- if (weeks_to_peak == 0) "Target race this round!" else paste0(weeks_to_peak, " round(s) until target race")
    tags$div(class = "training-context",
      style = paste0("font-size:11px; color:", if (weeks_to_peak <= 2) "var(--yellow)" else "var(--text-dim)", "; margin-bottom:6px;"),
      paste0("\ud83c\udfc1 ", wtp_label, " \u2014 ", objectives$peak$venue)
    )
  }

  # Card
  card_class <- paste0("training-card",
    if (is_injured) " training-card--injured" else if (is_ill) " training-card--ill" else "")

  tags$div(class = card_class,

    # Header: name + archetype badge
    tags$div(class = "training-card-header",
      tags$div(class = "training-athlete-name", nm),
      tags$div(class = "training-archetype-badge",
        style = paste0("background:", arch_info$color, "22; color:", arch_info$color,
                       "; border:1px solid ", arch_info$color, "55;"),
        paste0(arch_info$icon, " ", arch_info$label)
      )
    ),

    # Sub-header: nation + status
    tags$div(class = "training-card-sub",
      tags$span(class = "training-athlete-sub", paste0(st$roster$nation, " \u2022 ", if (g == "M") "Men" else "Women")),
      status_badge
    ),

    # Archetype description
    tags$div(class = "training-arch-desc", arch_info$desc),

    tags$div(class = "training-card-divider"),

    # Objectives
    objectives_ui,

    tags$div(class = "training-card-divider"),

    # Stats bars
    context_ui,
    make_bar(form_norm, form_color, "Form",    paste0(form_pct, "%")),
    make_bar(fit_pct,   fit_color,  "Fitness", paste0(fit_pct,  "%")),
    make_bar(fat_pct,   fat_color,  "Fatigue", paste0(fat_pct,  "%")),
    ot_warning,

    # Training log
    if (length(tlog) > 0) tagList(tags$div(style = "height:6px;"), log_ui),

    tags$div(class = "training-card-divider"),

    # Focus selector + recommendation
    focus_select_ui
  )
}

server_training <- function(input, output, session, career_state) {

  # Needs the calendar, because objectives name a target race
  observe({
    st <- career_state()
    req(st$roster$nation, st$calendar$race_calendar)
    st2 <- ensure_archetypes_and_objectives(st)
    if (!identical(st2$athlete_development, st$athlete_development)) career_state(st2)
  })

  render_training_cards <- function(g) {
    renderUI({
      st <- career_state()
      req(st)
      nms <- squad_names(st, g)
      if (length(nms) == 0) {
        return(div(
          style = "padding:20px; color:var(--text-dim);",
          paste("No", if (g == "M") "men" else "women",
                "assigned to your squad. Go to My Team to add athletes.")
        ))
      }
      tags$div(class = "training-grid", lapply(nms, training_card, st = st, g = g))
    })
  }
  output$training_cards_m <- render_training_cards("M")
  output$training_cards_w <- render_training_cards("W")

  observeEvent(input$training_save_btn, {
    st    <- req(career_state())
    saved <- 0L
    for (g in c("M", "W")) {
      for (nm in squad_names(st, g)) {
        # No selector exists for injured athletes, or for a tab never opened
        focus <- input[[focus_input_id(g, nm)]]
        if (is.null(focus) || get_dev(st, nm)$status == "injured") next
        st$training$assignments[[nm]] <- focus
        saved <- saved + 1L
      }
    }
    career_state(st)
    session$userData$request_career_save()
    showNotification(paste0("Training plans saved for ", saved, " athletes."),
                     type = "message", duration = 2)
  })
}
