// The whole shooting range. The server says who is on which mat and what their five
// targets look like; only what changed is touched, so hits fall softly.
// One screen lies over the race at a time: 'range' or 'finish'
function raceScreen(name, open) {
  var body = document.querySelector('.race-body');
  if (open === undefined) open = !body.classList.contains('is-' + name);
  ['range', 'finish'].forEach(function(screen) {
    var on = open && screen === name;
    body.classList.toggle('is-' + screen, on);
    document.getElementById(screen + '_button').setAttribute('aria-pressed', on);
    Shiny.setInputValue(screen + '_open', on);
  });
  if (open && name === 'finish') document.dispatchEvent(new Event('finish-open'));
}

Shiny.addCustomMessageHandler('range_mats', function(list) {
  var on = {};
  list.forEach(function(m) { on[m.mat] = m; });
  document.querySelectorAll('#range_screen .mat').forEach(function(el) {
    var m = on[el.dataset.mat], was = el.dataset.key;
    if (!m) {
      if (was) {
        el.className = 'mat';
        delete el.dataset.key; delete el.dataset.athlete;
        el.querySelectorAll('.dot').forEach(function(d) { d.className = 'dot'; });
        el.querySelector('.mat__spares').innerHTML = '';
      }
      return;
    }
    if (was !== m.key) {
      el.dataset.key = m.key; el.dataset.athlete = m.who;
      el.className = 'mat is-taken is-' + m.stance + (m.own ? ' is-own' : '') + (m.bib ? ' ' + m.bib : '');
      el.querySelector('.mat__name').textContent = m.name;
      el.querySelector('img').src = 'CountryFlags/' + m.nation + '.png';
    }
    el.querySelectorAll('.dot').forEach(function(d, i) { if (d.className !== m.dots[i]) d.className = m.dots[i]; });
    var spares = '';
    for (var i = 0; i < 3 && m.spares >= 0; i++) spares += '<i class="spare' + (i < m.spares ? ' is-left' : '') + '"></i>';
    var box = el.querySelector('.mat__spares');
    if (box.innerHTML !== spares) box.innerHTML = spares;
    el.querySelector('.mat__rank').textContent = m.place;
  });
});

// Drag the picked athletes of a relay team into the order they should run
$(document).on('shiny:value', function(e) {
  if (e.name !== 'my_team') return;
  setTimeout(function() {
    document.querySelectorAll('.pick-order').forEach(function(list) {
      new Sortable(list, {
        animation: 150,
        onEnd: function(move) {
          if (move.oldIndex === move.newIndex) return;
          var names = Array.from(document.querySelectorAll('.pick-order .pick')).map(function(p) { return p.dataset.name; });
          Shiny.setInputValue('relay_order', names, { priority: 'event' });
        }
      });
    });
  }, 0);
});
