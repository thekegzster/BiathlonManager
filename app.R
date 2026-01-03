library(shiny)
library(tidyverse)
library(DT)

# ----------------------------
# Data
# ----------------------------
combined_df <- read_csv("combined_data_2526.csv", show_col_types = FALSE)
nations_df <- read_csv("nation_scores_2526.csv")

# ----------------------------
# Utility
# ----------------------------
`%||%` <- function(a, b) if(!is.null(a)) a else b

formatHMS <- function(seconds){
  ifelse(
    is.na(seconds),
    NA_character_,
    sprintf(
      "%02d:%02d:%02d",
      as.integer(seconds %/% 3600),
      as.integer((seconds %% 3600) %/% 60),
      as.integer(seconds %% 60)
    )
  )
}

#Format seconds to #:##
formatMS <- function(seconds) {
  seconds <- round(seconds)
  mins <- seconds %/% 60
  secs <- seconds %% 60
  sprintf("%d:%02d", mins, secs)
}

shot_dot_class <- function(x){
  # x can be "pending", TRUE (hit), FALSE (miss)
  if (is.character(x) && x == "pending") return("dot")
  if (isTRUE(x)) return("dot hit")
  if (identical(x, FALSE)) return("dot miss")
  "dot"
}

make_range_row <- function(name, nation, shot_states, shoot_stage, highlight = FALSE){
  flag_path <- paste0("CountryFlags/", nation, ".png")
  tags$div(
    class = paste("range-row", if (highlight) "highlight" else ""),
    tags$div(
      class = "range-left",
      tags$div(
        class = "range-name",
        paste0(name, "  •  S", shoot_stage)
      ),
      tags$div(
        style = "display:flex; align-items:center; gap:6px;",
        tags$img(
          src = flag_path,
          height = "16px",
          title = nation,
          style = "border:1px solid #ccc;"
        )
      )
    ),
    tags$div(
      class = "dot-wrap",
      lapply(shot_states, function(s){
        tags$span(class = shot_dot_class(s))
      })
    )
  )
}


flag_img <- function(nation, height = 16){
  if (length(nation) == 0) return(character(0))
  out <- ifelse(
    is.na(nation) | nation == "",
    "",
    paste0(
      "<img src='CountryFlags/", nation, ".png' ",
      "height='", height, "px' ",
      "title='", nation, "' ",
      "style='border:1px solid #ccc;'>"
    )
  )
  out
}

# ----------------------------
# Core helpers
# ----------------------------
getRaceDetails <- function(race_type, gender){
  if(race_type == "IN"){
    details <- list(ski_length = 4, ski_laps = 5, num_shoot = 4,
                    shoots = c("prone","stand","prone","stand"), penalty = 60)
    if(gender == "W") details$ski_length <- 3
    return(details)
  }
  
  if(race_type == "SI"){
    details <- list(ski_length = 3, ski_laps = 5, num_shoot = 4,
                    shoots = c("prone","stand","prone","stand"), penalty = 45)
    if(gender == "W") details$ski_length <- 2.5
    return(details)
  }
  
  if(race_type == "SP"){
    details <- list(ski_length = 3.33, ski_laps = 3, num_shoot = 2,
                    shoots = c("prone","stand"), penalty = 25)
    if(gender == "W") details$ski_length <- 2.5
    return(details)
  }
  
  if(race_type == "PU"){
    details <- list(ski_length = 2.5, ski_laps = 5, num_shoot = 4,
                    shoots = c("prone","prone","stand","stand"), penalty = 25)
    if(gender == "W") details$ski_length <- 2
    return(details)
  }
  
  if(race_type == "MS"){
    details <- list(ski_length = 3, ski_laps = 5, num_shoot = 4,
                    shoots = c("prone","prone","stand","stand"), penalty = 25)
    if(gender == "W") details$ski_length <- 2.5
    return(details)
  }
  
  stop("Unknown race_type")
}

# speed in KPH, distance in KM -> seconds
getCheckpointTimeSeconds <- function(speed_kph, distance_km){
  segmentSpeed <- rnorm(1, mean = speed_kph, sd = 0.05)
  segmentSpeed <- max(segmentSpeed, 0.1)            # prevent <=0
  time_seconds <- (distance_km / segmentSpeed) * 3600
  max(time_seconds, 0)
}

