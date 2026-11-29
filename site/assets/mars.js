/* MARS round 3: one effect (the dot planet), one moment (the cursor walkthrough), the hover layer.
   Motion comes from Feel bodies (mass, stiffness, damping), not durations. */
(function () {
  "use strict";
  var RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var EN = document.documentElement.lang === "en";
  var S = { paused: false, off: false, waiters: [] };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var frame = function () { return new Promise(function (r) { requestAnimationFrame(r); }); };
  function gate() { return (S.paused || S.off) ? new Promise(function (r) { S.waiters.push(r); }) : null; }
  async function wait(ms) {
    var left = ms, t = performance.now();
    while (left > 0) {
      var g = gate(); if (g) { await g; t = performance.now(); continue; }
      await frame(); var n = performance.now(); left -= n - t; t = n;
    }
  }
  function settle(b) { return b.settled() ? Promise.resolve() : new Promise(function (r) { b.onSettle = r; }); }

  /* ---------------- DotTrack: dots as many as fit the row, filled left to right ---------------- */
  function dotTrack(el, pct) {
    var n = Math.max(1, Math.floor((el.clientWidth - 4 + 6) / 14));
    if (el._n !== n) { el.textContent = ""; for (var i = 0; i < n; i++) el.appendChild(document.createElement("i")); el._n = n; el._done = -1; }
    var dots = el.children, done = Math.round(pct / 100 * n), here = done < n ? done : -1, prev = el._done;
    for (var j = 0; j < n; j++) {
      var d = dots[j]; d.className = j < done ? "on" : j === here ? "here" : "";
      if (prev >= 0 && j >= prev && j < done) { d.classList.add("pre"); (function (x) { requestAnimationFrame(function () { requestAnimationFrame(function () { x.classList.remove("pre"); }); }); })(d); }
    }
    el._done = done; el.setAttribute("role", "progressbar"); el.setAttribute("aria-valuenow", Math.round(pct)); el.setAttribute("aria-valuemin", 0); el.setAttribute("aria-valuemax", 100); el.setAttribute("aria-label", EN ? "Share read" : "読んだ割合");
    return el;
  }
  function fillIn(el, pct) { // the dots arrive in a short stagger, once
    dotTrack(el, pct);
    if (RM) return;
    var dots = $$("i", el); dots.forEach(function (d, i) { d.classList.add("pre"); setTimeout(function () { d.classList.remove("pre"); }, Math.min(i, 40) * 14 + 40); });
  }
  $$("[data-dt]").forEach(function (el) { if (!el.closest("#demo")) { var io = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { fillIn(el, +el.dataset.dt); io.disconnect(); } }); io.observe(el); dotTrack(el, +el.dataset.dt); } });

  /* ---------------- hover layer: the red dot spotlight follows the pointer ---------------- */
  $$(".wall .cv, .mx--lib .series .cv").forEach(function (c) {
    c.addEventListener("pointermove", function (e) { var r = c.getBoundingClientRect(); c.style.setProperty("--mx", (e.clientX - r.left) + "px"); c.style.setProperty("--my", (e.clientY - r.top) + "px"); });
  });

  /* ---------------- the pause control ---------------- */
  var pb = $(".pausebtn");
  if (pb) pb.addEventListener("click", function () {
    S.paused = !S.paused; pb.setAttribute("aria-pressed", String(S.paused)); pb.textContent = EN ? (S.paused ? "Resume motion" : "Pause motion") : (S.paused ? "動きを再開する" : "動きを止める");
    document.documentElement.classList.toggle("paused", S.paused);
    if (!S.paused) { var w = S.waiters; S.waiters = []; w.forEach(function (r) { r(); }); }
  });

  /* ---------------- the dot planet ---------------- */
  function hash(x, y, z) { var h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
  function vnoise(x, y, z) {
    var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    function l(a, b, t) { return a + (b - a) * t; }
    return l(l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
             l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), w);
  }
  function fbm(x, y, z) { return vnoise(x, y, z) * .5 + vnoise(x * 2.1, y * 2.1, z * 2.1) * .27 + vnoise(x * 4.3, y * 4.3, z * 4.3) * .15 + vnoise(x * 8.7, y * 8.7, z * 8.7) * .08; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  var C_DARK = [74, 28, 18], C_MID = [176, 66, 40], C_LIGHT = [226, 120, 74], C_DUST = [236, 164, 118], C_CAP = [243, 214, 202];

  function planet() {
    var box = $(".planet"); if (!box) return;
    var cv = $("canvas", box), ctx = cv.getContext("2d"), W, H, R, cx, cy, dpr;
    var N = 4200, X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), col = new Array(N), DL = new Float32Array(N), SX = new Float32Array(N), SY = new Float32Array(N), BR = new Float32Array(N);
    var g = Math.PI * (3 - Math.sqrt(5)), craters = [], i, k;
    function rnd(s) { return (Math.sin(s * 127.1) * 43758.5453) % 1; }
    for (k = 0; k < 16; k++) { var th = Math.acos(1 - 2 * Math.abs(rnd(k + 1))), ph = Math.abs(rnd(k + 40)) * 6.283; craters.push([Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph), .06 + Math.abs(rnd(k + 90)) * .1]); }
    for (i = 0; i < N; i++) {
      var y = 1 - 2 * (i + .5) / N, r = Math.sqrt(1 - y * y), p = i * g, x = Math.cos(p) * r, z = Math.sin(p) * r;
      X[i] = x; Y[i] = y; Z[i] = z;
      var a = fbm(x * 2.2 + 3, y * 2.2 + 7, z * 2.2 + 1), big = fbm(x * 1.1 + 9, y * 1.1, z * 1.1 + 4);
      var t = Math.min(1, Math.max(0, (a - .3) * 2.2)), c = t < .5 ? mix(C_DARK, C_MID, t * 2) : mix(C_MID, C_LIGHT, (t - .5) * 2);
      if (big > .56) c = mix(c, C_DARK, Math.min(.7, (big - .56) * 4));
      if (big < .38) c = mix(c, C_DUST, Math.min(.5, (.38 - big) * 3));
      for (k = 0; k < craters.length; k++) { var cr = craters[k], d = Math.acos(Math.min(1, Math.max(-1, x * cr[0] + y * cr[1] + z * cr[2]))); if (Math.abs(d - cr[3]) < .018) c = mix(c, C_DUST, .55); else if (d < cr[3] - .018) c = mix(c, C_DARK, .3); }
      if (Math.abs(y) > .93) c = mix(c, C_CAP, Math.min(1, (Math.abs(y) - .93) * 18));
      col[i] = "rgb(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + ")";
      DL[i] = Math.abs(rnd(i + 5)); var ang = Math.abs(rnd(i + 11)) * 6.283, dist = .5 + Math.abs(rnd(i + 17)) * 1.4; SX[i] = Math.cos(ang) * dist; SY[i] = Math.sin(ang) * dist; BR[i] = .8 + Math.abs(rnd(i + 23)) * .2;
    }
    var Lx = -.55, Ly = .45, Lz = .70, tilt = .42, ct = Math.cos(tilt), st = Math.sin(tilt);
    var P = RM ? 1 : 0, spin = 1.1, moon = 2.4, vis = true, last = 0;
    function size() { dpr = Math.min(window.devicePixelRatio || 1, 1.5); W = box.clientWidth; H = box.clientHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); R = Math.min(W * .34, H * .42); cx = W / 2; cy = H / 2; }
    function ringPt(u) { var a = R * 1.34, b = R * .3, rot = -.3, x = a * Math.cos(u), y = b * Math.sin(u); return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot), Math.sin(u)]; }
    function dot(x, y, r, fill, al) { ctx.globalAlpha = al; ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); }
    function ring(front) {
      var M = 120;
      for (var m = 0; m < M; m++) { var q = ringPt(m / M * 6.2832), isFront = q[2] > 0; if (isFront !== front) continue;
        if (!front) { var dx = q[0] - cx, dy = q[1] - cy; if (dx * dx + dy * dy < R * R * 1.02) continue; }
        dot(q[0], q[1], Math.max(1.1, R * .0085), "#f3c9bd", (front ? .85 : .5) * Math.min(1, P * 1.4)); }
    }
    function moonAt(front) {
      var q = ringPt(moon), isFront = q[2] > 0; if (isFront !== front) return;
      if (!front) { var dx = q[0] - cx, dy = q[1] - cy; if (dx * dx + dy * dy < R * R) return; }
      var s = Math.min(1, P * 1.4); dot(q[0], q[1], R * .05 + 3, "#4da3ff", .25 * s); dot(q[0], q[1], R * .026 + 1.6, "#4da3ff", s);
    }
    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      ring(false); moonAt(false);
      var ca = Math.cos(spin), sa = Math.sin(spin), base = R * .0245, e = Math.min(1, P * 1.0);
      for (var i = 0; i < N; i++) {
        var x1 = X[i] * ca + Z[i] * sa, z1 = -X[i] * sa + Z[i] * ca, y2 = Y[i] * ct - z1 * st, z2 = Y[i] * st + z1 * ct;
        if (z2 < .03) continue;
        var p = Math.min(1, Math.max(0, (P - DL[i] * .5) / .5)); if (p <= 0) continue; p = p * p * (3 - 2 * p);
        var lit = x1 * Lx + y2 * Ly + z2 * Lz, lv = lit > 0 ? lit : 0, rr, al;
        if (lv < .03) { rr = base * .3; al = .32; } else { rr = base * (.34 + .78 * Math.pow(lv, .62)) * (.7 + .3 * z2); al = 1; }
        dot(cx + x1 * R + (1 - p) * SX[i] * R, cy - y2 * R + (1 - p) * SY[i] * R, rr * p * BR[i], col[i], al * p);
      }
      ring(true); moonAt(true); ctx.globalAlpha = 1;
    }
    size(); draw();
    new ResizeObserver(function () { size(); draw(); }).observe(box);
    if (RM) return;
    var body = new Feel.Body({ feel: "calm", x: 0, target: 1, onFrame: function (b) { P = Math.max(0, Math.min(1, b.x)); } });
    new IntersectionObserver(function (e) { vis = e[0].isIntersecting; }).observe(box);
    var t0 = performance.now(), prev = t0;
    (function loop(now) {
      requestAnimationFrame(loop);
      if (!vis || S.paused || document.hidden) { prev = now; return; }
      if (now - last < 33) return; last = now; var dt = Math.min(.1, (now - prev) / 1000); prev = now;
      spin += dt * .05; moon += dt * .16; draw();
    })(t0);
    // let the dots arrive once the page is up
    setTimeout(function () { body.to(1); }, 250);
  }

  /* ---------------- the cursor walkthrough: open a book, turn two spreads, come back ---------------- */
  var PAGES = [
    '<b class="w3 s" style="--x:18%;--y:36%"></b><b class="h s" style="--x:30%;--y:24%"></b><b class="h w2 s" style="--x:62%;--y:44%"></b><b style="--x:30%;--y:30%"></b><b class="s" style="--x:36%;--y:46%"></b><b style="--x:40%;--y:40%"></b><b class="w2" style="--x:52%;--y:34%"></b><b class="s" style="--x:28%;--y:48%"></b>',
    '<b class="w2" style="--x:40%;--y:30%"></b><b class="s" style="--x:26%;--y:44%"></b><b class="h" style="--x:50%;--y:36%"></b><b class="w3 s" style="--x:60%;--y:28%"></b><b style="--x:34%;--y:42%"></b><b class="h s" style="--x:44%;--y:30%"></b><b class="w2 s" style="--x:20%;--y:38%"></b><b style="--x:58%;--y:46%"></b>',
    '<b class="w3" style="--x:50%;--y:40%"></b><b class="h w2 s" style="--x:32%;--y:36%"></b><b style="--x:48%;--y:26%"></b><b class="s" style="--x:62%;--y:40%"></b><b class="w2" style="--x:30%;--y:30%"></b><b class="h s" style="--x:44%;--y:46%"></b><b style="--x:56%;--y:34%"></b><b class="s" style="--x:24%;--y:42%"></b>'
  ];
  function spreadHTML(n) { return '<div class="pg">' + PAGES[n % 3] + '</div><div class="pg">' + PAGES[(n + 1) % 3] + '</div>'; }

  function demo() {
    var root = $("#demo"), win = $("#mx"); if (!root || !win) return;
    var home = $(".view--home", win), read = $(".view--read", win), spread = $(".spread", win), pTxt = $(".js-p", win), pHome = $(".js-ph", win);
    var dtHome = $("#dt-home"), dtRead = $("#dt-read"), cur = $("#cur");
    var page = 56, TOTAL = 193;
    function set(el, pct) { dotTrack(el, pct); }
    function render() { var pct = page / TOTAL * 100; set(dtHome, pct); set(dtRead, pct); pTxt.textContent = "P." + page + " / " + TOTAL; pHome.textContent = "P." + page + " / " + TOTAL; }
    spread.innerHTML = spreadHTML(0);
    // poster state (also the reduced-motion state): home, 29%
    render(); if (RM) { $(".cur", root).style.display = "none"; return; }

    // the dots build the window once: a screentone mask whose dots grow
    win.classList.add("is-assembling");
    var asm = new Feel.Body({ feel: "calm", x: 0, target: 7.4, onFrame: function (b) { win.style.setProperty("--dd", Math.max(0, b.x).toFixed(2) + "px"); }, onSettle: function () { win.classList.remove("is-assembling"); win.style.removeProperty("--dd"); } });
    setTimeout(function () { asm.to(7.4); }, 150);

    var c = new Feel.Body2D({ feel: "calm, snappy", x: 0, y: 0, target: { x: 0, y: 0 }, onFrame: function (b) { cur.style.transform = "translate(" + b.x.toFixed(1) + "px," + b.y.toFixed(1) + "px)"; } });
    function pos(el, ox, oy) { var a = el.getBoundingClientRect(), r = root.getBoundingClientRect(); return { x: a.left - r.left + a.width / 2 + (ox || 0), y: a.top - r.top + a.height / 2 + (oy || 0) }; }
    async function go(el, ox, oy) { var p = pos(el, ox, oy); c.to(p); await settle(c); }
    async function press() {
      cur.classList.add("is-down"); var pr = root.getBoundingClientRect(), x = c.x, y = c.y, ping = document.createElement("span"); ping.className = "ping"; ping.style.left = x + "px"; ping.style.top = y + "px"; root.appendChild(ping);
      requestAnimationFrame(function () { ping.classList.add("go"); setTimeout(function () { ping.style.opacity = 0; setTimeout(function () { ping.remove(); }, 400); }, 220); });
      await wait(130); cur.classList.remove("is-down"); await wait(120);
    }
    async function turn() {
      spread.classList.add("leave"); await wait(260);
      page += 2; spread.innerHTML = spreadHTML(((page - 56) / 2) | 0); spread.classList.remove("leave"); spread.classList.add("enter");
      void spread.offsetWidth; spread.classList.remove("enter"); render();
    }
    var vis = true; new IntersectionObserver(function (e) { vis = e[0].isIntersecting; S.off = !vis; if (vis && !S.paused) { var w = S.waiters; S.waiters = []; w.forEach(function (r) { r(); }); } }).observe(root);
    async function loop() {
      for (;;) {
        while (!vis) { await wait(300); }
        // rest
        page = 56; render(); read.classList.remove("is-on"); home.classList.remove("is-off");
        var start = { x: root.clientWidth * .84, y: root.clientHeight * 1.02 }; c.jump(start);
        await wait(1800);
        await go($(".js-open", win), -6, 2); $(".js-open", win).classList.add("is-hot"); await wait(260); await press();
        home.classList.add("is-off"); read.classList.add("is-on"); $(".js-open", win).classList.remove("is-hot");
        await wait(1100);
        await go($(".js-next", win), 0, 0); await wait(300); await press(); await turn(); await wait(1000);
        await press(); await turn(); await wait(1200);
        await go($(".js-back", win), 2, 2); await wait(260); await press();
        read.classList.remove("is-on"); home.classList.remove("is-off");
        c.to({ x: root.clientWidth * .6, y: root.clientHeight * .92 });
        await wait(3600);
        c.to(start); await wait(1200);
      }
    }
    // wait for the assembly, then start
    setTimeout(loop, 1800);
  }

  function boot() { planet(); demo(); }
  if (window.Feel) boot(); else window.addEventListener("load", boot);
})();

