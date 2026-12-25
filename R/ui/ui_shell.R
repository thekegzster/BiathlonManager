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
        // A country picked somewhere else than in the list
        Shiny.addCustomMessageHandler('country_selected', function(nation) {
          setActive('#country_list .bm-nation', function(el) { return el.querySelector('.bm-nation__code').textContent === nation; }, 'is-selected');
          var row = document.querySelector('#country_list .is-selected');
          if (row) row.scrollIntoView({ block: 'nearest' });
        });
        // Colours of the player's nation; the ones not sent go back to normal
        var nationVars = [];
        Shiny.addCustomMessageHandler('nation_theme', function(vars) {
          var root = document.documentElement.style;
          nationVars.forEach(function(name) { root.removeProperty(name); });
          nationVars = Object.keys(vars);
          nationVars.forEach(function(name) { root.setProperty(name, vars[name]); });
        });
        Shiny.addCustomMessageHandler('set_speed_active', function(speed) {
          setActive('.bm-btn--speed', function(el) { return el.id === 'speed_' + speed; });
        });

        // Remember how far each career tab was scrolled when something in it is
        // clicked; the profile's Back button returns there once the tab is redrawn.
        var tabScroll = {};
        document.addEventListener('mousedown', function(e) {
          var body = e.target.closest('.career-content__body');
          var tab  = document.querySelector('.career-nav-item.active');
          if (body && tab) tabScroll[tab.dataset.tab] = body.scrollTop;
        }, true);
        Shiny.addCustomMessageHandler('restore_scroll', function(tab) {
          var goal = tabScroll[tab] || 0, tries = 0;
          var timer = setInterval(function() {
            var body = document.querySelector('.career-content__body');
            if (body) body.scrollTop = goal;
            if (!body || Math.abs(body.scrollTop - goal) < 2 || ++tries > 30) clearInterval(timer);
          }, 100);
        });

        // Left column of the race screen: Startlist / Athlete
        function leftColTab(tab) {
          setActive('.left-tab-btn', function(el) { return el.id === 'left_tab_' + tab; });
          setActive('.left-tab-panel', function(el) { return el.id === 'left-panel-' + tab; });
        }
        Shiny.addCustomMessageHandler('showAthleteTab', function(msg) {
          leftColTab('athlete');
          raceDrawer(true);
        });
      ")),
      includeScript("www/js/race.js"),
      includeScript("www/js/range.js"),
      includeScript("www/js/finish.js"),
      includeScript("www/js/peek.js"),
      includeScript("www/js/globe.js")
    ),
    uiOutput("app_shell")
  )
}
