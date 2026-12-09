// Small animated pixel diagrams, one per section. Same language as picto.js
// (and uses its helpers, window.TDSPixel): square cells of ink on paper, Bayer
// stipple, hashed grain, shapes that erode into rising grain and re-form.
// Each diagram is drawn on a fixed grid of W x H cells and shown at a whole
// number of device pixels per cell, so the squares stay crisp.
//   archive   : shelves of boxes and a server rack, crumbling and re-forming
//   anon      : a document whose names and logo dissolve into neutral labels
//   pipeline  : archive > scope > lock > contract > anonymised copy > model
//   scope     : files ticked in, HR / payroll / health / passwords greyed out
//   value     : bars of stacked files growing with the years covered
// ?t=SECONDS freezes every diagram on one frame; prefers-reduced-motion shows
// a chosen still frame. window.__diagSet(t) does the same from a test script.
(function () {
  var P = window.TDSPixel;
  var nodes = document.querySelectorAll("canvas[data-diagram]");
  if (!P || !nodes.length || !nodes[0].getContext) return;
  var hash = P.hash, smooth = P.smooth, clamp = P.clamp, fbm = P.fbm, bayer = P.bayer;
  var INK = P.INK, FPS = 13, MAXCSS = 4, SEED = 0x51a7e3;

  function ramp(t, a, b) { return smooth(clamp((t - a) / (b - a), 0, 1)); }
  function frac(v) { return v - Math.floor(v); }

  // ---------- 3x5 pixel font (M, N, W wider) ----------
  var F = {
    A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110",
    E: "111100110100111", F: "111100110100100", G: "011100101101011", H: "101101111101101",
    I: "111010010010111", K: "101101110101101", L: "100100100100111", O: "010101101101010",
    P: "110101110100100", R: "110101110101101", S: "011100010001110", T: "111010010010010",
    U: "101101101101111", V: "101101101101010", X: "101101010101101", Y: "101101010010010",
    "0": "111101101101111", "1": "010110010010111", "2": "110001010100111", "3": "110001010001110",
    "4": "101101111001001", "5": "111100110001110", "6": "011100111101111", "7": "111001010010010",
    "8": "111101111101111", "9": "111101111001110", "-": "000000111000000",
    M: "1000111011101011000110001", N: "10011101101110011001", W: "1000110001101011101110001",
    ":": "01010", ".": "00001", " ": "000000000000000"
  };
  function glyphW(ch) { return ch === "M" || ch === "W" ? 5 : ch === "N" ? 4 : (ch === ":" || ch === ".") ? 1 : ch === " " ? 1 : 3; }
  function textW(s) { var w = 0; for (var i = 0; i < s.length; i++) w += glyphW(s[i]) + (i ? 1 : 0); return w; }

  // ---------- a mask: one byte per cell, drawn with small primitives ----------
  function Mask(W, H) { this.W = W; this.H = H; this.a = new Uint8Array(W * H); }
  Mask.prototype.set = function (x, y, v) {
    if (x >= 0 && y >= 0 && x < this.W && y < this.H) this.a[y * this.W + x] = v === undefined ? 1 : v;
  };
  Mask.prototype.get = function (x, y) { return x >= 0 && y >= 0 && x < this.W && y < this.H ? this.a[y * this.W + x] : 0; };
  Mask.prototype.fill = function (x, y, w, h, v) { for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) this.set(x + i, y + j, v); return this; };
  Mask.prototype.stroke = function (x, y, w, h) {
    this.fill(x, y, w, 1); this.fill(x, y + h - 1, w, 1); this.fill(x, y, 1, h); this.fill(x + w - 1, y, 1, h); return this;
  };
  Mask.prototype.stip = function (x, y, w, h, d) {
    for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) if (bayer(x + i, y + j) < d) this.set(x + i, y + j);
    return this;
  };
  Mask.prototype.dots = function (x, y, w, h) {
    for (var i = 0; i < w; i++) { if (!((x + i) & 1)) { this.set(x + i, y); this.set(x + i, y + h - 1); } }
    for (var j = 0; j < h; j++) { if (!((y + j) & 1)) { this.set(x, y + j); this.set(x + w - 1, y + j); } }
    return this;
  };
  Mask.prototype.line = function (x0, y0, x1, y1, every) {
    var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx + dy, k = 0;
    for (;;) {
      if (!every || k % every === 0) this.set(x0, y0);
      k++;
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
    return this;
  };
  Mask.prototype.text = function (s, x, y, v) {
    for (var i = 0; i < s.length; i++) {
      var g = F[s[i]] || F[" "], w = glyphW(s[i]);
      for (var r = 0; r < 5; r++) for (var c = 0; c < w; c++) if (g[r * w + c] === "1") this.set(x + c, y + r, v);
      x += w + 1;
    }
    return this;
  };
  // an inverted label: ink block, text cut out in paper
  Mask.prototype.tag = function (s, x, y) {
    this.fill(x - 1, y - 1, textW(s) + 2, 7);
    return this.text(s, x, y, 0);
  };
  Mask.prototype.sprite = function (rows, x, y, v) {
    for (var j = 0; j < rows.length; j++) for (var i = 0; i < rows[j].length; i++) if (rows[j][i] === "1") this.set(x + i, y + j, v);
    return this;
  };

  // ---------- groups: the ink cells of one element, with an erosion field ----------
  // fieldFn(x, y, u, v) -> 0..1 (u, v local to the element's bounding box). Low erodes first.
  function group(m, fieldFn, seed) {
    var xs = [], ys = [], x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, i, x, y;
    for (y = 0; y < m.H; y++) for (x = 0; x < m.W; x++) if (m.a[y * m.W + x]) {
      xs.push(x); ys.push(y);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    var n = xs.length, G = { n: n, x: new Int16Array(xs), y: new Int16Array(ys), f: new Float32Array(n), r: new Float32Array(n), r3: new Float32Array(n) };
    seed = seed || SEED;
    for (i = 0; i < n; i++) {
      var u = (xs[i] - x0 + 0.5) / (x1 - x0 + 1), v = (ys[i] - y0 + 0.5) / (y1 - y0 + 1);
      var nz = fbm(xs[i] * 0.21 + 3, ys[i] * 0.21 + 7, seed);
      G.f[i] = clamp(fieldFn ? fieldFn(xs[i], ys[i], u, v, nz) : 0.55 * u + 0.45 * nz, 0, 0.999);
      G.r[i] = hash(xs[i], ys[i], seed + 9);
      G.r3[i] = hash(xs[i], ys[i], seed + 23);
    }
    return G;
  }
  function solid(g, G) { for (var i = 0; i < G.n; i++) g.set(G.x[i], G.y[i]); }
  // w = 0: whole. w = 1: gone, grain cleared. Dissolved cells rise as loose grain
  // (the same rule as the archive pictogram); going back down re-forms the shape.
  function erode(g, G, w, t, rise, keep) {
    if (w <= 0) { solid(g, G); return; }
    var band = 0.16, p = -band + w * (1 + 4 * band), step = Math.floor(t * 12);
    for (var i = 0; i < G.n; i++) {
      var x = G.x[i], y = G.y[i], r = G.r[i], rel = (G.f[i] - p) / band, h = hash(x, y, step + 77), on;
      if (keep && keep(x, y)) { g.set(x, y); continue; }
      if (rel >= 1) on = 1;
      else if (rel > 0) on = smooth(rel) * 1.1 > r * 0.8 + h * 0.25;
      else on = h < 0.06 * Math.exp(rel * 2);
      if (on) g.set(x, y);
      if (rel < 0.5 && r < 0.6 && h > 0.15 && -rel < 1 + 2 * G.r3[i]) {
        var k = smooth(clamp(-rel / 1.6 + 0.15, 0, 1)), r2 = r * 2;
        g.set(x + Math.round(Math.sin(t * 0.9 + r2 * 40) * 1.6 * k),
              y - Math.round(k * (1.5 + (rise || 9) * r2) + Math.sin(t * 0.7 + r2 * 23) * 0.8 * k));
      }
    }
  }
  function dotKeep(x, y) { return ((x + y) & 1) === 0; }

  // ---------- 1. archive: shelves of boxes and a server rack ----------
  var archive = {
    W: 96, H: 52, loop: 9, still: 0,
    build: function () {
      var W = this.W, H = this.H, n = W * H, x, y, i;
      var dens = new Float32Array(n), fld = new Float32Array(n), rnd = new Float32Array(n), rnd2 = new Float32Array(n);
      // shelves: the company pictogram, sampled on a 50 x 50 block
      for (y = 1; y < 51; y++) for (x = 2; x < 52; x++) dens[y * W + x] = P.companyDensity((x - 2 + 0.5) / 50, (y - 1 + 0.5) / 50);
      // rack
      function d(x0, y0, w, h, v) { for (var j = 0; j < h; j++) for (var k = 0; k < w; k++) dens[(y0 + j) * W + x0 + k] = v; }
      d(59, 3, 35, 45, 0.34);                  // cabinet body, stippled
      d(59, 3, 35, 2, 0.62); d(59, 5, 35, 1, 1); // top, like the box lids
      var LED = [];
      for (i = 0; i < 5; i++) {
        var top = 8 + i * 7;
        d(61, top, 31, 5, 1);                  // unit frame
        d(62, top + 1, 29, 3, 0);              // unit face, paper
        for (x = 63; x < 74; x++) if ((x & 1) === 0) d(x, top + 1, 1, 3, 0.5); // vents
        for (x = 77; x < 85; x += 2) d(x, top + 1, 1, 3, 1);                   // drive bays
        LED.push([88, top + 2, i]); LED.push([89, top + 2, i]);
      }
      d(59, 43, 35, 1, 1); d(60, 44, 33, 3, 0.62);        // plinth
      d(61, 48, 3, 2, 1); d(89, 48, 3, 2, 1);             // feet
      var lastY = 1 + (P.LASTSHELF - 0.2) / 35 * 50;
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        i = y * W + x;
        var rack = x >= 56, lu = rack ? (x - 59 + 0.5) / 35 : (x - 2 + 0.5) / 50, lv = rack ? (y - 3 + 0.5) / 47 : (y - 1 + 0.5) / 50;
        var f = fbm(lu * 3.2 + 5 + (rack ? 9 : 0), lv * 3.2 + 2, SEED + 31);
        fld[i] = 0.62 * lv + 0.2 * (1 - lu) + (f - 0.5) * 0.5 - 0.1 + (rack ? 0.06 : 0) +
          ((!rack && y >= lastY) || (rack && y >= 43) ? 0.8 : 0);
        rnd[i] = 0.82 * bayer(x, y) + 0.18 * hash(x, y, SEED);
        rnd2[i] = hash(x, y, SEED + 9);
      }
      // outlines are solid ink (as in the pictogram)
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        i = y * W + x;
        if (dens[i] > 0 && (x === 0 || y === 0 || x === W - 1 || y === H - 1 ||
            dens[i - 1] === 0 || dens[i + 1] === 0 || dens[i - W] === 0 || dens[i + W] === 0)) dens[i] = 1;
      }
      this.dens = dens; this.fld = fld; this.rnd = rnd; this.rnd2 = rnd2; this.led = LED;
    },
    frame: function (g, t) {
      var W = this.W, H = this.H, dens = this.dens, rnd = this.rnd, rnd2 = this.rnd2, fld = this.fld;
      var w = 0.5 - 0.5 * Math.cos(2 * Math.PI * t / this.loop);
      w = smooth(clamp((w - 0.12) / 0.76, 0, 1));
      var p = -0.25 + 0.95 * w, band = 0.16, step = Math.floor(t * 12), x, y, i, h, on;
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        i = y * W + x;
        if (dens[i] <= 0) continue;
        h = hash(x, y, step + 77);
        var rel = (fld[i] - p) / band;
        if (dens[i] > rnd[i] * 0.999) {
          if (rel >= 1) on = 1;
          else if (rel > 0) on = smooth(rel) * 1.1 > rnd2[i] * 0.8 + h * 0.25;
          else on = h < 0.06 * Math.exp(rel * 2);
          if (on) g.set(x, y);
        }
        if (rel < 0.5 && rnd2[i] < 0.5 && h > 0.2) {
          var gone = clamp(-rel / 1.6 + 0.15, 0, 1);
          if (gone > 0) {
            var k = smooth(gone), r2 = rnd2[i] * 2;
            g.set(x + Math.round(Math.sin(t * 0.9 + r2 * 40) * 1.6 * k),
                  y - Math.round(k * (1.5 + 9 * r2) + Math.sin(t * 0.7 + r2 * 23) * 0.8 * k));
          }
        }
      }
      // status lights on the rack, blinking while the unit is whole
      for (var l = 0; l < this.led.length; l++) {
        var L = this.led[l], li = L[1] * W + L[0];
        if ((fld[li] - p) / band >= 1 && hash(L[2], Math.floor(t * 2.5 + L[2] * 0.7), SEED + 3) > 0.3) g.set(L[0], L[1]);
      }
    }
  };

  // ---------- 2. anonymisation: names dissolve, neutral labels form ----------
  var anon = {
    W: 96, H: 60, loop: 11, still: 7,
    build: function () {
      var W = this.W, H = this.H, m;
      // the page, labels, divider, body text and the drawing never change
      m = new Mask(W, H);
      m.fill(2, 1, 86, 1); m.fill(2, 1, 1, 58); m.fill(2, 58, 91, 1); m.fill(92, 6, 1, 53); // page
      m.line(87, 1, 92, 6); m.fill(87, 1, 1, 6); m.fill(87, 6, 6, 1);                      // folded corner
      for (var x = 6; x < 89; x += 2) m.set(x, 14);                                         // divider
      m.text("FROM", 6, 18); m.text("TO", 6, 26); m.text("RE:", 6, 34);
      var words = [[6, 5], [13, 8], [23, 4], [29, 9], [40, 6], [48, 9], [6, 9], [17, 4], [23, 7], [32, 11], [45, 5], [52, 6]];
      for (var k = 0; k < words.length; k++) m.fill(words[k][0], k < 6 ? 43 : 46, words[k][1], 1);
      // the drawing: an L-bracket with a gusset, holes and a dimension
      var b = new Mask(W, H);
      b.fill(68, 20, 5, 27); b.fill(68, 42, 21, 5);
      for (var j = 0; j < 9; j++) b.fill(73, 33 + j, j + 1, 1);
      for (var yy = 20; yy < 47; yy++) for (var xx = 68; xx < 89; xx++) if (b.get(xx, yy)) {
        var edge = !b.get(xx - 1, yy) || !b.get(xx + 1, yy) || !b.get(xx, yy - 1) || !b.get(xx, yy + 1);
        if (edge || bayer(xx, yy) < 0.28) m.set(xx, yy);
      }
      m.line(73, 33, 81, 41);
      [[70, 25], [70, 34], [78, 44], [85, 44]].forEach(function (h) { m.fill(h[0] - 1, h[1] - 1, 3, 3).set(h[0], h[1], 0); });
      m.fill(68, 51, 21, 1); m.fill(68, 49, 1, 5); m.fill(88, 49, 1, 5); m.set(69, 50); m.set(69, 52); m.set(87, 50); m.set(87, 52);
      m.text("120", 73, 53);
      this.base = m;

      var lr = function (x, y, u, v, nz) { return 0.5 * u + 0.5 * nz; };      // erodes left to right
      var rl = function (x, y, u, v, nz) { return 0.5 * (1 - u) + 0.5 * nz; }; // forms left to right
      function g(draw, fn, s) { var mm = new Mask(W, H); draw(mm); return group(mm, fn, s); }
      this.before = [
        g(function (q) { q.fill(6, 5, 7, 7).fill(8, 7, 3, 3, 0).set(9, 8); q.text("HARLOW FAB", 15, 6); }, lr, SEED + 1),
        g(function (q) { q.text("S.COLLINS", 27, 18); }, lr, SEED + 2),
        g(function (q) { q.text("M.ELLISON", 27, 26); }, lr, SEED + 3),
        g(function (q) { q.text("FENWICK", 27, 34); }, lr, SEED + 4),
        g(function (q) {                       // a signature scribble
          var pts = [[6, 54], [8, 50], [10, 55], [12, 51], [13, 53], [16, 50], [17, 55], [20, 52], [23, 53], [27, 51], [31, 52]];
          for (var i = 1; i < pts.length; i++) q.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
        }, lr, SEED + 5)
      ];
      this.after = [
        g(function (q) { q.dots(6, 5, 7, 7); q.tag("COMPANY 01", 16, 6); }, rl, SEED + 6),
        g(function (q) { q.tag("PERSON 07", 28, 18); }, rl, SEED + 7),
        g(function (q) { q.tag("PERSON 12", 28, 26); }, rl, SEED + 8),
        g(function (q) { q.tag("CLIENT 03", 28, 34); }, rl, SEED + 9),
        g(function (q) { q.tag("PERSON 07", 7, 51); }, rl, SEED + 10)
      ];
    },
    frame: function (g, t) {
      g.a.set(this.base.a);
      for (var i = 0; i < this.before.length; i++) {
        var d = i * 0.15;                       // one line after another
        erode(g, this.before[i], ramp(t, 2.2 + d, 3.6 + d) * (1 - ramp(t, 9.7, 10.9)), t, 7);
        erode(g, this.after[i], 1 - ramp(t, 2.9 + d, 4.5 + d) + ramp(t, 8.6, 9.7), t, 7);
      }
    }
  };

  // ---------- 3. pipeline: nothing moves before signature ----------
  var pipeline = {
    W: 96, H: 38, loop: 12, still: 7.7,
    build: function () {
      var W = this.W, H = this.H, m = new Mask(W, H), x;
      // your company: a dotted boundary around the archive and the scope, open where the gate is
      m.dots(1, 1, 43, 35);
      m.fill(43, 2, 1, 33, 0);
      for (var y = 22; y < 35; y++) if (!(y & 1)) m.set(43, y);
      m.fill(38, 0, 10, 12, 0);                // room for the padlock
      // 1 archive: two shelves of boxes
      [[5, 9, 6], [12, 9, 6], [5, 17, 5], [11, 17, 6]].forEach(function (b) {
        m.stroke(b[0], b[1], b[2], 6).fill(b[0], b[1], b[2], 1).stip(b[0] + 1, b[1] + 2, b[2] - 2, 3, 0.4);
        m.fill(b[0] + 2, b[1] + 3, Math.max(1, b[2] - 4), 1, 0);
      });
      m.fill(4, 15, 14, 1); m.fill(4, 23, 14, 1);
      // 2 scope: four kinds of file, two kept in (solid), two left out (hollow)
      m.stroke(23, 9, 14, 15);
      m.fill(25, 11, 4, 4); m.stroke(31, 11, 4, 4); m.stroke(25, 18, 4, 4); m.fill(31, 18, 4, 4);
      // 3 contract
      m.stroke(51, 9, 11, 15); m.fill(53, 11, 6, 1); m.fill(53, 13, 7, 1); m.fill(53, 15, 5, 1);
      for (x = 53; x < 60; x++) if (x & 1) m.set(x, 21);
      // 4 anonymised copy: text with neutral labels
      m.stroke(67, 9, 12, 15); m.fill(69, 11, 4, 2); m.fill(74, 12, 3, 1); m.fill(69, 15, 3, 1); m.fill(73, 14, 4, 2);
      m.fill(69, 18, 3, 2); m.fill(73, 19, 4, 1);
      // tracks
      [[18, 23], [37, 51], [62, 67], [79, 83]].forEach(function (s) { for (var k = s[0]; k < s[1]; k++) if (!(k & 1)) m.set(k, 16); });
      // step numbers
      m.text("1", 10, 28); m.text("2", 29, 28); m.text("3", 55, 28); m.text("4", 72, 28); m.text("5", 89, 28);
      this.base = m;
      // 5 the model: nodes and links, lit one layer after another
      var cols = [[84, [9, 14, 19]], [89, [11, 17]], [93, [14]]], nodes = [], links = new Mask(W, H);
      cols.forEach(function (c, ci) { c[1].forEach(function (ny) { nodes.push([c[0], ny, ci]); }); });
      nodes.forEach(function (a) { nodes.forEach(function (b) { if (b[2] === a[2] + 1) links.line(a[0] + 1, a[1] + 1, b[0] + 1, b[1] + 1, 2); }); });
      nodes.forEach(function (a) { links.fill(a[0], a[1], 3, 3, 0); });
      this.links = links; this.nodes = nodes;
      // the gate and the signature erode and re-form with each loop
      var gm = new Mask(W, H); gm.fill(42, 12, 3, 9); this.gate = group(gm, function (x, y, u, v, nz) { return 0.6 * (1 - v) + 0.4 * nz; }, SEED + 40);
      var sm = new Mask(W, H), pts = [[53, 20], [54, 17], [55, 20], [56, 18], [57, 19], [58, 17], [59, 19]];
      for (var i = 1; i < pts.length; i++) sm.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
      this.sig = group(sm, function (x, y, u) { return u; }, SEED + 41);
    },
    lock: function (g, open) {                 // a padlock above the gate; the shackle lifts when open
      var lift = Math.round(open * 2);
      g.fill(40, 6, 7, 5); g.set(43, 7, 0); g.set(43, 8, 0);   // body and keyhole
      g.fill(41, 2 - lift, 5, 1);                              // shackle top
      g.fill(41, 3 - lift, 1, 3 + lift);                       // left leg stays in the body
      g.fill(45, 3 - lift, 1, 3 - lift);                       // right leg comes out
    },
    px: function (t) {                         // packet position along the track
      if (t < 2.0) return 11 + 29 * (t / 2.0);
      if (t < 5.9) return 40;
      if (t < 8.4) return 40 + 50 * ((t - 5.9) / 2.5);
      return -1;
    },
    frame: function (g, t) {
      g.a.set(this.base.a);
      var step = Math.floor(t * 12), i, k;
      // signature, gate, lock
      var sign = ramp(t, 3.0, 4.8) * (1 - ramp(t, 11.0, 11.9));
      var sigN = Math.round(this.sig.n * clamp((t - 3.0) / 1.6, 0, 1));
      if (t < 11.0) { for (i = 0; i < this.sig.n; i++) if (this.sig.f[i] * this.sig.n < sigN) g.set(this.sig.x[i], this.sig.y[i]); }
      else erode(g, this.sig, 1 - sign, t, 6);
      var open = ramp(t, 5.0, 5.6) * (1 - ramp(t, 11.0, 11.8));
      erode(g, this.gate, ramp(t, 5.0, 5.9) * (1 - ramp(t, 11.0, 11.9)), t, 5);
      this.lock(g, open);
      // the model lights up layer by layer once the copy arrives
      var lit = [ramp(t, 8.3, 8.8), ramp(t, 8.8, 9.3), ramp(t, 9.3, 9.8)], fade = 1 - ramp(t, 11.1, 11.9);
      for (k = 0; k < this.links.a.length; k++) if (this.links.a[k]) {
        var lx = k % this.W, on = lit[1] * fade > 0.5 || hash(lx, (k / this.W) | 0, 5) < 0.6;
        if (on) g.a[k] = 1;
      }
      for (i = 0; i < this.nodes.length; i++) {
        var nd = this.nodes[i], full = lit[nd[2]] * fade > 0.5;
        g.stroke(nd[0], nd[1], 3, 3);
        if (full) g.set(nd[0] + 1, nd[1] + 1);
      }
      // the anonymised copy flickers while the packet passes through it
      var x = this.px(t);
      if (x >= 66 && x <= 80 && (step & 1)) { g.fill(69, 11, 4, 2, 0); g.fill(73, 14, 4, 2, 0); }
      // the packet: a cluster of grain, nine cells, five once the scope is applied
      if (x >= 0) {
        var cx = Math.round(x), boxes = [[4, 17], [23, 36], [51, 61], [67, 78], [83, 95]], hidden = false;
        for (k = 0; k < boxes.length; k++) if (cx + 1 >= boxes[k][0] && cx - 1 <= boxes[k][1]) hidden = true;
        if (!hidden) {
          var cells = x < 30 ? [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] : [[0, -1], [-1, 0], [0, 0], [1, 0], [0, 1]];
          var wait = t > 2.0 && t < 5.9;
          for (k = 0; k < cells.length; k++) {
            var jx = 0, jy = 0, hh = hash(k, step, 61);
            if (hh < (wait ? 0.22 : 0.12)) jy = hh < 0.06 ? -1 : 1;
            g.set(cx + cells[k][0] + jx, 16 + cells[k][1] + jy);
          }
        }
      }
      // what the scope leaves out drops away under it
      if (t > 1.45 && t < 2.3) {
        var fall = (t - 1.45) / 0.85;
        [[26, 0], [30, 0.2], [33, 0.1], [28, 0.35]].forEach(function (d) {
          var yy = 25 + Math.round(fall * 8 + d[1] * 3);
          if (hash(d[0], step, 7) > fall * 0.8) g.set(d[0], yy);
        });
      }
    }
  };

  // ---------- 4. scope: tick what goes in, grey out what stays out ----------
  var SCOPE = [["DRAWINGS", 1], ["HR", 0], ["REPORTS", 1], ["PAYROLL", 0], ["CODE", 1], ["HEALTH", 0], ["TICKETS", 1], ["PASSWORDS", 0]];
  var CHECK = ["11111", "11101", "10101", "11011", "11111"];
  var ARROW = ["1000", "1100", "1110", "1111", "1100", "0010"];
  var scope = {
    W: 96, H: 49, loop: 10, still: 8,
    build: function () {
      var W = this.W, H = this.H;
      this.tiles = SCOPE.map(function (s, k) {
        var x0 = (k & 1) ? 49 : 0, y0 = 1 + (k >> 1) * 12, frame = new Mask(W, H), lab = new Mask(W, H), chk = new Mask(W, H), strike = new Mask(W, H);
        frame.stroke(x0, y0, 47, 11); frame.stroke(x0 + 2, y0 + 3, 5, 5);
        lab.text(s[0], x0 + 8, y0 + 3);
        chk.sprite(CHECK, x0 + 2, y0 + 3);
        strike.fill(x0 + 7, y0 + 5, textW(s[0]) + 2, 1);
        var lr = function (x, y, u, v, nz) { return 0.5 * u + 0.5 * nz; };
        return { inc: s[1], x0: x0, y0: y0, frame: group(frame, null, SEED + k), lab: group(lab, lr, SEED + 20 + k),
          chk: group(chk, function (x, y, u, v, nz) { return 0.5 * v + 0.5 * nz; }, SEED + 40 + k), strike: group(strike, function (x, y, u) { return 1 - u; }, SEED + 60 + k) };
      });
    },
    at: function (k) { return 0.9 + k * 0.8; },
    frame: function (g, t) {
      var reset = ramp(t, 8.8, 9.7), k;
      for (k = 0; k < this.tiles.length; k++) {
        var T = this.tiles[k], d = ramp(t, this.at(k), this.at(k) + 0.55) * (1 - reset);
        if (T.inc) {
          solid(g, T.frame); solid(g, T.lab);
          erode(g, T.chk, 1 - d, t, 5);
        } else {
          erode(g, T.frame, d, t, 6, dotKeep);   // the frame crumbles to a dotted line
          solid(g, T.lab);
          erode(g, T.strike, 1 - d, t, 4);        // and the label is struck through
        }
      }
      // a pointer moving from box to box
      var pos = -1;
      for (k = 0; k < this.tiles.length; k++) if (t >= this.at(k) - 0.45) pos = k;
      if (pos >= 0 && t < 8.6) {
        var A = this.tiles[pos], B = pos > 0 ? this.tiles[pos - 1] : { x0: 30, y0: 40 };
        var m = ramp(t, this.at(pos) - 0.45, this.at(pos) - 0.05);
        var ax = Math.round(B.x0 + 5 + (A.x0 - B.x0) * m), ay = Math.round(B.y0 + 6 + (A.y0 - B.y0) * m);
        for (var j = -1; j <= ARROW.length; j++) for (var i = -1; i <= 4; i++) {
          var r = ARROW[j] || "", s = (r[i] === "1");
          var nb = false;
          for (var dj = -1; dj <= 1 && !nb; dj++) for (var di = -1; di <= 1; di++) if ((ARROW[j + dj] || "")[i + di] === "1") { nb = true; break; }
          if (s) g.set(ax + i, ay + j); else if (nb) g.set(ax + i, ay + j, 0);
        }
      }
    }
  };

  // ---------- 5. value: stacks of files growing with the years covered ----------
  var value = {
    W: 96, H: 52, loop: 10, still: 7,
    build: function () {
      var W = this.W, H = this.H, m = new Mask(W, H);
      m.fill(5, 2, 1, 42); m.set(4, 3); m.set(6, 3); m.set(3, 4); m.set(7, 4);   // value axis
      m.fill(5, 43, 89, 1); m.set(92, 42); m.set(92, 44); m.set(91, 41); m.set(91, 45); // years axis
      var yrs = ["2", "5", "10", "15", "20", "30"], hh = [4, 7, 11, 17, 26, 37];
      this.bars = [];
      for (var i = 0; i < 6; i++) {
        var x0 = 10 + i * 14, b = new Mask(W, H), h = hh[i];
        m.text(yrs[i], x0 + 5 - (textW(yrs[i]) >> 1), 46);
        for (var j = 0; j < h; j++) {
          var y = 42 - j, top = j === h - 1, lid = j % 3 === 2;
          for (var x = x0; x < x0 + 10; x++) {
            var edge = x === x0 || x === x0 + 9;
            if (top || lid || edge || bayer(x, y) < 0.4) b.set(x, y);
          }
          if (j % 3 === 1) b.fill(x0 + 3, y, 4, 1, 0);           // a label slot on each file
        }
        this.bars.push({ x0: x0, h: h, m: b, G: group(b, function (x, y, u, v, nz) { return 0.6 * v + 0.4 * nz; }, SEED + 80 + i) });
      }
      this.base = m;
    },
    frame: function (g, t) {
      g.a.set(this.base.a);
      var w = ramp(t, 8.0, 9.6), step = Math.floor(t * 12);
      for (var i = 0; i < this.bars.length; i++) {
        var B = this.bars[i];
        if (w > 0) { erode(g, B.G, w, t, 9); continue; }
        var gr = ramp(t, 0.4 + i * 0.3, 2.2 + i * 0.6), shown = Math.floor(gr * B.h + 0.001), topY = 43 - shown;
        for (var y = topY; y < 43; y++) for (var x = B.x0; x < B.x0 + 10; x++) if (B.m.get(x, y)) g.set(x, y);
        if (gr > 0 && gr < 1) {                  // grain falling onto the growing stack
          for (var q = 0; q < 4; q++) {
            var ph = frac(t * 1.7 + q / 4 + i * 0.17), gx = B.x0 + 1 + Math.floor(hash(q, i, Math.floor(t * 1.7 + q / 4 + i * 0.17)) * 8);
            var gy = topY - 1 - Math.floor((1 - ph) * 9);
            if (gy > 1 && hash(gx, gy, step) > 0.15) g.set(gx, gy);
          }
        }
      }
    }
  };

  var KINDS = { archive: archive, anon: anon, pipeline: pipeline, scope: scope, value: value };

  // ---------- running them ----------
  var states = [], visible = [], i;
  for (i = 0; i < nodes.length; i++) {
    var def = KINDS[nodes[i].getAttribute("data-diagram")];
    if (!def) continue;
    var c = nodes[i];
    c.width = def.W; c.height = def.H;
    def.build();
    var ctx = c.getContext("2d"), img = ctx.createImageData(def.W, def.H);
    states.push({ c: c, ctx: ctx, d: def, img: img, px: new Uint32Array(img.data.buffer), g: new Mask(def.W, def.H), key: "", t: 0 });
    visible.push(true);
  }

  var q = /[?&]t=([\d.]+)/.exec(location.search);
  var frozen = q ? parseFloat(q[1]) : null;
  var mq = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  var running = false, last = 0;
  function still() { return frozen !== null || !!(mq && mq.matches); }

  function draw(st, t) {
    var g = st.g, px = st.px, a = g.a;
    a.fill(0);
    var tt = frozen !== null ? frozen : (still() ? st.d.still : t);
    st.d.frame(g, tt % st.d.loop);
    for (var k = 0; k < a.length; k++) px[k] = a[k] ? INK : 0;
    st.ctx.putImageData(st.img, 0, 0);
  }
  // whole device pixels per cell, at most MAXCSS CSS pixels per cell
  function layout(st) {
    var dpr = window.devicePixelRatio || 1, box = st.c.parentNode, avail = box.clientWidth;
    if (!avail) return;
    var k = Math.max(1, Math.min(Math.floor(avail * dpr / st.d.W), Math.round(MAXCSS * dpr)));
    var key = k + ":" + dpr;
    if (key === st.key) return;
    st.key = key;
    st.c.style.width = (st.d.W * k / dpr) + "px";
    st.c.style.height = (st.d.H * k / dpr) + "px";
  }
  function drawAll(t) { for (var k = 0; k < states.length; k++) draw(states[k], frozen !== null ? frozen : t); }
  function relayout() { for (var k = 0; k < states.length; k++) layout(states[k]); }
  function tick(now) {
    if (!running) return;
    requestAnimationFrame(tick);
    if (last && now - last < 1000 / FPS) return;
    var dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
    last = now;
    // each diagram keeps its own clock, so it starts from its first frame when it comes into view
    for (var k = 0; k < states.length; k++) if (visible[k]) { states[k].t += dt; draw(states[k], states[k].t); }
  }
  function update() {
    var any = false;
    for (var k = 0; k < visible.length; k++) if (visible[k]) any = true;
    var want = any && !document.hidden && !still();
    if (want && !running) { running = true; last = 0; requestAnimationFrame(tick); }
    else if (!want) running = false;
  }

  relayout();
  drawAll(0);
  window.__diagSet = function (t) { frozen = t; update(); drawAll(t); };

  if (window.ResizeObserver) {
    var ro = new ResizeObserver(relayout);
    for (i = 0; i < states.length; i++) ro.observe(states[i].c.parentNode);
  } else window.addEventListener("resize", relayout);
  if (window.IntersectionObserver) {
    var io = new IntersectionObserver(function (es) {
      for (var e = 0; e < es.length; e++)
        for (var k = 0; k < states.length; k++) if (states[k].c === es[e].target) visible[k] = es[e].isIntersecting;
      update();
    });
    for (i = 0; i < states.length; i++) io.observe(states[i].c);
  }
  document.addEventListener("visibilitychange", update);
  if (mq) {
    var onmq = function () { for (var k = 0; k < states.length; k++) draw(states[k], states[k].t); update(); };
    if (mq.addEventListener) mq.addEventListener("change", onmq); else if (mq.addListener) mq.addListener(onmq);
  }
  update();
})();
