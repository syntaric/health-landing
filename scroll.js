/*
 * health.syntaric.com: one request, followed while the page scrolls.
 *
 * On wide screens the figure stays on screen (.arch-stage is sticky inside
 * the tall .arch-track) and the scroll position moves one request along its
 * way: from a FHIR application through openFHIR to Unio, to Idem and back,
 * out to the care providers that hold a record, and home again. The camera
 * (the figure's viewBox) closes in on the request and pulls back at the end.
 *
 * The route and the camera are here. The words (captions, what the request
 * carries, which care providers are asked) come from REQUEST in
 * tools/architecture.js, which the build writes into the page as
 * #arch-request. The lines are found by the names tools/architecture.js
 * gives them (#aw-fhir-2, #aw-to-unio, #aw-idem, #aw-out-1 ...).
 *
 * Nothing happens on phones and portrait screens (the narrow figure), with
 * reduced motion, or without this script: the figure stands still, as drawn.
 */
(function () {
  'use strict';

  var svg = document.querySelector('.arch-fig--wide');
  var data = document.getElementById('arch-request');
  var track = document.querySelector('.arch-track');
  var caption = document.querySelector('.arch-caption');
  var progress = document.querySelector('.arch-progress');
  if (!svg || !data || !track || !caption || !progress || !window.matchMedia || !window.requestAnimationFrame) return;

  var REQUEST = JSON.parse(data.textContent);
  var NS = svg.namespaceURI;
  var FULL = svg.getAttribute('viewBox').split(' ').map(Number);
  var root = document.documentElement;
  // the same condition as the stylesheet's, for showing the wide figure
  var wide = window.matchMedia('(min-width: 1000px) and (min-aspect-ratio: 1/1)');
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');

  var ASKED = REQUEST.asked.map(function (k) { return 'out-' + k; });

  /*
   * The way, leg by leg. `w` is the leg's share of the scroll, `z` how far
   * the camera closes in (1 is the whole picture), `step` the caption.
   * `along` moves the request along lines (`back`: against their direction);
   * `across` takes it through a product, from one line's end (1) or start (0)
   * to another's, and `lift` raises the tag clear of that product's mark.
   * `tag` is what it carries; two tags change over halfway.
   */
  var LEGS = [
    { w: 1.0, z: 1 },
    { w: 1.3, z: 1.9,  step: 1, along: ['fhir-2'], tag: 'fhirSearch' },
    { w: 0.9, z: 2.2,  step: 2, across: [['fhir-2', 1], ['to-unio', 0]], lift: 50, tag: ['fhirSearch', 'aql'] },
    { w: 1.2, z: 1.9,  step: 2, along: ['to-unio'], tag: 'aql' },
    { w: 0.7, z: 1.8,  step: 3, across: [['to-unio', 1], ['idem', 0]], lift: 100, tag: ['aql', 'whoIs'] },
    { w: 1.0, z: 1.8,  step: 3, along: ['idem'], tag: 'whoIs' },
    { w: 1.0, z: 1.8,  step: 3, along: ['idem'], back: true, tag: 'numbers' },
    { w: 1.4, z: 1.35, step: 4, along: ASKED, tag: 'asking' },
    { w: 1.4, z: 1.35, step: 5, along: ASKED, back: true, tag: 'answers' },
    { w: 0.7, z: 1.8,  step: 5, across: [['idem', 0], ['to-unio', 1]], lift: 100, tag: ['answers', 'result'] },
    { w: 1.2, z: 1.9,  step: 6, along: ['to-unio'], back: true, tag: 'result' },
    { w: 0.9, z: 2.2,  step: 6, across: [['to-unio', 0], ['fhir-2', 1]], lift: 50, tag: ['result', 'fhirResult'] },
    { w: 1.3, z: 1.9,  step: 7, along: ['fhir-2'], back: true, tag: 'fhirResult' },
    { w: 1.0, z: 1 }
  ];
  var LAST = LEGS.length - 1;
  var TOTAL = LEGS.reduce(function (sum, leg) { return sum + leg.w; }, 0);
  var IDEM_FROM = LEGS.findIndex(function (leg) { return leg.along && leg.along[0] === 'idem'; });

  var el = function (name, attrs) { var e = document.createElementNS(NS, name); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; };
  var clamp = function (x, lo, hi) { return Math.max(lo, Math.min(hi, x)); };
  var smooth = function (x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  var line = function (name) { return svg.querySelector('#aw-' + name); };
  var at = function (name, where) { var q = line(name); return q.getPointAtLength(where * q.getTotalLength()); };

  var paths = [].slice.call(svg.querySelectorAll('.arch-lines path'));
  var care = [].slice.call(svg.querySelectorAll('[data-care]'));
  var capN = caption.querySelector('.arch-caption-n'), capText = caption.querySelector('.arch-caption-text');

  // the request and its tag lie over the figure, under the products' cards
  var layer = el('g', { 'aria-hidden': 'true' });
  svg.insertBefore(layer, svg.querySelector('.arch-card'));
  var points = ASKED.map(function () { return layer.appendChild(el('circle', { class: 'arch-req', r: 7 })); });
  var tag = layer.appendChild(el('g', { class: 'arch-req-tag' }));
  var tagBox = tag.appendChild(el('rect', { rx: 4 }));
  var tagLines = [tag.appendChild(el('text', {})), tag.appendChild(el('text', {}))];

  /** Draws the figure as it is at `p` of the way (0 to 1). */
  function draw(p) {
    var acc = 0, i = 0;
    for (i = 0; i < LAST; i++) { if (p * TOTAL < acc + LEGS[i].w) break; acc += LEGS[i].w; }
    var leg = LEGS[i], u = clamp((p * TOTAL - acc) / leg.w, 0, 1), onWay = i > 0 && i < LAST;

    // where the request is; inside a product it is out of sight
    var pts = [], seen = 1;
    if (leg.across) {
      var a = at(leg.across[0][0], leg.across[0][1]), b = at(leg.across[1][0], leg.across[1][1]);
      pts.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
      seen = clamp(Math.abs(u - 0.5) * 5 - 0.5, 0, 1);
    }
    if (leg.along) leg.along.forEach(function (name) { pts.push(at(name, leg.back ? 1 - u : u)); });
    points.forEach(function (c, k) {
      c.style.display = pts[k] ? '' : 'none';
      if (pts[k]) { c.setAttribute('cx', pts[k].x); c.setAttribute('cy', pts[k].y); c.style.opacity = seen; }
    });

    // the lines the request has used stay; the others step back
    var used = {};
    for (var k = 1; k <= i; k++) (LEGS[k].along || []).forEach(function (name) { used['aw-' + name] = true; });
    paths.forEach(function (q) { q.style.opacity = !onWay || used[q.id] || (!q.id && i >= IDEM_FROM) ? '' : '0.14'; });
    // care providers that hold no record are not asked
    care.forEach(function (icon) { icon.style.opacity = leg.along === ASKED && REQUEST.asked.indexOf(+icon.getAttribute('data-care')) < 0 ? '0.25' : ''; });

    // the camera: closes in at the start of a leg, keeps the request in the
    // middle of what the caption leaves free, never leaves the picture
    var before = LEGS[Math.max(0, i - 1)].z, z = before + (leg.z - before) * smooth(u / 0.5);
    var w = FULL[2] / z, h = FULL[3] / z, cx = FULL[0] + FULL[2] / 2, cy = FULL[1] + FULL[3] / 2;
    if (pts.length) {
      cx = pts.reduce(function (s, q) { return s + q.x; }, 0) / pts.length;
      cy = pts.reduce(function (s, q) { return s + q.y; }, 0) / pts.length;
      cy += caption.offsetHeight / 2 / Math.min(svg.clientWidth / w, svg.clientHeight / h);
    }
    var vx = clamp(cx - w / 2, FULL[0], FULL[0] + FULL[2] - w), vy = clamp(cy - h / 2, FULL[1], FULL[1] + FULL[3] - h);
    svg.setAttribute('viewBox', [vx, vy, w, h].map(function (n) { return Math.round(n * 100) / 100; }).join(' '));

    // what the request carries, above it and inside the view
    var words = pts.length && leg.tag ? REQUEST.tags[Array.isArray(leg.tag) ? leg.tag[u < 0.5 ? 0 : 1] : leg.tag] : null;
    tag.style.display = words ? '' : 'none';
    if (words) {
      var anchor = leg.along === ASKED ? at(ASKED[0], 0) : pts[0], longest = 0;
      tagLines.forEach(function (t, n) { t.textContent = words[n] || ''; longest = Math.max(longest, t.getComputedTextLength()); });
      var tw = longest + 20, th = 10 + 17 * words.length;
      var x = clamp(anchor.x - tw / 2, vx + 8, vx + w - tw - 8), y = Math.max(vy + 8, anchor.y - 20 - th - (leg.lift || 0) * Math.sin(Math.PI * u));
      tagBox.setAttribute('x', x); tagBox.setAttribute('y', y); tagBox.setAttribute('width', tw); tagBox.setAttribute('height', th);
      tagLines.forEach(function (t, n) { t.setAttribute('x', x + 10); t.setAttribute('y', y + 18 + 17 * n); });
      tag.style.opacity = Array.isArray(leg.tag) ? clamp(Math.abs(u - 0.5) * 5 - 0.5, 0, 1) : 1;
    }

    var step = leg.step || 0, text = step ? REQUEST.steps[step - 1] : (i === 0 ? REQUEST.hint : '');
    if (capText.textContent !== text) capText.textContent = text;
    capN.textContent = step ? step + ' / ' + REQUEST.steps.length : '';
    caption.classList.toggle('is-step', step > 0);
    svg.classList.toggle('is-following', onWay);
    progress.style.transform = 'scaleX(' + p + ')';
  }

  /** The figure as it is drawn: whole, every line and care provider plain. */
  function reset() {
    svg.setAttribute('viewBox', FULL.join(' '));
    svg.classList.remove('is-following');
    paths.concat(care).forEach(function (e) { e.style.opacity = ''; });
    points.forEach(function (c) { c.style.display = 'none'; });
    tag.style.display = 'none';
  }

  // The scroll position is where the request should be; what is shown
  // follows it over a few frames, so a wheel step does not jump the camera.
  var active = false, shown = 0, waiting = 0;
  function wanted() {
    var room = track.offsetHeight - window.innerHeight;
    return room > 0 ? clamp(-track.getBoundingClientRect().top / room, 0, 1) : 0;
  }
  function frame() {
    waiting = 0;
    if (!active) return;
    var target = wanted();
    shown = Math.abs(target - shown) < 0.0005 ? target : shown + (target - shown) * 0.2;
    draw(shown);
    if (shown !== target) waiting = requestAnimationFrame(frame);
  }
  function follow() { if (active && !waiting) waiting = requestAnimationFrame(frame); }
  function sync() {
    active = wide.matches && !still.matches;
    root.classList.toggle('arch-scroll', active);
    if (active) { shown = wanted(); draw(shown); } else reset();
  }

  window.addEventListener('scroll', follow, { passive: true });
  window.addEventListener('resize', function () { if (active) { shown = wanted(); draw(shown); } });
  [wide, still].forEach(function (q) { if (q.addEventListener) q.addEventListener('change', sync); else q.addListener(sync); });
  sync();
})();
