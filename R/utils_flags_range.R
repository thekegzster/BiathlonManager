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

# ---- Athlete rating medals (used by the race viewer and the biathlete page) ----

rating_tier <- function(r) {
  tier <- function(name, bg, border, fg, glow) {
    list(name = name, bg = bg, border = border, fg = fg, glow = glow)
  }
  if (is.na(r)) {
    tier("N/A", "linear-gradient(135deg, #f3f4f6, #e5e7eb)", "#d1d5db", "#6b7280", "none")
  } else if (r >= 90) {
    tier("Platinum", "linear-gradient(135deg, #B8E6FF, #68C5EA)", "#8BBBD4", "#0f172a",
         "0 8px 24px rgba(148,163,184,0.35)")
  } else if (r >= 80) {
    tier("Gold", "linear-gradient(135deg, #fff7cc, #D1A32E)", "#D1A32E", "#3b2f00",
         "0 8px 24px rgba(244,196,48,0.35)")
  } else if (r >= 70) {
    tier("Silver", "linear-gradient(135deg, #FFFFFF, #A2A6A5)", "#D9DEDD", "#111827",
         "0 8px 24px rgba(148,163,184,0.35)")
  } else if (r >= 60) {
    tier("Bronze", "linear-gradient(135deg, #f2d2b6, #A55613)", "#A55613", "#1f130a",
         "0 8px 24px rgba(139,90,43,0.25)")
  } else {
    tier("Gray", "#9DA3B3", "#9DA3B3", "#111827", "0 8px 24px rgba(156,163,175,0.25)")
  }
}

rating_medal <- function(label, value) {
  r <- pmin(99, pmax(0, suppressWarnings(as.numeric(value))))
  t <- rating_tier(r)

  tags$div(
    class = "bio-card",
    tags$div(
      class = "bio-card-top",
      tags$div(
        class = "bio-medal",
        style = paste0(
          "background:", t$bg, ";border-color:", t$border, ";",
          "color:", t$fg, ";box-shadow:", t$glow, ";"
        ),
        tags$div(class = "bio-medal-value", if (is.na(r)) "\u2014" else as.integer(round(r))),
        tags$div(class = "bio-medal-tier", t$name)
      ),
      tags$div(class = "bio-card-meta", tags$div(class = "bio-card-label", label))
    )
  )
}

# The four rating medals for one row of combined_df
rating_medals <- function(athlete) {
  tags$div(
    class = "bio-grid",
    rating_medal("Ski Rating",        athlete$ski_rating),
    rating_medal("Shooting Accuracy", athlete$shoot_accuracy_rating),
    rating_medal("Shooting Speed",    athlete$shoot_speed_rating),
    rating_medal("Overall Rating",    athlete$overall_rating)
  )
}

# Square overall rating badge, coloured by tier
ovr_badge <- function(overall) {
  tier <- as.character(cut(coalesce(overall, 0), c(-Inf, 60, 70, 80, 90, Inf), right = FALSE,
                           labels = c("gray", "bronze", "silver", "gold", "plat")))
  tags$div(class = paste0("mt-card__ovr mt-card__ovr--", tier), round(overall))
}

# URL of an athlete's portrait, or NULL when there is no picture
headshot_src <- function(name) {
  file <- paste0(tolower(gsub(" ", "_", name)), ".png")
  if (file.exists(file.path("www", "Headshots", file))) paste0("Headshots/", file) else NULL
}
