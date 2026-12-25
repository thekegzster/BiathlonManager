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

home_menu_item <- function(input, label, class = NULL) {
  tags$button(type = "button", class = paste("home-menu__item", class), label,
              onclick = sprintf("Shiny.setInputValue('%s', Date.now(), {priority: 'event'})", input))
}

home_screen_ui <- function() {
  div(
    class = "home-screen",

    div(
      class = "home-layout",

      # Left: the logo and the menu
      div(
        class = "home-panel",
        tags$h1(class = "home-logo", tags$img(src = "BiathlonManagerLogoDark.png", alt = "Biathlon Manager 2026")),
        tags$nav(
          class = "home-menu",
          home_menu_item("home_career", "Career Mode", "is-primary"),
          home_menu_item("home_new_game", "Quick Race")
        )
      ),

      # Right: scrolling flags
      div(
        class = "home-visual",
        flag_wall()
      )
    )
  )
}
