FLAG_COLUMNS <- 7

# Endless wall of flags. Each column holds its flags twice and slides down by
# exactly one copy, so the loop has no visible seam.
flag_wall <- function() {
  nations <- setdiff(combined_df$nation, "BRT")  # a neutral team with no flag
  columns <- lapply(seq_len(FLAG_COLUMNS), function(i) {
    flags <- lapply(sample(nations), function(n) {
      tags$img(src = paste0("CountryFlags/", n, ".png"), class = "home-flag", alt = "", title = n)
    })
    div(class = "home-flag-column",
        style = sprintf("animation-duration:%ds; animation-delay:-%ds;", sample(130:190, 1), sample(0:120, 1)),
        flags, flags)
  })
  div(class = "home-flag-wall", columns)
}

home_screen_ui <- function() {
  div(
    class = "home-screen",

    # Layered atmospheric background
    div(class = "home-bg"),

    # Full-screen layout
    div(
      class = "home-layout",

      # LEFT PANEL — Navigation
      div(
        class = "home-panel",

        # Logo
        div(
          class = "home-logo-wrap",
          tags$img(
            src   = "BiathlonManagerLogo.png",
            class = "home-logo",
            alt   = "Biathlon Manager"
          )
        ),

        # Title
        div(
          class = "home-title-block",
          tags$h1(class = "home-title", "Biathlon Manager"),
          div(class = "home-edition", "2026 Edition  \u2022  World Cup Season")
        ),

        # Main menu — custom buttons fire Shiny inputs via JS
        div(
          class = "home-menu",

          tags$button(
            class   = "home-menu-item home-menu-item--primary",
            onclick = "Shiny.setInputValue('home_new_game', Date.now(), {priority:'event'})",
            div(class = "menu-item-pip"),
            div(class = "menu-item-label", "Quick Race"),
            div(class = "menu-item-arrow", "\u203a")
          ),

          tags$button(
            class   = "home-menu-item",
            onclick = "Shiny.setInputValue('home_career', Date.now(), {priority:'event'})",
            div(class = "menu-item-pip"),
            div(class = "menu-item-label", "Career Mode"),
            div(class = "menu-item-arrow", "\u203a")
          )
        ),

        # Footer
        div(
          class = "home-footer",
          div(class = "home-footer-season", "2025 / 2026 Season"),
          div("IBU World Cup  \u2022  Biathlon Manager v2026.1")
        )
      ),

      # RIGHT AREA — Scrolling flags
      div(
        class = "home-visual",
        flag_wall()
      )
    )
  )
}
