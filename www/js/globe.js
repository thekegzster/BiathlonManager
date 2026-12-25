// The season on a globe (Calendar tab): drag to turn, wheel or pinch to zoom, click a stop.
// The stops come from the numbered buttons in the panel (#calendar_stops), the countries
// from world.json: each has parts that lie close together, as rings of lon, lat in 1/100 degrees.
(function () {
  const RAD = Math.PI / 180, MAX_ZOOM = 9;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let world = null, canvas = null, ctx, W = 0, H = 0, room = 0;
  let stops = [], series = null, flags = {}, hover = -1, pins = [];
  let view = { lon: 12, lat: 48, zoom: 1 }, goal = null, spin = null, dirty = true, running = false;
  // The countries are only drawn again when the globe moves
  const land = document.createElement('canvas'), lctx = land.getContext('2d');

  const unit = (lon, lat) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  const dot  = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ---- Data ----
  function load() {
    if (world) return;
    world = [];
    fetch('world.json').then(r => r.json()).then(data => {
      world = data.flatMap(c => c.parts.map(rings => {
        rings = rings.map(flat => {
          const p = [];
          for (let i = 0; i < flat.length; i += 2) p.push(unit(flat[i] / 100, flat[i + 1] / 100));
          // The edge of the map is no border
          p.seam = flat.filter((_, i) => i % 2 === 0).map(lon => Math.abs(lon) > 17990);
          return p;
        });
        const all = rings.flat(), mid = norm(all.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]));
        const lon = Math.atan2(mid[1], mid[0]), lat = Math.asin(mid[2]);
        return { id: c.id[0], rings, mid, reach: Math.acos(clamp(Math.min(...all.map(p => dot(p, mid))), -1, 1)),
                 east: [-Math.sin(lon), Math.cos(lon), 0], north: [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)] };
      }));
      dirty = true;
    });
  }
  function flag(code) {
    if (!flags[code]) {
      flags[code] = new Image();
      flags[code].onload = () => { dirty = true; };
      flags[code].src = 'CountryFlags/' + code + '.png';
    }
    return flags[code];
  }

  // ---- Projection: seen from far away ----
  let E, N, O, R, cx, cy;
  function aim() {
    O = unit(view.lon, view.lat);
    E = [-Math.sin(view.lon * RAD), Math.cos(view.lon * RAD), 0];
    N = [-Math.sin(view.lat * RAD) * Math.cos(view.lon * RAD), -Math.sin(view.lat * RAD) * Math.sin(view.lon * RAD), Math.cos(view.lat * RAD)];
    cx = room / 2; cy = H / 2;
    R = Math.min(room, H) * 0.465 * view.zoom;
  }
  const at = p => [cx + R * dot(p, E), cy - R * dot(p, N), dot(p, O)];

  // Points behind the horizon move onto it, so a country ends there
  function shape(part) {
    const fill = new Path2D(), line = new Path2D();
    for (const ring of part.rings) {
      let open = false, any = false;
      const xy = ring.map(p => {
        let x = dot(p, E), y = dot(p, N);
        const front = dot(p, O) >= 0;
        if (!front) { const l = Math.hypot(x, y) || 1e-9; x /= l; y /= l; } else any = true;
        return [cx + R * x, cy - R * y, front];
      });
      if (!any) continue;
      xy.forEach((q, i) => i ? fill.lineTo(q[0], q[1]) : fill.moveTo(q[0], q[1]));
      fill.closePath();
      for (let i = 0; i <= xy.length; i++) {
        const k = i % xy.length, before = (i + xy.length - 1) % xy.length;
        if (!xy[k][2] || (ring.seam[k] && ring.seam[before])) { open = false; if (xy[k][2]) { line.moveTo(xy[k][0], xy[k][1]); open = true; } continue; }
        if (open) line.lineTo(xy[k][0], xy[k][1]); else line.moveTo(xy[k][0], xy[k][1]);
        open = true;
      }
    }
    return { fill, line };
  }

  // The flag lies on the country like a cloth: it turns and tilts with the globe
  function drape(c, part, path, img) {
    const ex = dot(part.east, E), ey = -dot(part.east, N), nx = dot(part.north, E), ny = -dot(part.north, N);
    const mx = dot(part.mid, E), my = -dot(part.mid, N), det = ex * ny - nx * ey;
    if (Math.abs(det) < 0.06) return false;
    let u0 = 9, u1 = -9, v0 = 9, v1 = -9;
    for (const ring of part.rings) for (const p of ring) {
      let x = dot(p, E), y = -dot(p, N);
      if (dot(p, O) < 0) { const l = Math.hypot(x, y) || 1e-9; x /= l; y /= l; }
      x -= mx; y -= my;
      const u = (x * ny - y * nx) / det, v = (y * ex - x * ey) / det;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    // All of the flag shows, unless the country is much longer or wider
    const ratio = img.naturalWidth / img.naturalHeight, wide = u1 - u0, tall = v1 - v0;
    const w = Math.max(wide, tall * ratio * 0.5) * 1.01, h = Math.max(tall, wide / ratio * 0.5) * 1.01;
    const u = (u0 + u1 - w) / 2, v = (v0 + v1 + h) / 2, s = w / img.naturalWidth, r = h / img.naturalHeight;
    c.save();
    c.clip(path, 'evenodd');
    c.transform(R * ex * s, R * ey * s, -R * nx * r, -R * ny * r, cx + R * (mx + u * ex + v * nx), cy + R * (my + u * ey + v * ny));
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, 0, 0);
    c.restore();
    return true;
  }

  function drawLand(scale) {
    const c = lctx;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, W, H);
    const sea = c.createRadialGradient(cx - R * 0.35, cy - R * 0.45, R * 0.1, cx, cy, R);
    sea.addColorStop(0, '#1a2c47'); sea.addColorStop(0.75, '#101d33'); sea.addColorStop(1, '#0a1424');
    c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fillStyle = sea; c.fill();
    c.strokeStyle = '#3a5277'; c.lineWidth = 1.2; c.stroke();

    c.strokeStyle = 'rgba(148,175,215,0.09)'; c.lineWidth = 1;
    const wire = (from, to, point) => {
      c.beginPath();
      for (let a = from, on = false; a <= to; a += 4) { const q = at(point(a)); if (q[2] < 0) { on = false; continue; } on ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); on = true; }
      c.stroke();
    };
    for (let lat = -60; lat <= 60; lat += 30) wire(-180, 180, lon => unit(lon, lat));
    for (let lon = -180; lon < 180; lon += 30) wire(-84, 84, lat => unit(lon, lat));

    const hosts = new Set(stops.map(s => s.country)), later = [], others = new Path2D(), borders = new Path2D();
    c.lineJoin = 'round';
    for (const part of world || []) {
      const away = Math.acos(clamp(dot(part.mid, O), -1, 1));
      if (away - part.reach > Math.PI / 2) continue;
      const path = shape(part);
      if (hosts.has(part.id)) { later.push([part, path]); continue; }
      others.addPath(path.fill); borders.addPath(path.line);
    }
    c.fillStyle = '#3c4553'; c.fill(others);
    c.strokeStyle = '#7d8898'; c.lineWidth = 0.7; c.stroke(borders);
    for (const [part, path] of later) {
      const img = flag(part.id);
      c.fillStyle = '#66707f'; c.fill(path.fill, 'evenodd');
      if (img.complete && img.naturalWidth) drape(c, part, path.fill, img);
      c.strokeStyle = 'rgba(8,14,26,0.85)'; c.lineWidth = 1.1; c.stroke(path.line);
    }
    // Darker towards the edge
    const rim = c.createRadialGradient(cx, cy, R * 0.72, cx, cy, R);
    rim.addColorStop(0, 'rgba(5,10,20,0)'); rim.addColorStop(1, 'rgba(5,10,20,0.5)');
    c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fillStyle = rim; c.fill();
  }

  // ---- The season ----
  // The way from one stop to the next: in the air, and a little to the side, so it bends from
  // wherever you look and the way back doesn't lie on the way there
  function flight(a, b) {
    const angle = Math.acos(clamp(dot(a, b), -1, 1)), n = 40, out = [];
    if (angle < 1e-4) return out;
    const lift = Math.min(0.32, 0.012 + 0.3 * angle), bend = 0.004 + 0.13 * angle;
    const side = norm([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
    for (let i = 0; i <= n; i++) {
      const t = i / n, k = Math.sin((1 - t) * angle) / Math.sin(angle), m = Math.sin(t * angle) / Math.sin(angle), high = Math.sin(Math.PI * t);
      out.push(norm(a.map((x, j) => x * k + b[j] * m - side[j] * bend * high)).map(x => x * (1 + lift * high)));
    }
    return out;
  }
  function trace(path) {
    ctx.beginPath();
    let on = false;
    for (const p of path) {
      const x = dot(p, E), y = dot(p, N);
      if (dot(p, O) < 0 && x * x + y * y < 1) { on = false; continue; }
      const px = cx + R * x, py = cy - R * y;
      on ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      on = true;
    }
  }

  // Numbers that would cover each other move apart
  function placePins() {
    pins = stops.map((s, i) => { const q = at(s.p); return { i, x0: q[0], y0: q[1], x: q[0], y: q[1] - 16, show: q[2] > 0.02 }; });
    const seen = pins.filter(p => p.show), gap = 25;
    for (let round = 0; round < 60; round++) {
      let moved = false;
      for (let a = 0; a < seen.length; a++) for (let b = a + 1; b < seen.length; b++) {
        const p = seen[a], q = seen[b];
        let dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
        if (d >= gap) continue;
        if (d < 0.5) { dx = Math.cos(b * 2.4); dy = Math.sin(b * 2.4); d = 1; }
        const push = (gap - d) / 2 + 0.2;
        p.x -= dx / d * push; p.y -= dy / d * push; q.x += dx / d * push; q.y += dy / d * push;
        moved = true;
      }
      if (!moved) break;
    }
  }

  function draw(now, scale) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(land, 0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.lineCap = 'round';
    stops.forEach((s, i) => {
      if (!s.way) return;
      const flown = s.done || s.now;
      trace(s.way);
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(6,11,21,0.75)'; ctx.lineWidth = 4.5; ctx.stroke();
      trace(s.way);
      if (!flown) { ctx.setLineDash([7, 7]); ctx.lineDashOffset = still.matches ? 0 : -now / 55 % 14; }
      ctx.strokeStyle = flown ? '#ffffff' : '#ffd25e'; ctx.lineWidth = 2; ctx.stroke();
    });
    ctx.setLineDash([]);

    placePins();
    const order = pins.filter(p => p.show).sort((a, b) => (stops[a.i].picked || a.i === hover) - (stops[b.i].picked || b.i === hover));
    for (const p of order) {
      ctx.beginPath(); ctx.moveTo(p.x0, p.y0); ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = 'rgba(6,11,21,0.8)'; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x0, p.y0, 2.8, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#060b15'; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of order) {
      const s = stops[p.i], big = s.picked || p.i === hover, r = big ? 14 : 11;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7);
      ctx.fillStyle = s.picked ? '#ffffff' : s.champs ? '#d4aa3a' : s.done ? '#53617a' : '#10203a'; ctx.fill();
      ctx.strokeStyle = s.picked ? '#10203a' : '#ffffff'; ctx.lineWidth = s.picked ? 2 : 1.5; ctx.stroke();
      ctx.fillStyle = s.picked || s.champs ? '#10203a' : '#fff';
      ctx.font = `800 ${big ? 14 : 12}px Inter, system-ui, sans-serif`;
      ctx.fillText(s.label, p.x, p.y + 0.5);
      if (p.i === hover) {
        ctx.font = '700 13px Inter, system-ui, sans-serif';
        const w = ctx.measureText(s.name).width + 18, x = clamp(p.x, w / 2 + 4, W - w / 2 - 4), y = p.y - 32;
        ctx.beginPath(); ctx.roundRect(x - w / 2, y - 13, w, 26, 5); ctx.fillStyle = '#fff'; ctx.fill();
        ctx.fillStyle = '#10203a'; ctx.fillText(s.name, x, y + 0.5);
      }
    }
  }

  // ---- Moving ----
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  function flyTo(to) {
    spin = null;
    const from = { ...view }, turn = ((to.lon - from.lon + 540) % 360) - 180;
    if (still.matches) { Object.assign(view, to); dirty = true; return; }
    goal = { from, to: { zoom: view.zoom, ...to }, turn, start: performance.now(), time: 900 };
  }
  function frame(now) {
    if (!canvas || !canvas.isConnected) { running = false; canvas = null; return; }
    requestAnimationFrame(frame);
    if (document.hidden || canvas.offsetParent === null) return;
    resize();
    if (goal) {
      const t = Math.min(1, (now - goal.start) / goal.time), k = ease(t);
      view.lon = goal.from.lon + goal.turn * k;
      view.lat = goal.from.lat + (goal.to.lat - goal.from.lat) * k;
      view.zoom = goal.from.zoom * Math.pow(goal.to.zoom / goal.from.zoom, k);
      if (t === 1) goal = null;
      dirty = true;
    } else if (spin) {
      view.lon += spin.x; view.lat = clamp(view.lat + spin.y, -85, 85);
      spin.x *= 0.94; spin.y *= 0.94;
      if (Math.hypot(spin.x, spin.y) < 0.01) spin = null;
      dirty = true;
    }
    const scale = canvas.width / W;
    // Where turning is slow, the countries are drawn coarser until the globe rests
    const gap = now - before;
    before = now;
    if (dirty && moving && gap < 500) slow = slow * 0.8 + gap * 0.2;
    const sharp = dirty && slow > 30 ? Math.max(0.5, scale * 0.5) : scale;
    if (dirty || coarse) {
      const w = Math.round(W * sharp), h = Math.round(H * sharp);
      if (land.width !== w || land.height !== h) { land.width = w; land.height = h; }
      aim(); drawLand(sharp);
      coarse = sharp < scale; moving = dirty; dirty = true;
    } else moving = false;
    // The dashes move at a calm pace; that doesn't need every frame
    if (dirty || (!still.matches && now - drawn > 40)) { draw(now, scale); drawn = now; }
    dirty = false;
  }
  let drawn = 0, before = 0, slow = 16, moving = false, coarse = false;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, scale = Math.min(2, devicePixelRatio || 1);
    const panel = document.querySelector('.globe-panel');
    const free  = panel && panel.offsetLeft > w * 0.4 ? panel.offsetLeft : w;
    if (w === W && h === H && free === room && canvas.width === Math.round(w * scale)) return;
    W = w; H = h; room = free;
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    dirty = true;
  }
  const zoomBy = k => { goal = null; view.zoom = clamp(view.zoom * k, 0.9, MAX_ZOOM); dirty = true; };

  // ---- Mouse and touch ----
  function listen() {
    const fingers = new Map();
    let from = null, last = null, wide = 0;
    const spot = e => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const find = ([x, y]) => {
      let best = -1, near = 17;
      for (const p of pins) if (p.show) {
        const d = Math.min(Math.hypot(p.x - x, p.y - y), Math.hypot(p.x0 - x, p.y0 - y) + 6);
        if (d < near) { near = d; best = p.i; }
      }
      return best;
    };
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, spot(e));
      goal = spin = null; from = last = spot(e); wide = 0;
      if (fingers.size > 1) from = null;
      canvas.classList.add('is-held');
    });
    canvas.addEventListener('pointermove', e => {
      const now = spot(e);
      if (!fingers.has(e.pointerId)) {
        const h = find(now);
        if (h !== hover) { hover = h; dirty = true; canvas.classList.toggle('is-over', h >= 0); }
        return;
      }
      fingers.set(e.pointerId, now);
      if (fingers.size > 1) {
        const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (wide) zoomBy(d / wide);
        wide = d;
        return;
      }
      if (!last) { last = now; return; }
      const k = 1 / (R * RAD), dx = -(now[0] - last[0]) * k / Math.max(0.35, Math.cos(view.lat * RAD)), dy = (now[1] - last[1]) * k;
      view.lon += dx; view.lat = clamp(view.lat + dy, -85, 85);
      spin = null; canvas.speed = { x: dx, y: dy, t: e.timeStamp };
      last = now; dirty = true;
    });
    const up = e => {
      fingers.delete(e.pointerId);
      canvas.classList.remove('is-held');
      const now = spot(e), moved = from ? Math.hypot(now[0] - from[0], now[1] - from[1]) : 99;
      if (e.type === 'pointerup' && moved < 5) { const i = find(now); if (i >= 0) pick(stops[i].round); }
      else if (canvas.speed && e.timeStamp - canvas.speed.t < 60 && !still.matches) spin = { x: canvas.speed.x, y: canvas.speed.y };
      canvas.speed = null; last = from = null; wide = 0;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { if (hover >= 0) { hover = -1; dirty = true; } });
    canvas.addEventListener('wheel', e => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  }
  const pick = round => Shiny.setInputValue('calendar_pick', round, { priority: 'event' });

  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-globe-zoom]');
    if (b) { aim(); goal = { from: { ...view }, to: { ...view, zoom: clamp(view.zoom * +b.dataset.globeZoom, 0.9, MAX_ZOOM) }, turn: 0, start: performance.now(), time: 250 }; }
  });

  // Turn to where the season takes place, as close as all of it fits
  function overview() {
    if (!stops.length) return;
    const mid = norm(stops.reduce((s, x) => [s[0] + x.p[0], s[1] + x.p[1], s[2] + x.p[2]], [0, 0, 0]));
    const far = Math.max(...stops.map(s => Math.acos(clamp(dot(s.p, mid), -1, 1))));
    return { lon: Math.atan2(mid[1], mid[0]) / RAD, lat: Math.asin(mid[2]) / RAD - 4, zoom: clamp(0.5 / Math.sin(Math.min(far, 1.5)), 1.1, 2) };
  }

  // ---- New stops from the server ----
  function update() {
    const box = document.querySelector('.globe-stops'), now = document.getElementById('globe');
    if (!box || !now) return;
    load();
    const fresh = now !== canvas;
    if (fresh) { canvas = now; ctx = canvas.getContext('2d'); W = 0; listen(); }
    const picked = (stops.find(s => s.picked) || {}).round;
    stops = [...box.querySelectorAll('button')].map(b => ({
      p: unit(+b.dataset.lon, +b.dataset.lat), lon: +b.dataset.lon, lat: +b.dataset.lat, country: b.dataset.country, name: b.dataset.name, label: b.textContent.trim(),
      round: +b.dataset.round, done: b.classList.contains('is-done'), now: b.classList.contains('is-now'), champs: b.classList.contains('is-champs'), picked: b.classList.contains('is-picked')
    }));
    stops.forEach((s, i) => { s.way = i ? flight(stops[i - 1].p, s.p) : null; });
    hover = -1;
    const one = stops.find(s => s.picked);
    if (box.dataset.series !== series) {
      const to = overview();
      if (series === null && to) Object.assign(view, to); else if (to) flyTo(to);
      series = box.dataset.series;
    } else if (one && one.round !== picked && !fresh) {
      flyTo({ lon: one.lon, lat: clamp(one.lat - 4, -80, 80) });
    }
    dirty = true;
    if (!running) { running = true; requestAnimationFrame(frame); }
  }
  // Back on the page Shiny puts the old stops in without an event, so the box itself is watched
  const watch = new MutationObserver(update);
  $(document).on('shiny:bound', e => {
    if (e.target.id !== 'calendar_stops') return;
    watch.disconnect();
    watch.observe(e.target, { childList: true });
    update();
  });
})();
