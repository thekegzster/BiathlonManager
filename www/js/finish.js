// The finish line. The server says twice a second what time it is in the race and who
// crosses the line when; in between everyone skis on at their own speed.
(function() {
  var LINE = 0.8, VIEW = 120, SPEED = 7.5;   // where the line is, metres in view, metres a second
  var runs = {}, clock = null, goal = 0, rate = 0, last = 0, frame = null;

  function scene() { return document.getElementById('finish_scene'); }

  function create(r, track) {
    var el = document.createElement('div');
    el.className = 'finisher lane-' + r.lane + (r.own ? ' is-own' : '') + (r.bib ? ' ' + r.bib : '');
    el.dataset.athlete = r.who;
    el.innerHTML = '<div class="finisher__tag"><b></b><img alt=""><span></span></div>';
    el.querySelector('img').src = 'CountryFlags/' + r.nation + '.png';
    el.querySelector('span').textContent = r.name;
    el.appendChild(document.getElementById('skier').content.cloneNode(true));
    el.querySelector('svg').style.setProperty('--beat', -Math.random() + 's');
    track.appendChild(el);
    return el;
  }

  function draw() {
    var box = scene(), width = box.offsetWidth, near = false, taken = [];
    Object.values(runs).sort(function(a, b) { return a.fin - b.fin; }).forEach(function(r) {
      var left = r.fin - clock, metres;
      // Over the line they stand up and glide out
      if (left > 0) metres = -left * SPEED * r.speed;
      else metres = SPEED * r.speed * (-0.5 * left + 1 - Math.exp(left / 2));
      var x = (LINE + metres / VIEW) * width;
      var shown = x > -60 && left > -8;
      r.el.style.display = shown ? '' : 'none';
      if (!shown) return;
      if (left < 9 && left > -2) near = true;
      r.el.style.transform = 'translateX(' + x + 'px)';
      r.el.style.opacity = left < -6 ? (8 + left) / 2 : 1;
      r.el.classList.toggle('is-home', left <= 0);
      r.el.querySelector('b').textContent = left <= 0 ? r.place : '';
      // Names of those in the same lane do not lie over each other
      var hides = taken.some(function(o) { return o.lane === r.lane && Math.abs(o.x - x) < 90; });
      r.el.querySelector('.finisher__tag').style.visibility = hides ? 'hidden' : '';
      if (!hides) taken.push({ lane: r.lane, x: x });
    });
    box.classList.toggle('is-cheering', near);
  }

  function step(now) {
    var dt = Math.min(100, now - last);
    last = now;
    clock = Math.min(goal, clock + rate * dt);
    draw();
    var moving = clock < goal;
    scene().classList.toggle('is-still', !moving);
    frame = moving ? requestAnimationFrame(step) : null;
  }

  Shiny.addCustomMessageHandler('finish_line', function(s) {
    var box = scene(), seen = {};
    if (!box) return;
    if (box.dataset.ready !== '1') { runs = {}; clock = null; box.dataset.ready = '1'; }
    s.runs.forEach(function(r) {
      seen[r.id] = true;
      if (!runs[r.id]) runs[r.id] = { el: create(r, box.querySelector('.finish-track')) };
      Object.assign(runs[r.id], r);
    });
    Object.keys(runs).forEach(function(id) { if (!seen[id]) { runs[id].el.remove(); delete runs[id]; } });
    if (clock === null || s.t < clock || s.t - clock > 40) clock = s.t;
    goal = s.t;
    rate = (goal - clock) / 550;
    if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); }
  });

  // Someone is on the finishing straight
  Shiny.addCustomMessageHandler('finish_live', function(on) {
    var button = document.getElementById('finish_button');
    if (button) button.classList.toggle('is-live', on);
  });

  // Rows of people, and flags of the country the race is in. The race screen is made anew for every race, so they are drawn when it opens.
  var home = '';
  Shiny.addCustomMessageHandler('finish_crowd', function(country) { home = country; crowd(); });
  document.addEventListener('finish-open', crowd);

  function crowd() {
    var box = document.querySelector('.finish-crowd'), country = home;
    if (!box || box.dataset.country === country) return;
    box.dataset.country = country;
    var coats = ['#33415a', '#4a3b4d', '#2f4a4c', '#5a4a3c', '#3d4663', '#59404a', '#6a7384', '#27344a'];
    var skin = ['#e3c1a4', '#cfa685', '#a97c5b', '#ecd0b8', '#7d5a42'], hats = ['#c9d2dd', '#7e8ca3', '#a34b4b', '#3f5f86', '#d8c27a', '#39465c'];
    var pick = function(list) { return list[Math.floor(Math.random() * list.length)]; };
    var html = '';
    for (var row = 0; row < 4; row++) {
      var groups = ['', '', '', ''];
      for (var i = 0; i < 46; i++) {
        var x = i * 22 + (row % 2) * 11 + Math.random() * 6 - 3, y = 24 + row * 27 + Math.random() * 5;
        groups[Math.floor(Math.random() * 4)] += '<path fill="' + pick(coats) + '" d="M' + (x - 9) + ' ' + (y + 44) + ' V' + (y + 17) + ' Q' + x + ' ' + (y + 5) + ' ' + (x + 9) + ' ' + (y + 17) + ' V' + (y + 44) + ' Z"/>' +
          '<circle fill="' + pick(skin) + '" cx="' + x + '" cy="' + y + '" r="6"/><path fill="' + pick(hats) + '" d="M' + (x - 6.5) + ' ' + (y - 0.5) + ' Q' + x + ' ' + (y - 13) + ' ' + (x + 6.5) + ' ' + (y - 0.5) + ' Z"/>';
      }
      html += groups.map(function(g, k) { return '<g class="fans fans--' + k + '">' + g + '</g>'; }).join('');
    }
    var flags = '';
    for (var f = 0; country && f < 15; f++) {
      flags += '<div class="crowd-flag" style="left:' + (2 + f * 6.5 + Math.random() * 3) + '%;bottom:' + (18 + Math.random() * 50) + '%;--beat:' + (-Math.random() * 2) + 's;--size:' + (26 + Math.random() * 14) + 'px"><img alt="" src="CountryFlags/' + country + '.png"></div>';
    }
    box.innerHTML = '<svg viewBox="0 0 1000 150" preserveAspectRatio="xMidYMax slice">' + html + '</svg>' + flags;
  }
})();
