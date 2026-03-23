# R/ui_shell.R
build_ui <- function() {
  fluidPage(
    tags$head(
      includeCSS("www/css/app.css"),
      tags$title("Biathlon Manager 2026"),
      tags$script(HTML("
        // Sidebar nav active state
        Shiny.addCustomMessageHandler('set_career_nav_active', function(tab) {
          var map = {
            'HQ':          'nav_hq',
            'My Team':     'nav_myteam',
            'Training':    'nav_training',
            'Calendar':    'nav_calendar',
            'Standings':   'nav_standings',
            'Biathletes':  'nav_biathletes'
          };
          Object.values(map).forEach(function(id) {
            var el = document.getElementById(id);
            if (el) el.classList.remove('active');
          });
          var activeId = map[tab];
          if (activeId) {
            var el = document.getElementById(activeId);
            if (el) el.classList.add('active');
          }
        });

        // Speed button active state
        Shiny.addCustomMessageHandler('set_speed_active', function(speed) {
          ['speed_1x', 'speed_5x', 'speed_15x'].forEach(function(id) {
            var el = document.getElementById(id);
            if (el) el.classList.remove('active');
          });
          var activeId = 'speed_' + speed;
          var el = document.getElementById(activeId);
          if (el) el.classList.add('active');
        });

        // Auto-pause toggle button active state
        Shiny.addCustomMessageHandler('set_auto_pause_active', function(active) {
          var el = document.getElementById('auto_pause_toggle');
          if (el) {
            if (active) { el.classList.add('active'); }
            else { el.classList.remove('active'); }
          }
        });
      "))
    ),
    uiOutput("app_shell")
  )
}
