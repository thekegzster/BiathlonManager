// The live race screen: side drawer and the course map.

// Startlist and athlete details, over the right side of the race screen
function raceDrawer(open) {
  document.getElementById('race_drawer').classList.toggle('is-open', open);
  $('#startlist table.dataTable').DataTable().columns.adjust();
}

// Anything that stands for an athlete opens their page
$(document).on('click keydown', '[data-athlete]', function(e) {
  if (e.type === 'click' || e.key === 'Enter') Shiny.setInputValue('view_athlete', this.dataset.athlete, { priority: 'event' });
});

// One click on an athlete's sights: the bullets on the target move along, so the
// player sees where the next ones should land.
function clickSights(button, direction) {
  var box = button.parentElement, d = box.dataset;
  if (direction === 'left' || direction === 'right') d.x = +d.x + (direction === 'right' ? 1 : -1);
  else d.y = +d.y + (direction === 'up' ? 1 : -1);
  showClicks(box);
  var all = { key: {}, x: {}, y: {} };
  document.querySelectorAll('.sights').forEach(function(s) {
    all.key[s.dataset.name] = s.dataset.key;
    all.x[s.dataset.name] = +s.dataset.x;
    all.y[s.dataset.name] = +s.dataset.y;
  });
  Shiny.setInputValue('coach_clicks', all);
}
function showClicks(box) {
  var d = box.dataset;
  box.querySelector('.target__shots').setAttribute('transform', 'translate(' + d.x * d.step + ',' + -d.y * d.step + ')');
}
$(document).on('shiny:value', function(e) {
  if (e.name === 'coach_call' || e.name === 'zero_room') setTimeout(function() { document.querySelectorAll('.sights').forEach(showClicks); }, 0);
});