simulateOneShootDetail <- function(athlete_row, shootType){
  # Clamp each draw to avoid negative splits
  draw <- function(mu, sd, fallback = 2.5) {
    if (is.na(mu) || is.na(sd) || sd <= 0) {
      return(fallback)
    }
    max(rnorm(1, mu, sd), 0)
  }
  
  if(shootType == "prone"){
    shot_times <- c(
      draw(athlete_row$prone_shot1_avgSpeed, athlete_row$prone_shot1_sdSpeed),
      draw(athlete_row$prone_shot2_avgSpeed, athlete_row$prone_shot2_sdSpeed),
      draw(athlete_row$prone_shot3_avgSpeed, athlete_row$prone_shot3_sdSpeed),
      draw(athlete_row$prone_shot4_avgSpeed, athlete_row$prone_shot4_sdSpeed),
      draw(athlete_row$prone_shot5_avgSpeed, athlete_row$prone_shot5_sdSpeed)
    )
  } else if (shootType == "stand"){
    shot_times <- c(
      draw(athlete_row$stand_shot1_avgSpeed, athlete_row$stand_shot1_sdSpeed),
      draw(athlete_row$stand_shot2_avgSpeed, athlete_row$stand_shot2_sdSpeed),
      draw(athlete_row$stand_shot3_avgSpeed, athlete_row$stand_shot3_sdSpeed),
      draw(athlete_row$stand_shot4_avgSpeed, athlete_row$stand_shot4_sdSpeed),
      draw(athlete_row$stand_shot5_avgSpeed, athlete_row$stand_shot5_sdSpeed)
    )
  } else {
    stop("Unknown shoot type")
  }
  
  time_leaving_range <- 5
  
  list(
    shot_times = shot_times,
    total_sec  = sum(shot_times) + time_leaving_range
  )
}

simulateShotHits <- function(p_hit){
  p_hit <- suppressWarnings(as.numeric(p_hit))
  runif(5) < p_hit  # TRUE = hit, FALSE = miss
}

simulateMisses <- function(p_hit){
  p_hit <- suppressWarnings(as.numeric(p_hit))
  hits <- sum(runif(5) < p_hit)
  5 - hits
}

build_base_startlist <- function(athletes_df, nation_spots_df){
  spots <- nation_spots_df |>
    transmute(
      nation = as.character(nat),
      max_spots = as.integer(spots)
    ) |>
    filter(!is.na(nation), nation != "", !is.na(max_spots), max_spots > 0) |>
    distinct(nation, max_spots)
  
  purrr::map_dfr(seq_len(nrow(spots)), function(i){
    nat  <- spots$nation[i]
    nmax <- spots$max_spots[i]
    
    pool <- athletes_df |>
      filter(nation == nat) |>
      distinct(fullName, nation, gender)
    
    if (nrow(pool) == 0) {
      return(tibble(fullName = character(), nation = character(), gender = character(), order = integer()))
    }
    
    pool |>
      slice_sample(n = min(nmax, nrow(pool)))
  }) |>
    distinct(fullName, nation, gender) |>
    mutate(order = row_number())
}



