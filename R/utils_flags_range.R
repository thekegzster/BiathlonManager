#R/utils_flags_range.R

flag_img <- function(nation, height = 16){
  if (length(nation) == 0) return(character(0))
  ifelse(
    is.na(nation) | nation == "",
    "",
    paste0(
      "<img src='CountryFlags/", nation, ".png' ",
      "height='", height, "px' ",
      "title='", nation, "' ",
      "style='border-radius:2px; vertical-align:middle;'>"
    )
  )
}

shot_dot_class <- function(x){
  if (is.character(x) && x == "pending") return("dot")
  if (is.character(x) && x == "spare")   return("dot miss")
  if (isTRUE(x))        return("dot hit")
  if (identical(x, FALSE)) return("dot miss")
  "dot"
}

# shoot_type: "prone" | "stand" | "" (optional)
# highlight:  TRUE if this is a user's nation athlete
make_range_row <- function(name, nation, shot_states, shoot_stage,
                            highlight = FALSE, shoot_type = "") {

  # Stage badge
  stage_badge <- tags$span(
    class = "range-badge range-badge--stage",
    paste0("R", shoot_stage)
  )

  # Stance badge
  stance_badge <- if (nzchar(shoot_type)) {
    cls  <- if (shoot_type == "prone") "range-badge--prone" else "range-badge--stand"
    lbl  <- if (shoot_type == "prone") "P" else "S"
    tags$span(class = paste("range-badge", cls), lbl)
  } else NULL

  # Flag image (HTML)
  flag_tag <- tags$img(
    src    = paste0("CountryFlags/", nation, ".png"),
    height = "14px",
    title  = nation,
    style  = "border-radius:2px; flex-shrink:0;"
  )

  # Count hits/misses for display state
  n_hit  <- sum(vapply(shot_states, isTRUE, logical(1)))
  n_miss <- sum(vapply(shot_states, function(s) identical(s, FALSE), logical(1)))
  n_done <- sum(vapply(shot_states, function(s) !identical(s, "pending"), logical(1)))

  row_class <- paste0("range-row", if (highlight) " highlight" else "")

  tags$div(
    class = row_class,

    # Top line: flag | name | stage | stance
    tags$div(
      class = "range-row-top",
      tags$div(
        class = "range-left",
        flag_tag,
        tags$span(class = "range-name", name),
        stage_badge,
        stance_badge
      )
    ),

    # Bottom line: the 5 dots
    tags$div(
      class = "range-row-bottom",
      tags$div(
        class = "dot-wrap",
        lapply(shot_states, function(s) tags$span(class = shot_dot_class(s)))
      )
    )
  )
}
