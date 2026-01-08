# R/ui_shell.R
build_ui <- function() {
  fluidPage(
    tags$head(
      includeCSS("www/css/app.css"),
      tags$title("Biathlon Manager 2026")
    ),
    uiOutput("app_shell")
  )
}
