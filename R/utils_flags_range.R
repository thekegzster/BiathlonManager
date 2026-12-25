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
  if (is.character(x) && x == "spare")   return("dot open")
  if (isTRUE(x))        return("dot hit")
  if (identical(x, FALSE)) return("dot miss")
  "dot"
}

# Spare rounds of a relay shooting that are still there after `fired` shots
spares_left <- function(fired) 3L - pmax(0L, as.integer(fired) - 5L)
spare_rounds <- function(left) {
  span(class = "spares", role = "img", `aria-label` = paste(left, "spare rounds left"),
       lapply(1:3, \(i) tags$i(class = paste("spare", if (i <= left) "is-left"))))
}

# shoot_type: "prone" | "stand" | "" (optional)
# highlight:  TRUE if this is a user's nation athlete
# spares:     spare rounds left; NULL outside of relays
make_range_row <- function(name, nation, shot_states, shoot_stage,
                            highlight = FALSE, shoot_type = "", spares = NULL) {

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
      ),
      if (!is.null(spares)) spare_rounds(spares)
    )
  )
}

# ---- Ratings -----------------------------------------------------------------

# A rating on a background that says how good it is
rating_badge <- function(value) {
  tier <- as.character(cut(coalesce(value, 0), c(-Inf, 60, 70, 80, 90, Inf), right = FALSE,
                           labels = c("gray", "bronze", "silver", "gold", "plat")))
  tags$span(class = paste0("rating rating--", tier), if (is.na(value)) "\u2013" else round(value))
}

# The overall rating as far as the player knows it: "?" for a junior who hasn't raced yet
overall_badge <- function(st, name, value) {
  if (!is_unseen(st, name)) return(rating_badge(value))
  races <- st$unseen[[name]]
  if (races == 0) return(unknown_badge())
  range_badge(unseen_range(name, value, races), "is-rough")
}
unknown_badge <- function() tags$span(class = "rating rating--unknown", `aria-label` = "Not known yet", "?")

# Two ratings somebody is between; the colour of the middle
range_badge <- function(range, class = NULL) {
  badge <- rating_badge(mean(range))
  badge$children <- list(paste0(range[1], "\u2013", range[2]))
  tagAppendAttributes(badge, class = paste("rating--range", class))
}
potential_badge <- function(st, a) {
  range <- potential_range(st, a)
  if (is.null(range)) unknown_badge() else range_badge(range)
}

# The four skills of one athlete side by side. `arrows`: with their form. `known`: FALSE
# for a junior who has to race first.
skill_ratings <- function(a, arrows = FALSE, known = TRUE) {
  skill <- function(label, value, form = 0) {
    div(class = "skill", if (known) rating_badge(value) else unknown_badge(), div(class = "skill__name", label, if (arrows) form_arrow(form %||% 0)))
  }
  div(class = "skills",
      skill("Skiing", a$ski_rating, a[["ski_form"]]), skill("Prone", a$prone_rating, a[["prone_form"]]),
      skill("Standing", a$stand_rating, a[["stand_form"]]), skill("Speed", a$shoot_speed_rating))
}

# The same in a list row: names and small numbers
skill_chips <- function(...) {
  values <- c(...)
  span(class = "skill-chips", map2(names(values), unname(values), \(label, value) span(class = "skill-chip", label, rating_badge(value))))
}

# URL of an athlete's portrait, or NULL when there is no picture
headshot_src <- function(name) {
  file <- paste0(tolower(gsub(" ", "_", name)), ".png")
  if (file.exists(file.path("www", "Headshots", file))) paste0("Headshots/", file) else NULL
}
