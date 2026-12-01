/* Motor del espacio: nebulosa procedural, planeta gaseoso, asteroides con relieve, naves alienígenas. */
const REDUCE = matchMedia("(prefers-reduced-motion: reduce)").matches;
(() => {
  const cv = document.getElementById("stars"), ctx = cv.getContext("2d");
  let w = 0, h = 0, dpr = 1, bg = null, planet = null, mother = null, saucerImg = null;
  let stars = [], rocks = [], ships = [], trails = [], shoot = null, last = 0, T = 0;
  const timers = { saucer: 2500, fighters: 7000, mother: 12000 };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const mk = (W, H) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(W)); c.height = Math.max(1, Math.ceil(H)); return c; };

  /* ---- ruido ---- */
  function hash(x, y) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, o = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }

  /* ---- fondo: nebulosa + vía láctea + polvo de estrellas ---- */
  const PAD = 40;
  function buildBg() {
    const W = w + PAD * 2, H = h + PAD * 2, LW = Math.ceil(W / 3), LH = Math.ceil(H / 3);
    const lo = mk(LW, LH), lc = lo.getContext("2d"), img = lc.createImageData(LW, LH), D = img.data;
    const ax = LW * 0.05, ay = LH * 0.95, bx = LW * 0.95, by = LH * 0.08, lx = bx - ax, ly = by - ay, ll = Math.hypot(lx, ly);
    const seed = Math.random() * 100;
    for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) {
      const u = x / LH * 2.4 + seed, v = y / LH * 2.4;
      const q1 = fbm(u + 1.7, v + 9.2, 4), q2 = fbm(u + 8.3, v + 2.8, 4);
      const d = fbm(u + 1.8 * q1, v + 1.8 * q2, 5);
      const dist = Math.abs((x - ax) * ly - (y - ay) * lx) / ll / LH;
      const band = Math.exp(-((dist / 0.2) ** 2));
      const dens = smooth(0.38, 0.9, d);
      const dust = smooth(0.5, 0.72, fbm(u * 3 + 5, v * 3 + 1, 4)) * band;
      const I = dens * (0.3 + 1.05 * band) * (1 - 0.8 * dust);
      const t = smooth(0.3, 0.7, q1), m = smooth(0.48, 0.78, q2);
      let r = 95 * (1 - t) + 20 * t, g = 55 * (1 - t) + 150 * t, b = 215 * (1 - t) + 220 * t;
      r = r * (1 - m) + 220 * m; g = g * (1 - m) + 65 * m; b = b * (1 - m) + 165 * m;
      const glow = band * (1 - dust * 0.85) * 0.4;
      const i = (y * LW + x) * 4;
      D[i] = clamp(4 + r * I + 60 * glow, 0, 255);
      D[i + 1] = clamp(6 + g * I + 70 * glow, 0, 255);
      D[i + 2] = clamp(14 + b * I + 120 * glow, 0, 255);
      D[i + 3] = 255;
    }
    lc.putImageData(img, 0, 0);
    bg = mk(W * dpr, H * dpr);
    const c = bg.getContext("2d");
    c.scale(dpr, dpr); c.imageSmoothingQuality = "high"; c.drawImage(lo, 0, 0, W, H);
    // polvo de estrellas concentrado en la banda
    const n = Math.round(W * H / 500);
    for (let k = 0; k < n; k++) {
      const x = Math.random() * W, y = Math.random() * H;
      const dist = Math.abs((x / 3 - ax) * ly - (y / 3 - ay) * lx) / ll / LH;
      const band = Math.exp(-((dist / 0.2) ** 2));
      if (Math.random() > 0.18 + 0.82 * band) continue;
      const a = rnd(0.15, 0.75), s = rnd(0.25, 0.9);
      c.fillStyle = Math.random() < 0.2 ? `rgba(255,220,190,${a})` : `rgba(215,225,255,${a})`;
      c.beginPath(); c.arc(x, y, s, 0, 6.283); c.fill();
    }
    // cúmulos brillantes
    for (let k = 0; k < 5; k++) {
      const x = rnd(0, W), y = rnd(0, H), r = rnd(30, 90);
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(190,200,255,0.10)"); g.addColorStop(1, "rgba(190,200,255,0)");
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  /* ---- estrellas dinámicas ---- */
  const TEMPS = [[170, 200, 255], [215, 228, 255], [255, 255, 255], [255, 240, 210], [255, 205, 160]];
  function buildStars() {
    stars = Array.from({ length: Math.round(w * h / 3200) }, () => {
      const z = Math.random() ** 2.2 * 0.9 + 0.1;
      return { x: Math.random() * w, y: Math.random() * h, z, t: Math.random() * 6.28, c: TEMPS[Math.random() * TEMPS.length | 0] };
    });
  }
  function drawStars(dt) {
    for (const s of stars) {
      s.x -= s.z * dt * 0.01; s.t += dt * (0.001 + s.z * 0.002);
      if (s.x < -6) { s.x = w + 6; s.y = Math.random() * h; }
      const a = (0.35 + 0.65 * s.z) * (0.75 + 0.25 * Math.sin(s.t));
      const [r, g, b] = s.c, rad = 0.35 + s.z * 1.3;
      ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, 6.283); ctx.fill();
      if (s.z > 0.82) {
        const L = 4 + s.z * 9 * (0.8 + 0.2 * Math.sin(s.t * 1.3));
        const gl = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, L * 0.7);
        gl.addColorStop(0, `rgba(${r},${g},${b},${a * 0.35})`); gl.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = gl; ctx.fillRect(s.x - L, s.y - L, L * 2, L * 2);
        ctx.strokeStyle = `rgba(${r},${g},${b},${a * 0.5})`; ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.moveTo(s.x - L, s.y); ctx.lineTo(s.x + L, s.y); ctx.moveTo(s.x, s.y - L); ctx.lineTo(s.x, s.y + L); ctx.stroke();
      }
    }
  }

  /* ---- planeta gaseoso con anillos ---- */
  function ringHalf(c, cx, cy, R, back) {
    c.save(); c.translate(cx, cy); c.rotate(-0.36); c.scale(1, 0.24);
    const N = 80;
    for (let i = 0; i < N; i++) {
      const rr = R * (1.32 + i / N * 0.85);
      let a = 0.06 + 0.32 * fbm(i * 0.18, 3.3, 3);
      if (hash(i, 7) < 0.1 || (i > 46 && i < 51)) a *= 0.12;
      const tone = 190 + 50 * vnoise(i * 0.3, 1);
      c.strokeStyle = `rgba(${tone},${tone - 18},${Math.min(255, tone + 30)},${a * (back ? 0.7 : 1)})`;
      c.lineWidth = R * 0.85 / N * 1.6 / 0.5;
      c.beginPath(); c.arc(0, 0, rr, back ? Math.PI : 0, back ? Math.PI * 2 : Math.PI); c.stroke();
    }
    c.restore();
  }
  function buildPlanet() {
    const R = Math.round(clamp(Math.min(w, h) * 0.3, 120, 300));
    const sc = Math.min(dpr, 1.5), S = R * 4.4, cx = S / 2, cy = S / 2;
    const cnv = mk(S * sc, S * sc), c = cnv.getContext("2d"); c.scale(sc, sc);
    ringHalf(c, cx, cy, R, true);
    const N = Math.ceil(2 * R * sc), body = mk(N, N), bc = body.getContext("2d"), img = bc.createImageData(N, N), D = img.data;
    const L = [-0.72, -0.38, 0.58], ll = Math.hypot(...L); L[0] /= ll; L[1] /= ll; L[2] /= ll;
    for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
      const x = (px + 0.5) / N * 2 - 1, y = (py + 0.5) / N * 2 - 1, d2 = x * x + y * y;
      if (d2 > 1) continue;
      const z = Math.sqrt(1 - d2), lon = x / (z + 0.35);
      const bandc = y * 7 + 0.9 * fbm(lon * 1.6 + 3, y * 9, 4) + 0.25 * fbm(lon * 5, y * 22, 3);
      const s = 0.5 + 0.5 * Math.sin(bandc * 2.2);
      let r = 92 + (210 - 92) * s, g = 62 + (150 - 62) * s, b = 190 + (255 - 190) * s;
      const hi = smooth(0.72, 0.92, fbm(lon * 2.5 + 11, y * 12, 3)) * 0.55;
      r += (255 - r) * hi; g += (195 - g) * hi; b += (225 - b) * hi;
      const sd = Math.hypot((x - 0.28) / 1.6, y - 0.32);
      if (sd < 0.09) { const k = smooth(0.09, 0.03, sd); r += (255 - r) * k * 0.6; g += (170 - g) * k * 0.6; b += (200 - b) * k * 0.4; }
      const diff = Math.max(0, x * L[0] + y * L[1] + z * L[2]);
      const shade = 0.02 + 1.05 * diff ** 0.85, limb = 0.5 + 0.5 * z, rim = (1 - z) ** 3 * diff;
      const i = (py * N + px) * 4;
      D[i] = clamp(r * shade * limb + 140 * rim, 0, 255);
      D[i + 1] = clamp(g * shade * limb + 160 * rim, 0, 255);
      D[i + 2] = clamp(b * shade * limb + 255 * rim, 0, 255);
      D[i + 3] = clamp((1 - Math.sqrt(d2)) * N / 2 * 1.5, 0, 1) * 255;
    }
    bc.putImageData(img, 0, 0);
    c.drawImage(body, cx - R, cy - R, 2 * R, 2 * R);
    c.globalCompositeOperation = "lighter";
    const at = c.createRadialGradient(cx - R * 0.25, cy - R * 0.15, R * 0.9, cx, cy, R * 1.16);
    at.addColorStop(0, "rgba(140,150,255,0)"); at.addColorStop(0.6, "rgba(140,150,255,0.22)"); at.addColorStop(1, "rgba(140,150,255,0)");
    c.fillStyle = at; c.beginPath(); c.arc(cx, cy, R * 1.16, 0, 6.283); c.fill();
    c.globalCompositeOperation = "source-over";
    ringHalf(c, cx, cy, R, false);
    planet = { img: cnv, S, R };
  }

  /* ---- asteroides con relieve ---- */
  const ROCK_POOL = [], RS = 60;
  function buildRockSprite() {
    const sc = dpr * 1.1, S = Math.ceil(RS * 2.7 * sc), half = S / 2;
    const coef = Array.from({ length: 6 }, (_, k) => ({ a: rnd(0.04, 0.13) / (k + 1) ** 0.6, p: rnd(0, 6.28), k: k + 2 }));
    const edge = (th) => 1 + coef.reduce((s, c) => s + c.a * Math.sin(c.k * th + c.p), 0);
    const craters = Array.from({ length: 4 + (Math.random() * 5 | 0) }, () => ({ x: rnd(-0.6, 0.6), y: rnd(-0.6, 0.6), r: rnd(0.08, 0.3), d: rnd(0.12, 0.3) }));
    const ox = rnd(0, 50), oy = rnd(0, 50), warm = Math.random();
    const H = (x, y) => {
      const d = Math.hypot(x, y), e = edge(Math.atan2(y, x)), q = d / e;
      let hgt = q < 1 ? Math.sqrt(1 - q * q) : 0;
      hgt += 0.14 * fbm(x * 3 + ox, y * 3 + oy, 4) + 0.04 * vnoise(x * 14 + ox, y * 14);
      for (const c of craters) {
        const t = Math.hypot(x - c.x, y - c.y) / c.r;
        if (t < 1) hgt -= c.d * (1 - t * t);
        else if (t < 1.45) hgt += c.d * 0.3 * (1 - (t - 1) / 0.45) ** 2;
      }
      return hgt;
    };
    const cnv = mk(S, S), c = cnv.getContext("2d"), img = c.createImageData(S, S), D = img.data;
    const Lx = -0.58, Ly = -0.52, Lz = 0.62, eps = 0.018;
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const x = (px + 0.5 - half) / (RS * sc), y = (py + 0.5 - half) / (RS * sc);
      const d = Math.hypot(x, y), e = edge(Math.atan2(y, x));
      if (d > e + 0.02) continue;
      let nx = (H(x - eps, y) - H(x + eps, y)) / (2 * eps), ny = (H(x, y - eps) - H(x, y + eps)) / (2 * eps), nz = 1;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const diff = Math.max(0, nx * Lx + ny * Ly + nz * Lz);
      const rimL = Math.max(0, nx * 0.65 + ny * 0.6 + nz * 0.1) ** 2;
      const al = fbm(x * 1.6 + 3 + ox, y * 1.6, 3), spec = diff ** 12 * 0.25;
      const base = [100 + 50 * al + 25 * warm, 94 + 42 * al + 8 * warm, 92 + 40 * al - 12 * warm];
      const sh = 0.05 + 1.1 * diff;
      const i = (py * S + px) * 4;
      D[i] = clamp(base[0] * sh + 30 * rimL + 255 * spec, 0, 255);
      D[i + 1] = clamp(base[1] * sh + 80 * rimL + 255 * spec, 0, 255);
      D[i + 2] = clamp(base[2] * sh + 150 * rimL + 255 * spec, 0, 255);
      D[i + 3] = clamp((e - d) * RS * sc + 0.5, 0, 1) * 255;
    }
    c.putImageData(img, 0, 0);
    ROCK_POOL.push({ img: cnv, S: S / sc });
  }
  function makeRock(edgeSpawn) {
    const depth = Math.random() ** 1.6, R = 5 + depth * 50, dirL = Math.random() < 0.8;
    return { depth, R, spr: ROCK_POOL.length ? Math.random() * ROCK_POOL.length | 0 : -1, rot: rnd(0, 6.28), vr: rnd(-0.00012, 0.00012),
      x: edgeSpawn ? (dirL ? w + R * 2 : -R * 2) : rnd(0, w), y: rnd(-R, h + R),
      vx: (dirL ? -1 : 1) * (0.004 + 0.03 * depth), vy: rnd(-0.004, 0.004) };
  }
  function drawRock(k, dt) {
    k.x += k.vx * dt; k.y += k.vy * dt; k.rot += k.vr * dt;
    if (k.spr < 0 && ROCK_POOL.length) k.spr = Math.random() * ROCK_POOL.length | 0;
    if (k.spr < 0) return false;
    const sp = ROCK_POOL[k.spr], sz = sp.S * k.R / RS;
    ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.rot);
    ctx.globalAlpha = 0.45 + 0.55 * k.depth;
    ctx.drawImage(sp.img, -sz / 2, -sz / 2, sz, sz);
    ctx.restore();
    return k.x < -k.R * 3 || k.x > w + k.R * 3 || k.y < -k.R * 3 || k.y > h + k.R * 3;
  }

  /* ---- platillo con alien ---- */
  function buildSaucer() {
    const sc = dpr * 1.25, W = 140, H = 90, cnv = mk(W * sc, H * sc), c = cnv.getContext("2d");
    c.scale(sc, sc); c.translate(W / 2, 52);
    // cúpula trasera
    const dome = c.createRadialGradient(-6, -26, 2, 0, -10, 28);
    dome.addColorStop(0, "rgba(220,250,255,0.55)"); dome.addColorStop(0.5, "rgba(120,210,255,0.22)"); dome.addColorStop(1, "rgba(60,120,200,0.35)");
    // alien
    const head = c.createRadialGradient(-3, -22, 1, 0, -18, 12);
    head.addColorStop(0, "#c8ffb0"); head.addColorStop(0.6, "#5fe07a"); head.addColorStop(1, "#1f7a3a");
    c.fillStyle = "#2f9a4e"; c.beginPath(); c.ellipse(0, -4, 9, 6, 0, Math.PI, 0); c.fill();
    c.fillStyle = head; c.beginPath(); c.ellipse(0, -18, 9.5, 11, 0, 0, 6.283); c.fill();
    c.fillStyle = "#050a12";
    c.beginPath(); c.ellipse(-4, -19, 3.2, 4.8, -0.45, 0, 6.283); c.fill();
    c.beginPath(); c.ellipse(4, -19, 3.2, 4.8, 0.45, 0, 6.283); c.fill();
    c.fillStyle = "rgba(255,255,255,0.9)"; c.beginPath(); c.arc(-5, -21, 1, 0, 6.283); c.arc(3, -21, 1, 0, 6.283); c.fill();
    c.strokeStyle = "#1f5f30"; c.lineWidth = 0.8; c.beginPath(); c.arc(0, -13, 2.4, 0.2, Math.PI - 0.2); c.stroke();
    c.strokeStyle = "#5fe07a"; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-4, -28); c.quadraticCurveTo(-7, -33, -9, -36); c.moveTo(4, -28); c.quadraticCurveTo(7, -33, 9, -36); c.stroke();
    c.fillStyle = "#d9ffe0"; c.shadowColor = "#7dff9c"; c.shadowBlur = 6; c.beginPath(); c.arc(-9, -36, 1.8, 0, 6.283); c.arc(9, -36, 1.8, 0, 6.283); c.fill(); c.shadowBlur = 0;
    c.fillStyle = dome; c.beginPath(); c.ellipse(0, -4, 25, 34, 0, Math.PI, 0); c.fill();
    c.strokeStyle = "rgba(230,250,255,0.8)"; c.lineWidth = 1; c.beginPath(); c.ellipse(0, -4, 25, 34, 0, Math.PI, 0); c.stroke();
    c.strokeStyle = "rgba(255,255,255,0.7)"; c.lineWidth = 2; c.beginPath(); c.ellipse(-2, -6, 18, 28, 0, Math.PI * 1.12, Math.PI * 1.42); c.stroke();
    // casco
    const hull = c.createLinearGradient(0, -10, 0, 14);
    hull.addColorStop(0, "#f4f7ff"); hull.addColorStop(0.35, "#a9b4d4"); hull.addColorStop(0.55, "#5d678c"); hull.addColorStop(1, "#1a1f38");
    c.fillStyle = hull; c.beginPath(); c.ellipse(0, 2, 64, 14, 0, 0, 6.283); c.fill();
    const sheen = c.createLinearGradient(-64, 0, 64, 0);
    sheen.addColorStop(0, "rgba(255,255,255,0)"); sheen.addColorStop(0.3, "rgba(255,255,255,0.55)"); sheen.addColorStop(0.45, "rgba(255,255,255,0)");
    c.fillStyle = sheen; c.beginPath(); c.ellipse(0, -2, 60, 6, 0, Math.PI, 0); c.fill();
    c.strokeStyle = "rgba(20,24,45,0.8)"; c.lineWidth = 1.2; c.beginPath(); c.ellipse(0, 3, 64, 12, 0, 0.05, Math.PI - 0.05); c.stroke();
    c.strokeStyle = "rgba(255,255,255,0.35)"; c.lineWidth = 0.8;
    for (let i = -4; i <= 4; i++) { c.beginPath(); c.moveTo(i * 13, -4 + Math.abs(i) * 0.6); c.lineTo(i * 14.5, 12 - Math.abs(i) * 1.1); c.stroke(); }
    const under = c.createLinearGradient(0, 8, 0, 22);
    under.addColorStop(0, "#2a3155"); under.addColorStop(1, "#0b0e1d");
    c.fillStyle = under; c.beginPath(); c.ellipse(0, 12, 34, 9, 0, 0, Math.PI); c.fill();
    saucerImg = { img: cnv, W, H, oy: 52 };
  }
  function drawSaucer(s, dt) {
    s.x += s.dir * dt * 0.085 * s.s; s.age += dt;
    const bob = Math.sin(s.age / 420) * 7, tilt = Math.sin(s.age / 650) * 0.07 + s.dir * 0.04;
    const prog = s.dir > 0 ? s.x / w : 1 - s.x / w;
    s.beam = Math.abs(prog - s.beamAt) < 0.09 ? Math.min(1, s.beam + dt / 350) : Math.max(0, s.beam - dt / 350);
    ctx.save(); ctx.translate(s.x, s.y + bob); ctx.rotate(tilt); ctx.scale(s.s, s.s);
    if (s.beam > 0) {
      const bg2 = ctx.createLinearGradient(0, 14, 0, 190);
      bg2.addColorStop(0, `rgba(140,255,180,${0.45 * s.beam})`); bg2.addColorStop(1, "rgba(140,255,180,0)");
      ctx.fillStyle = bg2; ctx.beginPath(); ctx.moveTo(-20, 14); ctx.lineTo(20, 14); ctx.lineTo(70, 190); ctx.lineTo(-70, 190); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = `rgba(200,255,220,${0.25 * s.beam})`; ctx.lineWidth = 1;
      for (let k = 0; k < 4; k++) { const yy = 14 + ((s.age / 6 + k * 44) % 176), sp = 20 + (yy - 14) / 176 * 50; ctx.beginPath(); ctx.ellipse(0, yy, sp, sp * 0.18, 0, 0, 6.283); ctx.stroke(); }
    }
    const pulse = 0.6 + 0.4 * Math.sin(s.age / 180);
    const ug = ctx.createRadialGradient(0, 18, 0, 0, 18, 46);
    ug.addColorStop(0, `rgba(120,255,200,${0.55 * pulse})`); ug.addColorStop(1, "rgba(120,255,200,0)");
    ctx.fillStyle = ug; ctx.beginPath(); ctx.ellipse(0, 18, 46, 18, 0, 0, 6.283); ctx.fill();
    ctx.drawImage(saucerImg.img, -saucerImg.W / 2, -saucerImg.oy, saucerImg.W, saucerImg.H);
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * (0.06 + i / 10 * 0.88), lx = Math.cos(a) * 60, ly = 3 + Math.sin(a) * 10;
      const on = ((s.age / 140 | 0) + i) % 4 === 0, col = ["#ffb547", "#6ee7ff", "#ff6bd5", "#9dff8a"][i % 4];
      ctx.fillStyle = on ? col : "rgba(255,255,255,0.22)"; ctx.shadowColor = col; ctx.shadowBlur = on ? 14 : 0;
      ctx.beginPath(); ctx.arc(lx, ly, on ? 2.6 : 1.8, 0, 6.283); ctx.fill();
    }
    ctx.restore(); ctx.shadowBlur = 0;
    return s.x < -120 || s.x > w + 120;
  }

  /* ---- escuadrón de cazas ---- */
  function drawFighter(x, y, ang, sc, age) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(sc, sc);
    const eg = ctx.createRadialGradient(-12, 0, 0, -12, 0, 16);
    eg.addColorStop(0, "rgba(255,160,255,0.95)"); eg.addColorStop(0.4, "rgba(200,80,255,0.5)"); eg.addColorStop(1, "rgba(120,40,255,0)");
    ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(-12, 0, 16 * (0.85 + 0.15 * Math.sin(age / 40)), 0, 6.283); ctx.fill();
    const body = ctx.createLinearGradient(0, -14, 0, 14);
    body.addColorStop(0, "#4b3a7a"); body.addColorStop(0.5, "#1a1330"); body.addColorStop(1, "#08060f");
    ctx.fillStyle = body; ctx.beginPath();
    ctx.moveTo(26, 0); ctx.quadraticCurveTo(6, -4, -6, -16); ctx.lineTo(-14, -15); ctx.lineTo(-8, -4); ctx.lineTo(-12, 0);
    ctx.lineTo(-8, 4); ctx.lineTo(-14, 15); ctx.lineTo(-6, 16); ctx.quadraticCurveTo(6, 4, 26, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(125,255,156,0.85)"; ctx.lineWidth = 0.9; ctx.shadowColor = "#7dff9c"; ctx.shadowBlur = 6; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-4, -10); ctx.moveTo(18, 0); ctx.lineTo(-4, 10); ctx.stroke();
    ctx.shadowBlur = 0;
    const ck = ctx.createRadialGradient(10, -1, 0, 8, 0, 6);
    ck.addColorStop(0, "#e5fbff"); ck.addColorStop(1, "#2bb7e6");
    ctx.fillStyle = ck; ctx.beginPath(); ctx.ellipse(8, 0, 6, 2.6, 0, 0, 6.283); ctx.fill();
    ctx.restore();
  }
  function updFighters(f, dt) {
    f.age += dt; f.x += f.dir * dt * 0.3;
    const prog = f.dir > 0 ? f.x / w : 1 - f.x / w;
    const yy = (p) => f.y0 + f.amp * Math.sin(p * Math.PI * 1.2);
    const slope = (yy(prog + 0.01) - yy(prog)) / (0.01 * w) * f.dir;
    const ang = Math.atan2(slope, f.dir);
    const form = [[0, 0], [-34, -24], [-34, 24]];
    for (const [ox, oy] of form) {
      const ca = Math.cos(ang), sa = Math.sin(ang), fx = f.x + ox * ca - oy * sa, fy = yy(prog) + ox * sa + oy * ca;
      if (!REDUCE) for (let k = 0; k < 2; k++) trails.push({ x: fx - 13 * ca * f.s, y: fy - 13 * sa * f.s, vx: -ca * rnd(0.03, 0.08) + rnd(-0.01, 0.01), vy: -sa * rnd(0.03, 0.08) + rnd(-0.01, 0.01), life: 0, max: rnd(350, 650), c: Math.random() < 0.5 ? "190,110,255" : "125,255,190" });
      f.pts.push([fx, fy, ang]);
    }
    return f.x < -160 || f.x > w + 160;
  }

  /* ---- nave nodriza ---- */
  function buildMother() {
    const Lm = clamp(w * 0.55, 380, 900), Hm = Lm * 0.36, sc = dpr;
    const cnv = mk(Lm * sc, Hm * sc), c = cnv.getContext("2d"); c.scale(sc, sc);
    const P = [[0, 0.02], [0.07, -0.08], [0.28, -0.13], [0.36, -0.28], [0.47, -0.28], [0.52, -0.14], [0.84, -0.12], [0.9, -0.2], [0.96, -0.2], [1, -0.06],
      [1, 0.08], [0.86, 0.15], [0.58, 0.17], [0.5, 0.3], [0.38, 0.3], [0.32, 0.17], [0.07, 0.09]];
    const path = new Path2D(); P.forEach(([x, y], i) => i ? path.lineTo(x * Lm, Hm / 2 + y * Lm * 0.5) : path.moveTo(x * Lm, Hm / 2 + y * Lm * 0.5)); path.closePath();
    const g = c.createLinearGradient(0, 0, 0, Hm);
    g.addColorStop(0, "#353d66"); g.addColorStop(0.45, "#161a30"); g.addColorStop(1, "#07080f");
    c.fillStyle = g; c.fill(path);
    c.save(); c.clip(path);
    for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "120,140,220"},${rnd(0.08, 0.2)})`; c.fillRect(rnd(0, Lm), rnd(0, Hm), rnd(10, 60), rnd(1, 3)); }
    for (let i = 0; i < 260; i++) {
      const x = rnd(0.03, 0.98) * Lm, y = rnd(0, Hm);
      if (!c.isPointInPath(path, x * sc, y * sc)) continue;
      c.fillStyle = Math.random() < 0.6 ? `rgba(255,200,120,${rnd(0.4, 0.9)})` : `rgba(130,230,255,${rnd(0.4, 0.9)})`;
      c.fillRect(x, y, rnd(1, 2.4), 1);
    }
    c.restore();
    c.strokeStyle = "rgba(170,185,255,0.35)"; c.lineWidth = 1; c.stroke(path);
    const eg = c.createRadialGradient(Lm, Hm / 2, 0, Lm, Hm / 2, Hm * 0.35);
    eg.addColorStop(0, "rgba(140,230,255,0.9)"); eg.addColorStop(1, "rgba(140,230,255,0)");
    c.fillStyle = eg; c.fillRect(Lm - Hm * 0.35, 0, Hm * 0.35, Hm);
    mother = { img: cnv, Lm, Hm, x: 0, y: 0, active: false };
  }
  function drawMother(dt) {
    if (!mother?.active) return;
    mother.x -= dt * 0.022; mother.age += dt;
    ctx.save(); ctx.globalAlpha = 0.82;
    ctx.drawImage(mother.img, mother.x, mother.y, mother.Lm, mother.Hm);
    const blink = (mother.age / 900 | 0) % 2 === 0;
    ctx.globalAlpha = 1;
    for (const [px, py, col] of [[0.005, 0.5, "#ff5d5d"], [0.41, 0.12, "#7dff9c"], [0.93, 0.25, "#ff5d5d"]]) {
      ctx.fillStyle = blink ? col : "rgba(255,255,255,0.15)"; ctx.shadowColor = col; ctx.shadowBlur = blink ? 14 : 0;
      ctx.beginPath(); ctx.arc(mother.x + px * mother.Lm, mother.y + py * mother.Hm, 2.2, 0, 6.283); ctx.fill();
    }
    ctx.restore(); ctx.shadowBlur = 0;
    if (mother.x < -mother.Lm - 40) { mother.active = false; timers.mother = rnd(60000, 90000); }
  }

  /* ---- bucle ---- */
  function spawn(dt) {
    if (!window.SPACE?.full) return;
    for (const k in timers) timers[k] -= dt;
    if (timers.saucer <= 0 && !ships.some(s => s.type === "saucer")) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      ships.push({ type: "saucer", dir, x: dir > 0 ? -100 : w + 100, y: rnd(h * 0.12, h * 0.55), s: rnd(0.75, 1.15), beam: 0, beamAt: rnd(0.3, 0.7), age: 0 });
      timers.saucer = rnd(14000, 22000);
    }
    if (timers.fighters <= 0) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      ships.push({ type: "fighters", dir, x: dir > 0 ? -120 : w + 120, y0: rnd(h * 0.15, h * 0.8), amp: rnd(-h * 0.18, h * 0.18), s: rnd(0.8, 1.1), age: 0, pts: [] });
      timers.fighters = rnd(16000, 26000);
    }
    if (timers.mother <= 0 && mother && !mother.active) {
      Object.assign(mother, { active: true, x: w + 40, y: rnd(h * 0.08, h * 0.4), age: 0 });
      timers.mother = 1e9;
    }
  }
  function frame(dt) {
    ctx.clearRect(0, 0, w, h);
    if (bg) {
      const ox = PAD + Math.sin(T / 40000) * 18, oy = PAD + Math.cos(T / 52000) * 12;
      ctx.drawImage(bg, ox * dpr, oy * dpr, w * dpr, h * dpr, 0, 0, w, h);
    }
    drawStars(dt);
    if (!REDUCE) {
      if (!shoot && Math.random() < dt / 6000) shoot = { x: rnd(w * 0.2, w), y: rnd(0, h * 0.45), life: 0, len: rnd(80, 160) };
      if (shoot) {
        shoot.life += dt; const p = shoot.life / 800, x = shoot.x - p * 480, y = shoot.y + p * 200;
        const gr = ctx.createLinearGradient(x, y, x + shoot.len, y - shoot.len * 0.42);
        gr.addColorStop(0, `rgba(230,250,255,${1 - p})`); gr.addColorStop(1, "rgba(200,245,255,0)");
        ctx.strokeStyle = gr; ctx.lineWidth = 1.8; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + shoot.len, y - shoot.len * 0.42); ctx.stroke();
        if (p >= 1) shoot = null;
      }
    }
    if (planet) {
      const px = w - planet.R * 0.55 + Math.sin(T / 30000) * 8, py = h - planet.R * 0.35 + Math.cos(T / 36000) * 6;
      ctx.drawImage(planet.img, px - planet.S / 2, py - planet.S / 2, planet.S, planet.S);
    }
    drawMother(dt);
    rocks.sort((a, b) => a.depth - b.depth);
    let shipsDrawn = false;
    const drawShips = () => {
      shipsDrawn = true;
      ctx.globalCompositeOperation = "lighter";
      trails = trails.filter(p => (p.life += dt) < p.max);
      for (const p of trails) {
        p.x += p.vx * dt; p.y += p.vy * dt; const k = 1 - p.life / p.max;
        ctx.fillStyle = `rgba(${p.c},${k * 0.55})`; ctx.beginPath(); ctx.arc(p.x, p.y, 1 + 3 * k, 0, 6.283); ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
      ships = ships.filter(s => {
        if (s.type === "saucer") return saucerImg ? !drawSaucer(s, dt) : true;
        s.pts = []; const gone = updFighters(s, dt);
        for (const [x, y, a] of s.pts) drawFighter(x, y, a, s.s, s.age);
        return !gone;
      });
    };
    for (let i = 0; i < rocks.length; i++) {
      if (!shipsDrawn && rocks[i].depth > 0.55) drawShips();
      if (drawRock(rocks[i], dt)) rocks[i] = makeRock(true);
    }
    if (!shipsDrawn) drawShips();
  }
  function loop(ts) {
    const dt = Math.min(ts - (last || ts), 50); last = ts; T += dt;
    spawn(dt); frame(dt);
    requestAnimationFrame(loop);
  }

  let rt = 0;
  function resize(first) {
    dpr = Math.min(devicePixelRatio || 1, 2); w = innerWidth; h = innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildStars();
    if (first) rocks = Array.from({ length: clamp(Math.round(w * h / 90000), 6, 16) }, () => makeRock(false));
    clearTimeout(rt);
    rt = setTimeout(() => { buildBg(); buildPlanet(); buildMother(); if (REDUCE) frame(0); }, first ? 0 : 250);
  }
  addEventListener("resize", () => resize(false));
  resize(true);
  setTimeout(() => {
    buildSaucer();
    let n = 0;
    const next = () => { buildRockSprite(); if (++n < 8) setTimeout(next, 60); else if (REDUCE) frame(0); };
    next();
  }, 30);
  if (REDUCE) {
    // una sola imagen quieta
    setTimeout(() => frame(0), 800);
  } else requestAnimationFrame(loop);
})();
