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
      "style='border:1px solid #ccc;'>"
    )
  )
}

shot_dot_class <- function(x){
  if (is.character(x) && x == "pending") return("dot")
  if (is.character(x) && x == "spare")   return("dot spare")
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
      tags$div(class = "range-name", paste0(name, "  •  S", shoot_stage)),
      tags$div(
        style = "display:flex; align-items:center; gap:6px;",
        tags$img(
          src = flag_path, height = "16px", title = nation,
          style = "border:1px solid #ccc; border-radius:3px;"
        )
      )
    ),
    tags$div(
      class = "dot-wrap",
      lapply(shot_states, function(s) tags$span(class = shot_dot_class(s)))
    )
  )
}