// The server says where everyone is about twice a second; in between, the flags
// ski on along the course. Positions run from 0 (start) to 1 (a full lap).
(function() {
  var markers = {}, frame = null, last = 0;

  // Where a name tag may sit around its flag, nearest first
  var SPOTS = [];
  [0, 1, -1, 2, -2].forEach(function(col) {
    [1, 2, 3, 4, 5].forEach(function(row) {
      SPOTS.push([col * 58, -21 * row], [col * 58, 21 * row]);
    });
  });
  SPOTS.sort(function(a, b) { return Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]); });

  function create(m, box) {
    var el = document.createElement('div');
    el.className = 'map-marker' + (m.own ? ' is-own' : '');
    el.innerHTML = '<img alt=""><span></span>';
    el.querySelector('img').src = 'CountryFlags/' + m.nation + '.png';
    box.appendChild(el);
    return { el: el, side: 0, tag: el.querySelector('span'), x: m.x, goal: m.x, speed: 0, spot: 0 };
  }

  function draw() {
    var box = document.getElementById('course_map');
    if (!box || !box.offsetWidth || box.dataset.ready !== '1') return;
    var path = box.querySelector('path.course-line'), length = path.getTotalLength();
    var sx = box.offsetWidth / 700, sy = box.offsetHeight / 230;

    // The range is the last stretch of the lap, a straight one
    var line = path.getPointAtLength(length), from = path.getPointAtLength(box.dataset.range * length).x, to = line.x;
    var range = box.querySelector('.course-range'), sign = box.querySelector('.course__range');
    range.setAttribute('x1', from); range.setAttribute('x2', to);
    range.setAttribute('y1', line.y); range.setAttribute('y2', line.y);
    var finish = box.querySelector('.course-finish');
    finish.setAttribute('x1', to); finish.setAttribute('x2', to);
    finish.setAttribute('y1', line.y - 8); finish.setAttribute('y2', line.y + 8);
    var middle = (from + to) / 2 * sx;
    sign.style.left = middle + 'px'; sign.style.top = (line.y * sy + 9) + 'px';
    var taken = [{ x: middle, y: sign.offsetTop + 8, w: 20, h: 8 }];
    var list = Object.values(markers).sort(function(a, b) { return (b.own - a.own) || (a.minor - b.minor) || (a.name < b.name ? -1 : 1); });

    list.forEach(function(m) {
      var p = path.getPointAtLength((m.x % 1) * length);
      m.px = p.x * sx; m.py = p.y * sy;
      if (m.side) {  // a big field skis side by side
        var q = path.getPointAtLength(((m.x + 0.002) % 1) * length), dx = (q.x - p.x) * sx, dy = (q.y - p.y) * sy, d = Math.hypot(dx, dy) || 1;
        m.px -= dy / d * 9 * m.side; m.py += dx / d * 9 * m.side;
      }
      m.el.style.transform = 'translate(' + m.px + 'px,' + m.py + 'px)';
      taken.push({ x: m.px, y: m.py, w: 12, h: 8 });
    });
    list.forEach(function(m) {
      if (!m.tag.textContent) { m.tag.style.visibility = 'hidden'; return; }
      var w = m.tag.offsetWidth / 2 + 2, h = 10;
      var at = function(i) {
        return { x: Math.max(w, Math.min(box.offsetWidth - w, m.px + SPOTS[i][0])),
                 y: Math.max(h, Math.min(box.offsetHeight - h, m.py + SPOTS[i][1])), w: w, h: h };
      };
      var free = function(r) {
        return taken.every(function(o) { return Math.abs(o.x - r.x) >= o.w + r.w || Math.abs(o.y - r.y) >= o.h + r.h; });
      };
      // Stay put while there is room, otherwise take the nearest free spot
      var spot = m.spot;
      if (!free(at(spot))) {
        spot = SPOTS.findIndex(function(_, i) { return free(at(i)); });
        if (spot < 0) spot = m.spot;
      }
      m.spot = spot;
      // In a crowd, plain numbers that would end up far from their flag are left out
      var crowded = m.minor && !m.own && Math.abs(SPOTS[spot][0]) + Math.abs(SPOTS[spot][1]) > 45;
      m.tag.style.visibility = crowded ? 'hidden' : 'visible';
      if (crowded) return;
      var r = at(spot);
      taken.push(r);
      m.tag.style.transform = 'translate(-50%, -50%) translate(' + (r.x - m.px) + 'px,' + (r.y - m.py) + 'px)';
    });
  }

  function step(now) {
    var dt = Math.min(100, now - last), moving = false;
    last = now;
    Object.values(markers).forEach(function(m) {
      if (m.x >= m.goal) return;
      m.x = Math.min(m.goal, m.x + m.speed * dt);
      moving = true;
    });
    draw();
    frame = moving ? requestAnimationFrame(step) : null;
  }

  Shiny.addCustomMessageHandler('course', function(now) {
    var box = document.getElementById('course_map'), list = now.flags;
    if (!box) return;
    var path = box.querySelector('path.course-line');
    if (path.getAttribute('d') !== now.path) path.setAttribute('d', now.path);
    // The screen was built anew
    if (box.dataset.ready !== '1') { markers = {}; box.dataset.ready = '1'; }

    var seen = {};
    list.forEach(function(m) {
      if (!isFinite(m.x)) return;  // one bad position would stop the whole map
      seen[m.id] = true;
      var k = markers[m.id];
      if (!k) k = markers[m.id] = create(m, box);
      k.own = m.own; k.side = m.side; k.el.classList.toggle('is-small', m.small); k.name = m.id; k.minor = m.minor;
      k.el.dataset.athlete = m.who;
      k.tag.textContent = m.label;
      var goal = Math.floor(k.x) + m.x;
      if (goal < k.x - 0.3) goal += 1;                    // on to the next lap
      if (goal < k.x || goal - k.x > 0.4) k.x = goal;     // jumped in time
      k.goal = goal;
      k.speed = (goal - k.x) / 550;
    });
    Object.keys(markers).forEach(function(id) {
      if (!seen[id]) { markers[id].el.remove(); delete markers[id]; }
    });
    if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); }
  });
  window.addEventListener('resize', draw);
})();
