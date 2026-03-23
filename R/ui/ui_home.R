# R/ui/ui_home.R
home_screen_ui <- function() {
  div(
    class = "home-screen",

    # Layered atmospheric background
    div(class = "home-bg"),

    # Full-screen layout
    div(
      class = "home-layout",

      # ================================================================
      # LEFT PANEL — Navigation
      # ================================================================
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
          ),

          div(class = "home-menu-divider"),

          tags$button(
            class    = "home-menu-item home-menu-item--dim",
            disabled = "disabled",
            div(class = "menu-item-pip"),
            div(class = "menu-item-label", "Options"),
            div(class = "menu-item-arrow", "\u203a")
          ),

          tags$button(
            class    = "home-menu-item home-menu-item--dim",
            disabled = "disabled",
            div(class = "menu-item-pip"),
            div(class = "menu-item-label", "History"),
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

      # ================================================================
      # RIGHT VISUAL AREA — Atmospheric decoration
      # ================================================================
      div(
        class = "home-visual",

        # CSS-driven concentric target rings
        div(class = "home-target-rings"),

        # Bottom-left content block
        div(
          class = "home-visual-content",

          div(class = "home-season-header", "2025 / 2026 World Cup Season"),

          # Season quick-stats
          div(
            class = "home-stat-grid",
            div(class = "home-stat",
                div(class = "home-stat-value", "24"),
                div(class = "home-stat-label", "Race Events")),
            div(class = "home-stat",
                div(class = "home-stat-value", "32"),
                div(class = "home-stat-label", "Nations")),
            div(class = "home-stat",
                div(class = "home-stat-value", "800+"),
                div(class = "home-stat-label", "Athletes")),
            div(class = "home-stat",
                div(class = "home-stat-value", "5"),
                div(class = "home-stat-label", "Race Types"))
          ),

          # Nation flags strip
          div(
            class = "home-nations-preview",
            div(class = "home-nations-label", "Competing Nations"),
            div(
              class = "home-flags-strip",
              lapply(
                c("NOR","GER","FRA","SWE","AUT","ITA","CZE","SUI",
                  "FIN","USA","GBR","CAN","POL","UKR","BEL","EST"),
                function(n) {
                  tags$img(
                    src   = paste0("CountryFlags/", n, ".png"),
                    class = "home-flag-mini",
                    alt   = n,
                    title = n
                  )
                }
              )
            )
          )
        )
      )
    )
  )
}