/* ---- theme: the toggle sets data-theme and remembers it; without a stored choice the page follows the system ---- */
(function () {
  var root = document.documentElement, btn = document.querySelector(".theme-btn"), EN = root.lang === "en";
  var mq = matchMedia("(prefers-color-scheme: dark)");
  function paint() {
    var dark = root.getAttribute("data-theme") === "dark";
    if (btn) { btn.setAttribute("aria-pressed", String(dark)); btn.setAttribute("aria-label", EN ? (dark ? "Use the light theme" : "Use the dark theme") : (dark ? "ライトモードにする" : "ダークモードにする")); }
    root.setAttribute("data-tone", dark ? "dark" : "light");
    document.querySelectorAll(".dg").forEach(function (d) { d.dataset.ground = dark ? "dark" : "light"; });
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (t) { t.setAttribute("content", dark ? "#1a1411" : "#f6f3ef"); });
  }
  if (btn) btn.addEventListener("click", function () {
    var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("mars-theme", next); } catch (e) {}
    paint();
  });
  if (mq.addEventListener) mq.addEventListener("change", function (e) {
    var saved = null; try { saved = localStorage.getItem("mars-theme"); } catch (x) {}
    if (saved !== "light" && saved !== "dark") { root.setAttribute("data-theme", e.matches ? "dark" : "light"); paint(); }
  });
  paint();
})();