# ----------------------------
# Event log for one athlete
# ----------------------------
simulateAthleteEvents <- function(df, name, race_type, start_offset_sec = 0){
  athlete_row <- df |> filter(fullName == name) |> slice(1)
  if(nrow(athlete_row) == 0) stop("Athlete not found")
  
  details <- getRaceDetails(race_type, athlete_row$gender)
  
  skiSpeed <- rnorm(1, athlete_row$skiSpeedKPH, athlete_row$sdSkiSpeedKPH)
  skiSpeed <- max(skiSpeed, 0.1)
  
  lap_times <- map_dbl(seq_len(details$ski_laps), ~ getCheckpointTimeSeconds(skiSpeed, details$ski_length))
  
  shoot_total_times <- numeric(details$num_shoot)
  shoot_misses <- integer(details$num_shoot)
  
  shoot_total_times <- numeric(details$num_shoot)
  shoot_misses <- integer(details$num_shoot)
  shoot_shot_times <- vector("list", details$num_shoot)
  shoot_shot_hits  <- vector("list", details$num_shoot)
  
  for(s in seq_len(details$num_shoot)){
    stype <- details$shoots[s]
    
    # per-shot timing
    detail <- simulateOneShootDetail(athlete_row, stype)
    
    # per-shot hit/miss
    p_hit <- if(stype == "prone") athlete_row$prone else athlete_row$stand
    hits_vec <- simulateShotHits(p_hit)
    misses <- sum(!hits_vec)
    
    penalty_sec <- details$penalty * misses
    
    shoot_total_times[s] <- detail$total_sec + penalty_sec
    shoot_misses[s] <- misses
    
    shoot_shot_times[[s]] <- detail$shot_times
    shoot_shot_hits[[s]]  <- hits_vec
  }
  
  checkpoints <- list()
  idx <- 1
  for(i in seq_len(details$ski_laps)){
    checkpoints[[idx]] <- tibble(
      checkpoint_index = idx,
      checkpoint_type  = "LAP",
      checkpoint_label = paste0("Lap ", i),
      segment_seconds  = lap_times[i],
      misses           = NA_integer_,
      shot_times       = list(NULL),
      shot_hits        = list(NULL)
    )
    idx <- idx + 1
    
    if(i <= details$num_shoot){
      checkpoints[[idx]] <- tibble(
        checkpoint_index = idx,
        checkpoint_type  = "SHOOT",
        checkpoint_label = paste0("Shoot ", i, " (", details$shoots[i], ")"),
        segment_seconds  = shoot_total_times[i],
        misses           = shoot_misses[i],
        shot_times       = list(shoot_shot_times[[i]]),  # length 5 numeric
        shot_hits        = list(shoot_shot_hits[[i]])    # length 5 logical
      )
      idx <- idx + 1
    }
  }
  
  events <- bind_rows(checkpoints) |>
    mutate(
      fullName = athlete_row$fullName,
      nation = athlete_row$nation,
      gender = athlete_row$gender,
      start_offset = start_offset_sec,
      t_end = start_offset_sec + cumsum(segment_seconds),
      t_start = lag(t_end, default = start_offset_sec),
      is_finish = checkpoint_index == max(checkpoint_index)
    )
  
  events
}

# ----------------------------
# Field event log
# ----------------------------
simulateFieldEvents <- function(df, race_type, start_interval_sec = 30, field_n = 80, names = NULL){
  
  all_names <- unique(df$fullName)
  
  if (!is.null(names)) {
    # Use the exact roster provided
    names <- unique(names)
    names <- names[names %in% all_names]
  } else {
    # Fallback to random field_n
    names <- sample(
      all_names,
      size = min(field_n, length(all_names)),
      replace = FALSE
    )
  }
  
  map2_dfr(
    names,
    seq_along(names),
    ~ simulateAthleteEvents(
      df,
      .x,
      race_type,
      start_offset_sec = (.y - 1) * start_interval_sec
    )
  )
}



# ----------------------------
# Derive state at sim_time
# ----------------------------
deriveState <- function(field_events, sim_time){
  last_completed <- field_events |>
    filter(checkpoint_type %in% c("LAP","SHOOT"), t_end <= sim_time) |>
    group_by(fullName) |>
    slice_max(order_by = checkpoint_index, n = 1, with_ties = FALSE) |>
    ungroup()
  
  all_athletes <- field_events |> distinct(fullName, nation, gender, start_offset)
  
  state <- all_athletes |>
    left_join(last_completed |> select(fullName, checkpoint_index, checkpoint_label, t_end, is_finish),
              by = "fullName") |>
    mutate(
      checkpoint_index = replace_na(checkpoint_index, 0),
      checkpoint_label = replace_na(checkpoint_label, "No checkpoint"),
      time_so_far = coalesce(t_end - start_offset, 0),
      status = case_when(
        sim_time < start_offset ~ "Not started",
        !is.na(is_finish) & is_finish ~ "Finished",
        TRUE ~ "On course"
      )
    )
  
  finishers <- field_events |>
    group_by(fullName) |>
    summarise(finish_time = max(t_end), .groups = "drop")
  
  left_join(state, finishers, by = "fullName")
}

