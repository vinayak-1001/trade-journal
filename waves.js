// Water ripples in the page background: moving the mouse (or a finger) over the page
// leaves waves like on water. Drawn on a small canvas behind the cards, so nothing on
// top changes and clicks still go through. It sleeps when the water is calm.
const cv = document.getElementById('waves');
if (cv && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const S = 4;                       // one water cell = 4×4 screen pixels (keeps it light)
  const ctx = cv.getContext('2d');
  let W, H, a, b, img, running = false, energy = 0, last = null;

  function size() {
    W = Math.ceil(innerWidth / S) + 2; H = Math.ceil(innerHeight / S) + 2;
    cv.width = W; cv.height = H;
    a = new Float32Array(W * H); b = new Float32Array(W * H);
    img = ctx.createImageData(W, H);
  }

  function drop(px, py, r, power) {
    const cx = Math.round(px / S) + 1, cy = Math.round(py / S) + 1;
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y); if (d > r) continue;
      const i = (cy + y) * W + (cx + x);
      if (i > W && i < W * (H - 1)) a[i] += power * Math.cos(d / r * Math.PI / 2);
    }
    energy = 1; if (!running) { running = true; requestAnimationFrame(tick); }
  }

  function tick() {
    let e = 0;
    for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
      const v = ((a[i - 1] + a[i + 1] + a[i - W] + a[i + W]) / 2 - b[i]) * 0.975;
      b[i] = v; e += v < 0 ? -v : v;
    }
    [a, b] = [b, a];
    // light the slopes: white where a wave faces up-left, a soft shadow where it faces away
    const d = img.data;
    for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
      const s = (a[i - 1] - a[i + 1]) + (a[i - W] - a[i + W]), k = i * 4;
      const al = Math.min(170, Math.abs(s) * 14);
      if (s > 0) { d[k] = 255; d[k + 1] = 255; d[k + 2] = 255; } else { d[k] = 0; d[k + 1] = 0; d[k + 2] = 0; }
      d[k + 3] = al;
    }
    ctx.putImageData(img, 0, 0);
    energy = e / (W * H);
    if (energy > 0.002 && !document.hidden) requestAnimationFrame(tick);
    else { running = false; a.fill(0); b.fill(0); ctx.clearRect(0, 0, W, H); }
  }

  addEventListener('pointermove', e => {
    const p = { x: e.clientX, y: e.clientY };
    if (last) {                                   // fill in the path so a fast move still leaves a trail
      const n = Math.min(8, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / (S * 3)));
      for (let j = 1; j <= n; j++) drop(last.x + (p.x - last.x) * j / n, last.y + (p.y - last.y) * j / n, 3, 4);
    } else drop(p.x, p.y, 3, 4);
    last = p;
  }, { passive: true });
  addEventListener('pointerdown', e => drop(e.clientX, e.clientY, 6, 20), { passive: true });   // a tap makes a bigger ring
  document.addEventListener('pointerleave', () => { last = null; });
  addEventListener('resize', size);
  size();
}
