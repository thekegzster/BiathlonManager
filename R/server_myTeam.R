# Career "My Team" tab: World Cup / IBU Cup squads.

TIER_COLORS <- c("#6B7A8D", "#C07030", "#B8C0C8", "#D4AA3A", "#B8E6FF")

# Split a gender's athletes into squads: keep the World Cup picks up to `cap`,
# everyone else races the IBU Cup.
split_squads <- function(wc, ibu, all_ids, cap) {
  wc   <- head(intersect(wc, all_ids), cap)
  rest <- setdiff(all_ids, wc)
  list(wc = wc, ibu = union(intersect(ibu, rest), rest))
}

server_myTeam <- function(input, output, session, career_state) {

  # Only the parts of the save shown here, so unrelated changes don't redraw the squads
  roster   <- reactiveVal(NULL)
  athletes <- reactiveVal(NULL)
  observe({
    roster(career_state()$roster)
    st <- career_state()
    athletes(if (nzchar(norm_code(st$roster$nation))) current_athletes(own_athletes(st), st))
  })

  # Bumped to redraw the squad lists when the player drags in too many athletes
  redraw <- reactiveVal(0L)

  my_team_df <- reactive({
    req(athletes()) |>
      mutate(across(c(overall_rating, ski_rating, shoot_accuracy_rating), round))
  })
  my_team <- function(g) my_team_df() |> filter(gender == g) |> arrange(desc(overall_rating))

  save_squads <- function(g, wc, ibu) {
    st      <- career_state()
    squads  <- split_squads(wc, ibu, my_team(g)$fullName, nation_spots(norm_code(st$roster$nation), g, nation_pool(st)))
    changed <- !identical(squads, st$roster$assignments[[g]])
    if (changed) {
      st$roster$assignments[[g]] <- squads
      career_state(st)
      session$userData$request_career_save()
    }
    squads
  }

  # Make sure every athlete is in a squad; a new career starts with the best
  # athletes in the World Cup
  observe({
    req(my_team_df())
    for (g in c("M", "W")) {
      current <- isolate(career_state())$roster$assignments[[g]]
      if (length(unlist(current)) == 0) current$wc <- my_team(g)$fullName
      isolate(save_squads(g, current$wc, current$ibu))
    }
  })

  # --- Helper: build the draggable "card" label
  athlete_card <- function(row) {
    ski <- as.integer(round(as.numeric(row$ski_rating %||% 0)))
    acc <- as.integer(round(as.numeric(row$shoot_accuracy_rating %||% 0)))

    ski_pct <- paste0(min(100L, max(0L, ski)), "%")
    acc_pct <- paste0(min(100L, max(0L, acc)), "%")

    tags$div(
      class = "mt-card",
      tags$div(
        class = "mt-card__top",
        ovr_badge(row$overall_rating),
        tags$div(class = "mt-card__name", row$fullName, setback_chip(row$setback[[1]]))
      ),
      tags$div(
        class = "mt-card__stats",
        tags$div(
          class = "mt-card__stat",
          tags$span(class = "mt-card__stat-lbl", "SKI"),
          tags$div(class = "mt-card__bar",
            tags$div(class = "mt-card__bar-fill mt-card__bar-fill--ski",
                     style = paste0("width:", ski_pct))
          ),
          tags$span(class = "mt-card__stat-val", as.character(ski))
        ),
        tags$div(
          class = "mt-card__stat",
          tags$span(class = "mt-card__stat-lbl", "ACC"),
          tags$div(class = "mt-card__bar",
            tags$div(class = "mt-card__bar-fill mt-card__bar-fill--acc",
                     style = paste0("width:", acc_pct))
          ),
          tags$span(class = "mt-card__stat-val", as.character(acc))
        )
      )
    )
  }

  squad_column <- function(g, title) {
    df     <- my_team(g)
    cards  <- setNames(lapply(seq_len(nrow(df)), function(i) athlete_card(df[i, ])), df$fullName)
    squads <- roster()$assignments[[g]]
    spots  <- nation_spots(norm_code(roster()$nation), g, nation_pool(isolate(career_state())))
    n_wc   <- length(squads$wc)
    prefix <- paste0("myteam_", tolower(g))

    tags$div(
      class = "mt-assign__col",
      tags$div(
        class = "mt-assign__col-header",
        tags$div(class = "mt-assign__col-title", title),
        tags$div(
          class = "mt-assign__col-cap",
          tags$span(class = "mt-cap__label", if (spots == 0) "IBU Cup nation" else paste0(n_wc, " / ", spots, " WC spots")),
          tags$div(class = "mt-cap__bar",
            tags$div(
              class = paste("mt-cap__fill", if (n_wc >= spots) "mt-cap__fill--full" else "mt-cap__fill--ok"),
              style = paste0("width:", min(100, round(n_wc / max(1, spots) * 100)), "%")
            )
          )
        )
      ),
      sortable::bucket_list(
        header = NULL, group_name = prefix, orientation = "horizontal", class = "mt-bucket",
        sortable::add_rank_list("World Cup", (cards[squads$wc]),  paste0(prefix, "_wc")),
        sortable::add_rank_list("IBU Cup",   (cards[squads$ibu]), paste0(prefix, "_ibu"))
      )
    )
  }

  output$myteam_assignment_ui <- renderUI({
    redraw()
    req(my_team_df())
    tags$div(
      class = "mt-assign",
      tags$div(class = "mt-assign__info", tags$span(class = "mt-assign__tip",
        "Drag athletes between World Cup and IBU squads. World Cup capacity is enforced automatically.")),
      tags$div(class = "mt-assign__grid", squad_column("M", "Men"), squad_column("W", "Women"))
    )
  })

  walk(c("M", "W"), function(g) {
    wc_id  <- paste0("myteam_", tolower(g), "_wc")
    ibu_id <- paste0("myteam_", tolower(g), "_ibu")
    observeEvent(input[[wc_id]], {
      squads <- save_squads(g, input[[wc_id]], input[[ibu_id]])
      if (!identical(squads$wc, as.character(input[[wc_id]]))) redraw(redraw() + 1L)
    }, ignoreInit = TRUE)
  })

  # Shared DT renderer for a gender
  render_squad_dt <- function(g) {
    DT::renderDT({
      wc_ids <- roster()$assignments[[g]]$wc

      df <- my_team_df() |>
        filter(gender == g) |>
        arrange(desc(overall_rating)) |>
        transmute(
          Squad  = ifelse(fullName %in% wc_ids, "WC", "IBU"),
          Name   = fullName,
          Ski    = ski_rating,
          Acc    = shoot_accuracy_rating,
          Prone  = paste0(round(prone  * 100L), "%"),
          Stand  = paste0(round(stand  * 100L), "%"),
          Speed  = shoot_speed_rating,
          OVR    = overall_rating
        )

      DT::datatable(
        df,
        rownames  = FALSE,
        escape    = TRUE,
        selection = list(mode = "single", target = "row"),
        options   = list(
          dom       = "t",
          paging    = FALSE,
          ordering  = TRUE,
          autoWidth = FALSE,
          scrollX   = TRUE,
          order     = list(list(7L, "desc")),
          columnDefs = list(
            list(targets = 0L, className = "dt-center", width = "48px"),
            list(targets = 1L, className = "dt-left",   width = "200px"),
            list(targets = c(2L, 3L, 6L, 7L), className = "dt-right", width = "54px"),
            list(targets = c(4L, 5L),          className = "dt-center", width = "68px")
          )
        ),
        class = "bm-dt bm-dt--myteam bm-dt--squad"
      ) |>
        DT::formatStyle(
          "Squad",
          backgroundColor = DT::styleEqual(
            c("WC", "IBU"),
            c("rgba(212,170,58,0.15)", "rgba(56,189,248,0.10)")
          ),
          color = DT::styleEqual(
            c("WC", "IBU"),
            c("#D4AA3A", "#38bdf8")
          ),
          fontWeight   = "700",
          fontSize     = "11px",
          borderRadius = "4px"
        ) |>
        DT::formatStyle(
          "OVR",
          backgroundColor = DT::styleInterval(
            c(60, 70, 80, 90),
            c("rgba(74,85,104,0.22)",
              "rgba(192,112,48,0.20)",
              "rgba(184,192,200,0.16)",
              "rgba(212,170,58,0.18)",
              "rgba(104,197,234,0.18)")
          ),
          color = DT::styleInterval(c(60, 70, 80, 90), TIER_COLORS),
          fontWeight = "800",
          textAlign  = "center"
        ) |>
        DT::formatStyle(
          c("Ski", "Acc", "Speed"),
          color = DT::styleInterval(c(60, 70, 80, 90), TIER_COLORS)
        )
    }, server = FALSE)
  }

  output$myteam_men   <- render_squad_dt("M")
  output$myteam_women <- render_squad_dt("W")

  # Click a row to open the athlete's profile
  iwalk(c(M = "myteam_men", W = "myteam_women"), function(id, g) {
    observeEvent(input[[paste0(id, "_rows_selected")]], {
      session$userData$go_biathlete(my_team(g)$fullName[input[[paste0(id, "_rows_selected")]]])
    })
  })

  output$myteam_team_header <- renderUI({
    nat <- roster()$nation %||% ""
    req(nzchar(nat))

    flag_src <- paste0("CountryFlags/", nat, ".png")

    tags$div(
      class = "bm-myteam__header",
      tags$div(
        class = "bm-myteam__left",
        tags$div(
          class = "bm-myteam__flagwrap",
          tags$img(src = flag_src, class = "bm-flag", alt = nat)
        ),
        tags$div(
          tags$div(class = "bm-myteam__label", "My Team"),
          tags$div(class = "bm-myteam__code", nat)
        )
      )
    )
  })

}
