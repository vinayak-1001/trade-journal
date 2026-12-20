// Snow in the page background: moving the mouse (or a finger) over the page lets a few small
// snow crystals fall gently from that spot and fade away. Drawn behind the cards, never catches
// clicks, and stops drawing once the last flake has melted. Nothing moves on its own.
const cv = document.getElementById('waves');
if (cv && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const ctx = cv.getContext('2d');
  const MAX = 70;                    // never more than this many flakes at once
  let flakes = [], running = false, lastSpawn = 0, dpr = 1;

  function size() {
    dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawn(x, y, n) {
    for (let i = 0; i < n && flakes.length < MAX; i++) {
      const r = 1.6 + Math.random() * 3.2;
      flakes.push({
        x: x + (Math.random() - .5) * 26, y: y + (Math.random() - .5) * 14, r,
        vy: .35 + Math.random() * .45 + r * .05,     // slow fall; bigger crystals fall a touch faster
        sway: Math.random() * Math.PI * 2, swaySpeed: .012 + Math.random() * .02,
        rot: Math.random() * Math.PI, spin: (Math.random() - .5) * .01,
        age: 0, life: 210 + Math.random() * 150,     // about 3.5–6 seconds
      });
    }
    if (!running) { running = true; requestAnimationFrame(tick); }
  }

  function crystal(f, alpha) {
    ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
    ctx.globalAlpha = alpha;
    if (f.r < 2.6) {                                  // small ones are soft dots
      ctx.beginPath(); ctx.arc(0, 0, f.r * .7, 0, Math.PI * 2); ctx.fill();
    } else {                                          // bigger ones are six-armed crystals
      ctx.lineWidth = .9; ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a), L = f.r * 1.6, b = L * .55, t = L * .32;
        ctx.moveTo(0, 0); ctx.lineTo(c * L, s * L);
        ctx.moveTo(c * b, s * b); ctx.lineTo(c * b + Math.cos(a + .7) * t, s * b + Math.sin(a + .7) * t);
        ctx.moveTo(c * b, s * b); ctx.lineTo(c * b + Math.cos(a - .7) * t, s * b + Math.sin(a - .7) * t);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function tick() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.fillStyle = ctx.strokeStyle = '#fff';
    ctx.shadowColor = 'rgba(255,255,255,.6)'; ctx.shadowBlur = 4;
    flakes = flakes.filter(f => f.age < f.life && f.y < innerHeight + 20);
    for (const f of flakes) {
      f.age++; f.sway += f.swaySpeed; f.rot += f.spin;
      f.y += f.vy; f.x += Math.sin(f.sway) * .35;
      const fadeIn = Math.min(1, f.age / 20), fadeOut = Math.min(1, (f.life - f.age) / 60);
      crystal(f, .85 * fadeIn * fadeOut);
    }
    if (flakes.length && !document.hidden) requestAnimationFrame(tick);
    else { running = false; flakes = []; ctx.clearRect(0, 0, innerWidth, innerHeight); }
  }

  addEventListener('pointermove', e => {
    const now = performance.now(); if (now - lastSpawn < 45) return;   // a light sprinkle, not a blizzard
    lastSpawn = now; spawn(e.clientX, e.clientY, 1);
  }, { passive: true });
  addEventListener('pointerdown', e => spawn(e.clientX, e.clientY, 6), { passive: true });   // a click shakes loose a few more
  addEventListener('resize', size);
  size();
}