# ----------------------------
# UI
# ----------------------------
ui <- fluidPage(
  titlePanel("Biathlon Manager"),
  
  tags$head(
    tags$style(HTML("
    .range-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 10px;
      border-bottom: 1px solid #eee;
    }
    .range-left {
      display: flex;
      flex-direction: column;
      min-width: 220px;
    }
    .range-name { font-weight: 600; }
    .range-nation { font-size: 12px; color: #666; }
    .dot-wrap { display: flex; gap: 8px; align-items: center; }
    .dot {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #111;
      display: inline-block;
      border: 1px solid #000;
    }
    .dot.hit { background: #fff; border: 1px solid #000; }
    .dot.miss { background: #c00; border: 1px solid #700; }
    
    /* Highlight rows in DT tables */
    table.dataTable tbody tr.highlight-row td {
      background-color: #fff3cd !important;
      font-weight: 700;
    }
    table.dataTable tbody tr.highlight-row td:first-child {
      border-left: 4px solid #f0ad4e;
    }
  
    /* Highlight rows in range feed */
    .range-row.highlight {
      background: #fff3cd;
      border-left: 4px solid #f0ad4e;
    }
  "))
  ),
  
  
  tabsetPanel(id = "tabs",
              tabPanel("Setup",
                       sidebarLayout(
                         sidebarPanel(
                           selectInput("gender", "Field", choices = c("Men" = "M", "Women" = "W"), selected = "M"),
                           selectInput("race_type", "Race type",
                                       choices = c("Individual" = "IN",
                                                   "Short Individual" = "SI",
                                                   "Sprint" = "SP",
                                                   "Pursuit" = "PU",
                                                   "Mass Start" = "MS"),
                                       selected = "IN"),
                           actionButton("regen_startlist", "Regenerate Startlist"),
                           actionButton("clear_startlist", "Clear Startlist"),
                           numericInput("start_interval", "Start interval (seconds)", value = 30, min = 0, step = 5),
                           actionButton("go", "GO", class = "btn-primary")
                         ),
                         mainPanel(
                           h4("Choose Your Nation"),
                           selectizeInput(
                             "fav_nation",
                             "Highlight athletes from:",
                             choices = NULL,
                             options = list(
                               valueField = "value",
                               labelField = "label",
                               searchField = "label",
                               allowEmptyOption = TRUE,
                               placeholder = "Select a nation",
                               render = I("{
                                option: function(item, escape) {
                                  if (!item.value) return '<div>— None —</div>';
                                  return '<div style=\"display:flex;align-items:center;gap:8px;\">' +
                                         '<img src=\"CountryFlags/' + escape(item.value) + '.png\" height=\"14\" style=\"border:1px solid #ccc;\">' +
                                         '<span>' + escape(item.value) + '</span></div>';
                                },
                                item: function(item, escape) {
                                  if (!item.value) return '<div>— None —</div>';
                                  return '<div style=\"display:flex;align-items:center;gap:8px;\">' +
                                         '<img src=\"CountryFlags/' + escape(item.value) + '.png\" height=\"14\" style=\"border:1px solid #ccc;\">' +
                                         '<span>' + escape(item.value) + '</span></div>';
                                }
                              }")
                             )
                           ),
                           h4("Startlist Builder"),
                           div(
                             style="display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-bottom:8px;",
                             actionButton("remove_selected", "Remove selected"),
                             uiOutput("add_athlete_ui"),
                             actionButton("add_athlete_btn", "Add")
                           ),
                           DTOutput("startlist_editor")
                           
                         )
                       )
              ),
              
              tabPanel(
                "Race",
                fluidRow(
                  # LEFT: Startlist
                  column(
                    3,
                    h4("Startlist"),
                    div(
                      style = "max-height: 85vh; overflow-y: auto;",
                      DTOutput("startlist")
                    )
                  ),
                  
                  # MIDDLE: Leaderboard + controls
                  column(
                    6,
                    
                    # Controls
                    div(
                      style = "
                        display:flex;
                        gap:12px;
                        align-items:center;
                        flex-wrap:wrap;
                        margin-bottom:10px;
                      ",
                      actionButton("start_pause", "Start"),
                      actionButton("reset", "Reset"),
                      sliderInput("speed", "Playback speed", min = 1, max = 20, value = 1),
                      verbatimTextOutput("clock", placeholder = TRUE)
                    ),
                    
                    # Leaderboard
                    h4("Leaderboard"),
                    selectInput("checkpoint_view", "Leaderboard at:", choices = NULL),
                    div(
                      style = "max-height: 75vh; overflow-y: auto;",
                      DTOutput("leaderboard")
                    )
                  ),
                  
                  # RIGHT: Range Feed
                  column(
                    3,
                    h4("Range Feed"),
                    div(
                      style = "max-height: 85vh; overflow-y: auto;",
                      uiOutput("range_feed")
                    )
                  )
                )
              )
              
  )
)

# ----------------------------
# Server
# ----------------------------
server <- function(input, output, session){
  
  field_df <- reactive({
    req(input$gender)
    combined_df |> filter(gender == input$gender)
  })
  
  field_events <- reactiveVal(NULL)
  startlist_roster <- reactiveVal(tibble(fullName = character(), nation = character(), gender = character(), order = integer()))
  
  sim_time <- reactiveVal(0)
  running <- reactiveVal(FALSE)
  
  results_shown <- reactiveVal(FALSE)
  
  startlist_proxy <- DT::dataTableProxy("startlist")
  leaderboard_proxy <- DT::dataTableProxy("leaderboard")
  
  #Close the end results
  observeEvent(input$close_results, {
    removeModal()
  })
  
  #Observe favorite nation
  observe({
    nations <- combined_df |>
      distinct(nation) |>
      filter(!is.na(nation), nation != "") |>
      arrange(nation) |>
      pull(nation)
    
    # names = what shows in the dropdown (text)
    # values = what input$fav_nation becomes (value)
    choices <- c("— None —" = "", stats::setNames(nations, nations))
    
    updateSelectizeInput(
      session,
      "fav_nation",
      choices = choices,
      selected = ""
    )
  })
  
  #Observe for regenerate startlist
  observeEvent(input$regen_startlist, {
    req(field_df())          # gender-filtered athletes
    req(nation_scores)     # your spots table
    
    base <- build_base_startlist(field_df(), nation_scores)
    
    # Randomize start order (optional; remove if you want stable ordering)
    base <- base |> slice_sample(n = nrow(base)) |> mutate(order = row_number())
    
    startlist_roster(base)
  })
  
  #Observe for clear startlist
  observeEvent(input$clear_startlist, {
    startlist_roster(tibble(fullName = character(), nation = character(), gender = character(), order = integer()))
  })
  
  observeEvent(input$remove_selected, {
    sel <- input$startlist_editor_rows_selected
    roster <- startlist_roster()
    if (length(sel) == 0 || nrow(roster) == 0) return()
    
    roster2 <- roster |> arrange(order)
    roster2 <- roster2[-sel, , drop = FALSE] |> mutate(order = row_number())
    startlist_roster(roster2)
  })
  
  #Observe for add athlete
  observeEvent(input$add_athlete_btn, {
    req(input$add_athlete)
    roster <- startlist_roster()
    df <- field_df() |> filter(fullName == input$add_athlete) |> slice(1)
    if (nrow(df) == 0) return()
    
    # prevent duplicates
    if (df$fullName %in% roster$fullName) return()
    
    new_row <- tibble(fullName = df$fullName, nation = df$nation, gender = df$gender, order = nrow(roster) + 1L)
    startlist_roster(bind_rows(roster, new_row))
  })
  
  #Clear startlist if gender input changes
  observeEvent(input$gender, {
    startlist_roster(tibble(fullName = character(), nation = character(), gender = character(), order = integer()))
  })
  
  
  #Observe for startlist
  observe({
    req(field_events())
    sel <- input$fav_nation %||% ""
    
    st <- state() |>
      mutate(
        nation_code = nation,
        nation = flag_img(nation, height = 14),
        highlight = (sel != "" & nation_code == sel)
      ) |>
      select(nation, fullName, status, checkpoint_label, highlight)
    
    DT::replaceData(
      startlist_proxy,
      st,
      resetPaging = FALSE,
      rownames = FALSE
    )
  })
  
  #Observe for Leaderboard
  observe({
    ev <- field_events()
    req(ev, input$checkpoint_view)
    
    t <- sim_time()
    k <- as.integer(input$checkpoint_view)
    
    ev2 <- ev |> mutate(segment_seconds = as.numeric(segment_seconds))
    
    cumulativeTime <- ev2 |>
      filter(checkpoint_type %in% c("LAP","SHOOT"), checkpoint_index <= k, t_end <= t) |>
      group_by(fullName, nation) |>
      summarise(
        cum_seconds = sum(segment_seconds, na.rm = TRUE),
        completed_k = any(checkpoint_index == k),
        .groups = "drop"
      ) |>
      filter(completed_k) |>
      select(-completed_k)
    
    split <- ev2 |>
      filter(checkpoint_type %in% c("LAP","SHOOT"), checkpoint_index == k, t_end <= t) |>
      group_by(fullName, nation) |>
      slice_min(order_by = t_end, n = 1, with_ties = FALSE) |>
      ungroup() |>
      transmute(
        fullName,
        nation,
        checkpoint_label,
        split_seconds = segment_seconds,
        misses_cp = tidyr::replace_na(misses, 0L)
      )
    
    if (nrow(cumulativeTime) == 0 || nrow(split) == 0) {
      lb_out <- tibble(
        rank = "—",
        fullName = "No athletes yet",
        nation = "—",
        checkpoint_label = "—",
        split = "—",
        cumulative = "—",
        gap = "—",
        misses_cp = "—",
        misses_total = "—"
      )
      
      DT::replaceData(leaderboard_proxy, lb_out, resetPaging = FALSE, rownames = FALSE)
      return()
    }
    
    misses_total <- ev2 |>
      filter(checkpoint_type == "SHOOT", checkpoint_index <= k, t_end <= t) |>
      group_by(fullName) |>
      summarise(misses_total = sum(tidyr::replace_na(misses, 0L)), .groups = "drop")
    
    lb <- split |>
      inner_join(cumulativeTime, by = c("fullName", "nation")) |>
      left_join(misses_total, by = "fullName") |>
      mutate(misses_total = tidyr::replace_na(misses_total, 0L)) |>
      arrange(cum_seconds)
    
    leader_cum <- min(lb$cum_seconds, na.rm = TRUE)
    
    sel <- input$fav_nation %||% ""
    
    lb_out <- lb |>
      mutate(
        rank = row_number(),
        gap = ifelse(rank == 1, "—", paste0("+", formatMS(cum_seconds - leader_cum))),
        split = formatHMS(split_seconds),
        cumulative = formatHMS(cum_seconds),
        nation_code = nation,
        nation = flag_img(nation, height = 14),
        highlight = (sel != "" & nation_code == sel)
      ) |>
      select(rank, fullName, nation, checkpoint_label, split, cumulative, gap, misses_cp, misses_total, highlight)
    
    DT::replaceData(leaderboard_proxy, lb_out, resetPaging = FALSE, rownames = FALSE)
  })
  
  #Observe for pressing GO
  observeEvent(input$go, {
    start_int <- if (input$race_type == "MS") 0 else input$start_interval
    
    roster <- startlist_roster()
    req(nrow(roster) > 0)   # must have a roster
    
    ev <- simulateFieldEvents(
      field_df(),
      input$race_type,
      start_interval_sec = start_int,
      names = roster |> arrange(order) |> pull(fullName)
    )
    
    field_events(ev)
    sim_time(0)
    running(FALSE)
    
    results_shown(FALSE)
    removeModal()
    
    updateActionButton(session, "start_pause", label = "Start")
    updateTabsetPanel(session, "tabs", selected = "Race")
  })
  
  
  observeEvent(field_events(), {
    ev <- field_events()
    req(ev)
    
    checkpoints <- ev |>
      distinct(checkpoint_index, checkpoint_label) |>
      arrange(checkpoint_index)
    
    choices <- setNames(
      checkpoints$checkpoint_index,
      checkpoints$checkpoint_label
    )
    
    updateSelectInput(
      session,
      "checkpoint_view",
      choices = choices,
      selected = max(checkpoints$checkpoint_index)
    )
  })
  
  #Start and Pause Button
  observeEvent(input$start_pause, {
    running(!running())
    updateActionButton(
      session,
      "start_pause",
      label = if (running()) "Pause" else "Start"
    )
  })
  
  #Reset Button
  observeEvent(input$reset, {
    sim_time(0)
    running(FALSE)
    updateActionButton(session, "start_pause", label = "Start")
  })
  
  #Simple timer
  observe({
    invalidateLater(500, session)
    req(field_events())
    
    if (running()) {
      sim_time(isolate(sim_time()) + .5 * input$speed)
    }
  })
  
  #Observe for when race ends
  observe({
    req(field_events())
    
    if (results_shown()) return()
    
    # Race is complete when all athletes are Finished (and none are Not started / On course)
    st <- state()
    if (nrow(st) == 0) return()
    
    all_done <- all(st$status == "Finished")
    
    if (all_done) {
      results_shown(TRUE)
      running(FALSE)
      updateActionButton(session, "start_pause", label = "Start")
      
      showModal(
        modalDialog(
          title = tags$div(
            style = "display:flex; align-items:center; justify-content:space-between;",
            tags$span("Results"),
            actionButton(
              "close_results",
              label = "\u00D7",
              class = "btn btn-link",
              style = "font-size:22px; line-height:22px; text-decoration:none; padding:0 6px;"
            )
          ),
          size = "l",
          easyClose = FALSE,
          footer = NULL,
          DTOutput("results_table")
        )
      )
    }
  })
  
  
  state <- reactive({
    req(field_events())
    deriveState(field_events(), sim_time())
  })
  
  #Results at the end of a race
  final_results <- reactive({
    ev <- field_events()
    req(ev)
    
    # finish time per athlete (absolute sim clock), then race time (remove start offset)
    finishers <- ev |>
      group_by(fullName, nation, start_offset) |>
      summarise(
        finish_time_abs = max(t_end),
        .groups = "drop"
      ) |>
      mutate(race_seconds = finish_time_abs - start_offset)
    
    # shooting misses per stage in chronological order
    shoot_misses <- ev |>
      filter(checkpoint_type == "SHOOT") |>
      arrange(fullName, checkpoint_index) |>
      group_by(fullName) |>
      summarise(
        misses_vec = list(tidyr::replace_na(misses, 0L)),
        total_misses = sum(tidyr::replace_na(misses, 0L)),
        .groups = "drop"
      )
    
    out <- finishers |>
      left_join(shoot_misses, by = "fullName") |>
      mutate(
        misses_vec = purrr::map(misses_vec, ~ .x %||% integer(0)),
        shooting = purrr::map_chr(misses_vec, ~ paste(.x, collapse = "+"))
      ) |>
      arrange(race_seconds)
    
    leader_time <- min(out$race_seconds, na.rm = TRUE)
    
    out |>
      mutate(
        rank = dplyr::row_number(),
        gap_seconds = race_seconds - leader_time,
        gap = ifelse(rank == 1, "—", paste0("+", formatMS(gap_seconds))),
        country = flag_img(nation, height = 16),
        total_misses = tidyr::replace_na(total_misses, 0L)
      ) |>
      select(rank, country, nation, fullName, shooting, total_misses, gap, race_seconds)
  })
  
  #Startlist editor on home page
  output$startlist_editor <- DT::renderDT({
    roster <- startlist_roster()
    sel <- input$fav_nation %||% ""
    
    if (nrow(roster) == 0) {
      roster <- tibble(
        order = integer(),
        nation = character(),
        fullName = character(),
        highlight = logical()
      )
    } else {
      roster <- roster |>
        arrange(order) |>
        mutate(
          nation_code = nation,
          nation = flag_img(nation, height = 14),
          highlight = (sel != "" & nation_code == sel)
        ) |>
        transmute(
          order = order,
          nation = nation,
          fullName = fullName,
          highlight = highlight
        )
    }
    
    DT::datatable(
      roster,
      rownames = FALSE,
      escape = FALSE,
      selection = "multiple",
      colnames = c("#", "Nation", "Name", "highlight"),
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(
          list(targets = 3, visible = FALSE)  # hide highlight
        ),
        rowCallback = JS(
          "function(row, data) {",
          "  if (data[3] === true) {",
          "    $(row).addClass('highlight-row');",
          "  }",
          "}"
        )
      )
    )
  })
  
  
  #Add athlete button on home page
  output$add_athlete_ui <- renderUI({
    req(field_df())
    choices <- field_df() |> arrange(nation, fullName) |> transmute(label = paste0(nation, " — ", fullName), value = fullName)
    selectizeInput("add_athlete", "Add athlete:", choices = stats::setNames(choices$value, choices$label), selected = NULL,
                   options = list(placeholder = "Search athlete..."))
  })
  
  output$clock <- renderText({
    paste0("Clock: ", formatHMS(sim_time()))
  })
  
  output$startlist <- DT::renderDT({
    empty <- tibble(
      nation = character(),
      fullName = character(),
      status = character(),
      checkpoint_label = character(),
      highlight = logical()
    )
    
    DT::datatable(
      empty,
      rownames = FALSE,
      escape = FALSE,
      colnames = c("", "Name", "Status", "Checkpoint", "highlight"),
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(
          list(targets = 4, visible = FALSE)  # hide highlight
        ),
        rowCallback = JS(
          "function(row, data) {",
          "  if (data[4] === true) {",
          "    $(row).addClass('highlight-row');",
          "  }",
          "}"
        )
      )
    )
  })
  
  
  output$range_feed <- renderUI({
    ev <- field_events()
    req(ev)
    
    t <- sim_time()
    
    time_leaving_range <- 5
    freeze_after_finish <- 10
    
    # Who is currently in a SHOOT segment?
    active <- ev |>
      filter(checkpoint_type == "SHOOT") |>
      arrange(fullName, checkpoint_index) |>
      group_by(fullName) |>
      mutate(shoot_stage = row_number()) |>   # 1, 2, 3, 4
      ungroup() |>
      mutate(
        shoot_end = t_start + purrr::map_dbl(shot_times, sum) + time_leaving_range,
        display_end = pmin(t_end, shoot_end + freeze_after_finish)
      ) |>
      filter(t_start <= t, t <= display_end) |>
      arrange(t_start)
    
    
    if (nrow(active) == 0) {
      return(tags$div(style="padding:10px; color:#666;", "No athletes currently on the range"))
    }
    
    rows <- lapply(seq_len(nrow(active)), function(i){
      a <- active[i, ]
      
      # Shot timing within the shooting segment:
      stimes <- a$shot_times[[1]]
      shits  <- a$shot_hits[[1]]
      
      shot_end_times <- a$t_start + cumsum(stimes)
      finished_shooting <- t >= (a$shoot_end)
      
      shot_states <- lapply(seq_len(5), function(j){
        if (finished_shooting || t >= shot_end_times[j]) {
          isTRUE(shits[j])   # TRUE hit / FALSE miss
        } else {
          "pending"
        }
      })
      
      sel <- input$fav_nation %||% ""
      make_range_row(
        a$fullName,
        a$nation,
        shot_states,
        shoot_stage = a$shoot_stage,
        highlight = (sel != "" && a$nation == sel)
      )
    })
    
    tags$div(rows)
  })
  
  output$leaderboard <- renderDT({
    empty <- tibble(
      rank = character(),
      fullName = character(),
      nation = character(),
      checkpoint_label = character(),
      split = character(),
      cumulative = character(),
      gap = character(),
      misses_cp = character(),
      misses_total = character(),
      highlight = logical()
    )
    
    DT::datatable(
      empty,
      rownames = FALSE,
      escape = FALSE,
      colnames = c("Rank", "Name", "Country", "Checkpoint", "Split", "Cumulative Time", "Gap", "Misses", "Total Misses", "highlight"),
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(
          list(targets = 9, visible = FALSE)  # hide highlight
        ),
        rowCallback = JS(
          "function(row, data) {",
          "  if (data[9] === true) {",
          "    $(row).addClass('highlight-row');",
          "  }",
          "}"
        )
      )
    )
  })
  
  #Results table at the end of a race
  output$results_table <- renderDT({
    df <- final_results()
    sel <- input$fav_nation %||% ""
    
    df_out <- df |>
      mutate(
        nation_code = nation,
        highlight = (sel != "" & nation_code == sel)
      ) |>
      transmute(
        rank = rank,
        country = country,
        name = fullName,
        shooting = shooting,
        total_misses = total_misses,
        gap = gap,
        highlight = highlight
      )
    
    DT::datatable(
      df_out,
      rownames = FALSE,
      escape = FALSE,
      colnames = c("Rank", "Country", "Name", "Shooting", "Total Misses", "Gap", "highlight"),
      options = list(
        dom = "t",
        paging = FALSE,
        ordering = FALSE,
        columnDefs = list(
          list(targets = 6, visible = FALSE)  # hide highlight
        ),
        rowCallback = JS(
          "function(row, data) {",
          "  if (data[6] === true) {",
          "    $(row).addClass('highlight-row');",
          "  }",
          "}"
        )
      )
    )
  })
  
  
}


shinyApp(ui, server)

