/* ---------- Explosión de estrellas al tocar botones ---------- */
const burst = (() => {
  const cv = document.getElementById("fx"), ctx = cv.getContext("2d");
  let parts = [], running = false, last = 0, w, h;
  function resize() { const d = Math.min(devicePixelRatio || 1, 2); w = innerWidth; h = innerHeight; cv.width = w * d; cv.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0); }
  addEventListener("resize", resize); resize();
  function star(x, y, r, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function frame(ts) {
    const dt = Math.min(ts - (last || ts), 40); last = ts;
    ctx.clearRect(0, 0, w, h);
    parts = parts.filter(p => (p.life += dt) < p.max);
    for (const p of parts) {
      p.vy += 0.0006 * dt; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const k = 1 - p.life / p.max;
      ctx.globalAlpha = k; ctx.fillStyle = p.c; ctx.shadowColor = p.c; ctx.shadowBlur = 12;
      star(p.x, p.y, p.r * (0.6 + 0.4 * k), p.rot);
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    if (parts.length) requestAnimationFrame(frame); else { running = false; last = 0; ctx.clearRect(0, 0, w, h); }
  }
  return (x, y, big = false, colors = ["#6ee7ff", "#ffffff", "#ffd27a", "#b3a5ff"]) => {
    if (REDUCE) return;
    const n = big ? 46 : 16;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, sp = (big ? 0.25 : 0.14) + Math.random() * (big ? 0.35 : 0.18);
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (big ? 0.12 : 0.05), r: (big ? 4 : 3) + Math.random() * (big ? 5 : 3), rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.02, life: 0, max: (big ? 1100 : 650) + Math.random() * 400, c: colors[Math.random() * colors.length | 0] });
    }
    if (!running) { running = true; requestAnimationFrame(frame); }
  };
})();
document.addEventListener("pointerdown", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  const done = b.classList.contains("c-done") && b.getAttribute("aria-pressed") !== "true";
  if (!done && !window.SPACE.full) return;
  burst(e.clientX, e.clientY, done && window.SPACE.full, done ? ["#4ade80", "#b9ffcf", "#ffffff", "#ffd27a"] : undefined);
});

/* ---------- Reloj de la consola ---------- */
function tick() {
  const d = new Date();
  document.getElementById("clock").textContent = "" + d.toLocaleDateString("es", { weekday: "short", day: "2-digit", month: "short" }).toUpperCase() + " · " + d.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
}
tick(); setInterval(tick, 15000);

