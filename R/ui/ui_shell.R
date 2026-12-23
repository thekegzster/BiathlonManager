build_ui <- function() {
  fluidPage(
    tags$head(
      includeCSS("www/css/app.css"),
      tags$title("Biathlon Manager 2026"),
      tags$script(HTML("
        function setActive(selector, isActive, cls) {
          document.querySelectorAll(selector).forEach(function(el) {
            el.classList.toggle(cls || 'active', isActive(el));
          });
        }
        Shiny.addCustomMessageHandler('set_career_nav_active', function(tab) {
          setActive('.career-nav-item', function(el) { return el.dataset.tab === tab; });
        });
        Shiny.addCustomMessageHandler('set_speed_active', function(speed) {
          setActive('.bm-btn--speed', function(el) { return el.id === 'speed_' + speed; });
        });
        Shiny.addCustomMessageHandler('set_auto_pause_active', function(active) {
          setActive('#auto_pause_toggle', function() { return active; });
        });

        // Left column of the race screen: Startlist / Athlete
        function leftColTab(tab) {
          setActive('.left-tab-btn', function(el) { return el.id === 'left_tab_' + tab; });
          setActive('.left-tab-panel', function(el) { return el.id === 'left-panel-' + tab; });
        }
        Shiny.addCustomMessageHandler('showAthleteTab', function(msg) { leftColTab('athlete'); });
      "))
    ),
    uiOutput("app_shell")
  )
}
