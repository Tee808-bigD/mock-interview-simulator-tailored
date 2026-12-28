// =========================================================================
// REALISTIC SANDY BEACH CANVAS BACKDROP
// Sunset sky, clouds, ocean waves + glitter, wet/dry sand, palms,
// swimmers, sandcastle kids, sand tosser, beach ball, sunbather, gulls.
// Optional photorealistic photo backdrop with animated light overlays.
// =========================================================================
(function initBeachBackdrop() {
  const canvas = document.getElementById("beachCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const photoEl = document.getElementById("beachPhoto");
  const photoFab = document.getElementById("photoFab");
  const photoPanel = document.getElementById("photoPanel");
  const photoUrlInput = document.getElementById("photoUrlInput");
  const applyPhotoUrlBtn = document.getElementById("applyPhotoUrlBtn");
  const photoFileInput = document.getElementById("photoFileInput");
  const clearPhotoBtn = document.getElementById("clearPhotoBtn");

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TAU = Math.PI * 2;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);

  let w = window.innerWidth;
  let h = window.innerHeight;
  let raf = 0;
  let t = reduced ? 2.4 : 0;
  let photoActive = false;
  let skyCanvas = null;
  let cloudCanvas = null;
  let sandPattern = null;

  const pointer = { x: 0, y: 0 };

  let lastCastlePat = -10;
  let lastToss = -10;
  const splashes = [];
  const sandPuffs = [];

  const glitter = Array.from({ length: 76 }, () => ({
    p: Math.random(),
    off: (Math.random() - 0.5) * 2,
    phase: Math.random() * TAU,
    speed: 1.4 + Math.random() * 2.8,
    w: 5 + Math.random() * 22
  }));

  const motes = Array.from({ length: 44 }, () => ({
    x: Math.random(),
    y: Math.random(),
    vx: (Math.random() - 0.5) * 0.0006,
    vy: (Math.random() - 0.5) * 0.0005 - 0.0002,
    r: 3 + Math.random() * 8,
    phase: Math.random() * TAU,
    a: 0.35 + Math.random() * 0.65
  }));

  const gulls = Array.from({ length: 5 }, () => ({
    fx: 0.12 + Math.random() * 0.72,
    fy: 0.1 + Math.random() * 0.18,
    phase: Math.random() * TAU,
    speed: 0.3 + Math.random() * 0.35,
    scale: 0.7 + Math.random() * 0.6
  }));

  const swimmers = [
    { fx: 0.09, p: 0.72, dir: 1, phase: 0.0, skin: "#d9a066", cap: "#ef4444" },
    { fx: 0.17, p: 0.84, dir: -1, phase: 2.1, skin: "#c98a5b", cap: "#38bdf8" },
    { fx: 0.34, p: 0.64, dir: 1, phase: 4.0, skin: "#e0b083", cap: "#f59e0b" },
    { fx: 0.66, p: 0.88, dir: 1, phase: 1.2, skin: "#b97a4e", cap: "#10b981" },
    { fx: 0.82, p: 0.76, dir: -1, phase: 3.1, skin: "#d9a066", cap: "#f472b6" },
    { fx: 0.91, p: 0.87, dir: -1, phase: 5.0, skin: "#e0b083", cap: "#fde047" }
  ];

  function makeCanvas(cw, ch) {
    const c = document.createElement("canvas");
    c.width = Math.max(2, Math.floor(cw));
    c.height = Math.max(2, Math.floor(ch));
    return c;
  }

  function rr(x, y, rw, rh, r) {
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, rw, rh, r);
    } else {
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + rw - r, y);
      ctx.quadraticCurveTo(x + rw, y, x + rw, y + r);
      ctx.lineTo(x + rw, y + rh - r);
      ctx.quadraticCurveTo(x + rw, y + rh, x + rw - r, y + rh);
      ctx.lineTo(x + r, y + rh);
      ctx.quadraticCurveTo(x, y + rh, x, y + rh - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
  }

  function waterEdgeY(x, time, shoreBaseY) {
    return (
      shoreBaseY +
      Math.sin(time * 0.9 + x * 0.006) * 8 +
      Math.sin(time * 1.7 - x * 0.011) * 5
    );
  }

  function spawnSplash(x, y, count = 3) {
    for (let i = 0; i < count; i++) {
      splashes.push({
        x: x + (Math.random() - 0.5) * 10,
        y,
        vx: (Math.random() - 0.5) * 1.8,
        vy: -Math.random() * 1.9 - 0.4,
        r: 1 + Math.random() * 2,
        life: 0,
        max: 28 + Math.random() * 26
      });
    }
    if (splashes.length > 260) splashes.splice(0, splashes.length - 260);
  }

  function spawnSand(x, y, vxBase = 0, count = 4) {
    for (let i = 0; i < count; i++) {
      sandPuffs.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 4,
        vx: vxBase + (Math.random() - 0.5) * 2.4,
        vy: -Math.random() * 1.7 - 0.3,
        r: 1 + Math.random() * 1.9,
        life: 0,
        max: 26 + Math.random() * 22
      });
    }
    if (sandPuffs.length > 240) sandPuffs.splice(0, sandPuffs.length - 240);
  }

  function buildStaticLayers() {
    const horizonY = h * 0.44;
    const sunX = w * 0.72;
    const sunY = h * 0.27;

    // ----- SKY -----
    skyCanvas = makeCanvas(w, h * 0.62);
    const s = skyCanvas.getContext("2d");
    const skyH = skyCanvas.height;

    const skyGrad = s.createLinearGradient(0, 0, 0, skyH);
    skyGrad.addColorStop(0, "#0a2540");
    skyGrad.addColorStop(0.3, "#1a557f");
    skyGrad.addColorStop(0.58, "#6eaec2");
    skyGrad.addColorStop(0.78, "#f7c99a");
    skyGrad.addColorStop(1, "#ffab72");
    s.fillStyle = skyGrad;
    s.fillRect(0, 0, w, skyH);

    // Sun glow
    const glow = s.createRadialGradient(sunX, sunY, 2, sunX, sunY, h * 0.45);
    glow.addColorStop(0, "rgba(255,246,214,0.95)");
    glow.addColorStop(0.06, "rgba(255,224,160,0.82)");
    glow.addColorStop(0.2, "rgba(255,170,100,0.36)");
    glow.addColorStop(0.55, "rgba(255,130,80,0.12)");
    glow.addColorStop(1, "rgba(255,120,60,0)");
    s.fillStyle = glow;
    s.fillRect(0, 0, w, skyH);

    // Sun disk
    s.fillStyle = "rgba(255,250,230,0.96)";
    s.beginPath();
    s.arc(sunX, sunY, h * 0.028, 0, TAU);
    s.fill();

    // Horizon haze
    const haze = s.createLinearGradient(0, horizonY - 70, 0, horizonY + 35);
    haze.addColorStop(0, "rgba(255,190,140,0)");
    haze.addColorStop(0.65, "rgba(255,200,150,0.36)");
    haze.addColorStop(1, "rgba(255,170,120,0.1)");
    s.fillStyle = haze;
    s.fillRect(0, horizonY - 70, w, 105);

    // Distant islands
    s.fillStyle = "rgba(22,60,78,0.75)";
    s.beginPath();
    s.moveTo(w * 0.05, horizonY + 1);
    s.quadraticCurveTo(w * 0.12, horizonY - 26, w * 0.22, horizonY + 1);
    s.closePath();
    s.fill();

    s.fillStyle = "rgba(26,70,88,0.55)";
    s.beginPath();
    s.moveTo(w * 0.16, horizonY + 1);
    s.quadraticCurveTo(w * 0.26, horizonY - 16, w * 0.36, horizonY + 1);
    s.closePath();
    s.fill();

    // Sailboat
    s.fillStyle = "rgba(255,245,230,0.88)";
    s.beginPath();
    s.moveTo(w * 0.31, horizonY - 14);
    s.lineTo(w * 0.322, horizonY - 1);
    s.lineTo(w * 0.298, horizonY - 1);
    s.closePath();
    s.fill();
    s.fillStyle = "rgba(40,60,80,0.6)";
    s.fillRect(w * 0.296, horizonY - 1, w * 0.028, 2);

    // ----- CLOUDS (tileable 2w strip) -----
    cloudCanvas = makeCanvas(w * 2, h * 0.45);
    const cc = cloudCanvas.getContext("2d");
    const cH = cloudCanvas.height;
    const clusters = 13;
    for (let c = 0; c < clusters; c++) {
      const baseX = (c / clusters) * w + (Math.sin(c * 7.3) * 0.5 + 0.5) * 110;
      const cy = cH * (0.16 + (Math.sin(c * 3.1) * 0.5 + 0.5) * 0.5);
      const sc = 0.7 + (Math.sin(c * 5.7) * 0.5 + 0.5) * 0.95;
      for (let rep = 0; rep < 2; rep++) {
        const cx = baseX + rep * w;
        for (let k = 0; k < 5; k++) {
          const px = cx + (k - 2) * 58 * sc;
          const py = cy + Math.sin(k * 2.1 + c) * 14 * sc;
          const rad = Math.max(4, (50 + (k % 2) * 28) * sc * (w / 1400));
          const g = cc.createRadialGradient(px, py, rad * 0.1, px, py, rad);
          const warm = 0.5 + 0.5 * Math.sin(k + c);
          g.addColorStop(0, warm > 0.5 ? "rgba(255,225,200,0.28)" : "rgba(150,175,195,0.22)");
          g.addColorStop(0.55, "rgba(200,200,205,0.09)");
          g.addColorStop(1, "rgba(200,200,205,0)");
          cc.fillStyle = g;
          cc.save();
          cc.translate(px, py);
          cc.scale(1, 0.42);
          cc.beginPath();
          cc.arc(0, 0, rad, 0, TAU);
          cc.fill();
          cc.restore();
        }
      }
    }

    // ----- SAND GRAIN PATTERN -----
    const sp = makeCanvas(180, 180);
    const sg = sp.getContext("2d");
    for (let i = 0; i < 1150; i++) {
      const x = Math.random() * 180;
      const y = Math.random() * 180;
      const light = Math.random() > 0.5;
      sg.fillStyle = light
        ? `rgba(255,240,205,${0.08 + Math.random() * 0.12})`
        : `rgba(90,60,25,${0.06 + Math.random() * 0.1})`;
      sg.beginPath();
      sg.arc(x, y, 0.4 + Math.random() * 1.15, 0, TAU);
      sg.fill();
    }
    sandPattern = ctx.createPattern(sp, "repeat");
  }

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildStaticLayers();
  }

  // ---------- Drawing Helpers ----------
  function drawGulls(time) {
    gulls.forEach(g => {
      const gx = (((g.fx + time * g.speed * 0.012) % 1.15) - 0.05) * w;
      const gy = g.fy * h + Math.sin(time * 0.8 + g.phase) * 6;
      const flap = Math.sin(time * 5 + g.phase);
      const s = g.scale * 7 * (h / 900);
      ctx.strokeStyle = "rgba(30,40,50,0.55)";
      ctx.lineWidth = 1.6 * (h / 900);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(gx - s, gy - flap * s * 0.5);
      ctx.quadraticCurveTo(gx - s * 0.35, gy - s * 0.55, gx, gy);
      ctx.quadraticCurveTo(gx + s * 0.35, gy - s * 0.55, gx + s, gy - flap * s * 0.5);
      ctx.stroke();
    });
  }

  function drawSwimmers(time, horizonY, shoreBaseY) {
    swimmers.forEach(sw => {
      const x = w * (sw.fx + Math.sin(time * 0.12 + sw.phase) * 0.03);
      const p = sw.p;
      const baseY = horizonY + Math.pow(p, 1.55) * (shoreBaseY - horizonY);
      const y = baseY + Math.sin(time * 2.2 + sw.phase) * 2;

      // wake ripples
      ctx.strokeStyle = "rgba(255,255,255,0.32)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(x, y + 5, 30, 8, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.beginPath();
      ctx.ellipse(x, y + 7, 44, 11, 0, 0, TAU);
      ctx.stroke();

      // submerged body hint
      ctx.fillStyle = "rgba(8,50,70,0.25)";
      ctx.beginPath();
      ctx.ellipse(x - sw.dir * 12, y + 6, 22, 6, 0, 0, TAU);
      ctx.fill();

      // head
      ctx.fillStyle = sw.skin;
      ctx.beginPath();
      ctx.arc(x + sw.dir * 7, y - 3, 5.4, 0, TAU);
      ctx.fill();

      // swim cap
      ctx.fillStyle = sw.cap;
      ctx.beginPath();
      ctx.arc(x + sw.dir * 7, y - 4.3, 5.6, Math.PI * 0.95, Math.PI * 2.05);
      ctx.fill();

      // arm crawl
      const a = time * 4.2 + sw.phase;
      const armX = x + sw.dir * 6 + Math.cos(a) * 18 * sw.dir;
      const armY = y - 5 + Math.sin(a) * 15;
      ctx.strokeStyle = sw.skin;
      ctx.lineWidth = 3.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x + sw.dir * 3, y - 2);
      ctx.lineTo(armX, armY);
      ctx.stroke();

      // second arm near water
      const a2 = a + Math.PI;
      ctx.beginPath();
      ctx.moveTo(x - sw.dir * 2, y);
      ctx.lineTo(x - sw.dir * 2 + Math.cos(a2) * 10, y + Math.sin(a2) * 4);
      ctx.stroke();

      // occasional splash
      if (Math.sin(a) < -0.78 && Math.random() < 0.12) {
        spawnSplash(armX, armY + 3, 2);
      }
    });
  }

  function drawTower(cx, baseY, tw, th, sc) {
    const topW = tw * 0.84;
    const g = ctx.createLinearGradient(cx - tw / 2, 0, cx + tw / 2, 0);
    g.addColorStop(0, "#8a6034");
    g.addColorStop(0.6, "#b98b52");
    g.addColorStop(1, "#cfa46b");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - tw / 2, baseY);
    ctx.lineTo(cx - topW / 2, baseY - th);
    ctx.lineTo(cx + topW / 2, baseY - th);
    ctx.lineTo(cx + tw / 2, baseY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#7a522a";
    rr(cx - topW / 2 - 2 * sc, baseY - th - 4 * sc, topW + 4 * sc, 5 * sc, 2 * sc);
    ctx.fill();

    const n = 3;
    for (let i = 0; i < n; i++) {
      const cw = topW / (n * 1.6);
      const px = cx - topW / 2 + (i / (n - 1)) * (topW - cw);
      ctx.fillStyle = "#9c7040";
      ctx.fillRect(px, baseY - th - 10 * sc, cw, 7 * sc);
    }

    ctx.strokeStyle = "rgba(255,220,160,0.35)";
    ctx.lineWidth = 1 * sc;
    ctx.beginPath();
    ctx.moveTo(cx + tw / 2, baseY);
    ctx.lineTo(cx + topW / 2, baseY - th);
    ctx.stroke();
  }

  function drawKidCastle(x, baseY, sc, time) {
    // shadow
    ctx.fillStyle = "rgba(40,25,10,0.26)";
    ctx.beginPath();
    ctx.ellipse(x + 22 * sc, baseY + 8 * sc, 82 * sc, 14 * sc, 0, 0, TAU);
    ctx.fill();

    const cx = x + 48 * sc;

    // base mound
    const mound = ctx.createLinearGradient(0, baseY - 6 * sc, 0, baseY + 8 * sc);
    mound.addColorStop(0, "#b98b52");
    mound.addColorStop(1, "#8d6336");
    ctx.fillStyle = mound;
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 2 * sc, 40 * sc, 10 * sc, 0, 0, TAU);
    ctx.fill();

    // towers
    drawTower(cx, baseY, 16 * sc, 40 * sc, sc);
    drawTower(cx - 20 * sc, baseY + 2 * sc, 14 * sc, 26 * sc, sc);
    drawTower(cx + 20 * sc, baseY + 2 * sc, 14 * sc, 28 * sc, sc);
    drawTower(cx, baseY + 3 * sc, 22 * sc, 14 * sc, sc);

    // door
    ctx.fillStyle = "#5e3f1d";
    ctx.beginPath();
    ctx.moveTo(cx - 4 * sc, baseY + 3 * sc);
    ctx.lineTo(cx - 4 * sc, baseY - 6 * sc);
    ctx.quadraticCurveTo(cx, baseY - 11 * sc, cx + 4 * sc, baseY - 6 * sc);
    ctx.lineTo(cx + 4 * sc, baseY + 3 * sc);
    ctx.closePath();
    ctx.fill();

    // flag
    ctx.strokeStyle = "#6b4726";
    ctx.lineWidth = 1.5 * sc;
    ctx.beginPath();
    ctx.moveTo(cx, baseY - 40 * sc);
    ctx.lineTo(cx, baseY - 52 * sc);
    ctx.stroke();
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.moveTo(cx, baseY - 52 * sc);
    ctx.lineTo(cx + 11 * sc, baseY - 48 * sc);
    ctx.lineTo(cx, baseY - 44 * sc);
    ctx.closePath();
    ctx.fill();

    // Kid crouching left of castle
    const kx = x - 4 * sc;
    const ky = baseY - 2 * sc;

    ctx.fillStyle = "#d9a066";
    ctx.beginPath();
    ctx.ellipse(kx - 4 * sc, ky + 2 * sc, 12 * sc, 7 * sc, 0.1, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(kx + 6 * sc, ky + 3 * sc, 11 * sc, 6 * sc, -0.1, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#0ea5e9";
    ctx.beginPath();
    ctx.ellipse(kx + 1 * sc, ky - 1 * sc, 10 * sc, 6 * sc, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(kx + 2 * sc, ky - 9 * sc);
    ctx.rotate(0.28);
    ctx.fillStyle = "#e0b083";
    rr(-8 * sc, -10 * sc, 16 * sc, 20 * sc, 6 * sc);
    ctx.fill();
    ctx.fillStyle = "rgba(14,165,233,0.75)";
    rr(-8 * sc, -2 * sc, 16 * sc, 6 * sc, 2 * sc);
    ctx.fill();
    ctx.restore();

    const hy = ky - 24 * sc;
    ctx.fillStyle = "#e0b083";
    ctx.beginPath();
    ctx.arc(kx + 7 * sc, hy, 7.5 * sc, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#3b2a1a";
    ctx.beginPath();
    ctx.arc(kx + 7 * sc, hy - 1.5 * sc, 7.8 * sc, Math.PI * 1.02, Math.PI * 2.02);
    ctx.fill();

    const pat = Math.sin(time * 6.2) * 4 * sc;
    ctx.strokeStyle = "#e0b083";
    ctx.lineWidth = 4.2 * sc;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(kx + 6 * sc, ky - 14 * sc);
    ctx.lineTo(kx + 20 * sc, ky - 6 * sc + pat);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(kx + 4 * sc, ky - 12 * sc);
    ctx.lineTo(kx + 16 * sc, ky - 3 * sc - pat);
    ctx.stroke();

    ctx.fillStyle = "#e0b083";
    ctx.beginPath();
    ctx.arc(kx + 20 * sc, ky - 6 * sc + pat, 2.6 * sc, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(kx + 16 * sc, ky - 3 * sc - pat, 2.6 * sc, 0, TAU);
    ctx.fill();

    if (time - lastCastlePat > 1.25) {
      lastCastlePat = time;
      spawnSand(kx + 20 * sc, ky - 6 * sc, -0.4, 3);
    }
  }

  function drawTosser(x, baseY, sc, time) {
    ctx.fillStyle = "rgba(40,25,10,0.28)";
    ctx.beginPath();
    ctx.ellipse(x - 6 * sc, baseY + 8 * sc, 36 * sc, 9 * sc, 0, 0, TAU);
    ctx.fill();

    const swing = Math.sin(time * 3.4);

    // legs
    ctx.strokeStyle = "#c98a5b";
    ctx.lineWidth = 6.5 * sc;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - 5 * sc, baseY - 2 * sc);
    ctx.lineTo(x - 8 * sc, baseY + 10 * sc);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 5 * sc, baseY - 2 * sc);
    ctx.lineTo(x + 8 * sc, baseY + 10 * sc);
    ctx.stroke();

    // shorts
    ctx.fillStyle = "#0f766e";
    rr(x - 9 * sc, baseY - 14 * sc, 18 * sc, 14 * sc, 5 * sc);
    ctx.fill();

    // torso
    ctx.fillStyle = "#d9a066";
    rr(x - 8 * sc, baseY - 36 * sc, 16 * sc, 24 * sc, 6 * sc);
    ctx.fill();
    ctx.fillStyle = "#f97316";
    rr(x - 8 * sc, baseY - 34 * sc, 16 * sc, 12 * sc, 4 * sc);
    ctx.fill();

    // head
    const hy = baseY - 46 * sc;
    ctx.fillStyle = "#e0b083";
    ctx.beginPath();
    ctx.arc(x, hy, 8 * sc, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#2d1f12";
    ctx.beginPath();
    ctx.arc(x, hy - 2 * sc, 8.2 * sc, Math.PI * 1.03, Math.PI * 1.97);
    ctx.fill();

    // sunglasses
    ctx.fillStyle = "#111827";
    ctx.fillRect(x - 6 * sc, hy - 1 * sc, 5 * sc, 2.4 * sc);
    ctx.fillRect(x + 1 * sc, hy - 1 * sc, 5 * sc, 2.4 * sc);

    // resting arm
    ctx.strokeStyle = "#d9a066";
    ctx.lineWidth = 4.6 * sc;
    ctx.beginPath();
    ctx.moveTo(x - 6 * sc, baseY - 30 * sc);
    ctx.lineTo(x - 14 * sc, baseY - 18 * sc);
    ctx.stroke();

    // tossing arm
    const armLen = 20 * sc;
    const ang = -0.5 + swing * 1.05;
    const shX = x + 6 * sc;
    const shY = baseY - 30 * sc;
    const handX = shX + Math.cos(ang) * armLen;
    const handY = shY + Math.sin(ang) * armLen;
    ctx.beginPath();
    ctx.moveTo(shX, shY);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    ctx.fillStyle = "#e0b083";
    ctx.beginPath();
    ctx.arc(handX, handY, 3 * sc, 0, TAU);
    ctx.fill();

    if (swing > 0.86 && time - lastToss > 1.05) {
      lastToss = time;
      spawnSand(handX, handY, 1.8, 6);
    }
  }

  function drawBeachBall(x, y, r, time) {
    ctx.fillStyle = "rgba(40,25,10,0.22)";
    ctx.beginPath();
    ctx.ellipse(x, y + r + 3, r * 0.9, r * 0.28, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 1.6);
    const cols = ["#ef4444", "#f8fafc", "#3b82f6", "#facc15", "#f8fafc", "#22c55e"];
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, (i * Math.PI) / 3, ((i + 1) * Math.PI) / 3);
      ctx.closePath();
      ctx.fillStyle = cols[i];
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
    g.addColorStop(0, "rgba(255,255,255,0.5)");
    g.addColorStop(0.5, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(0,0,0,0.2)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawSunbather(x, y, sc, time) {
    // towel
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.05);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? "#fef3c7" : "#fb7185";
      ctx.fillRect(-72 * sc + i * 18 * sc, -16 * sc, 18 * sc, 32 * sc);
    }
    ctx.strokeStyle = "rgba(0,0,0,0.15)";
    ctx.strokeRect(-72 * sc, -16 * sc, 144 * sc, 32 * sc);
    ctx.restore();

    // umbrella
    const ux = x + 70 * sc;
    const uy = y + 6 * sc;
    const topX = ux - 8 * sc + Math.sin(time * 0.7) * 3 * sc;
    const topY = uy - 96 * sc;
    ctx.strokeStyle = "#d6c2a0";
    ctx.lineWidth = 2.6 * sc;
    ctx.beginPath();
    ctx.moveTo(ux, uy);
    ctx.lineTo(topX, topY);
    ctx.stroke();

    ctx.save();
    ctx.translate(topX, topY);
    ctx.rotate(Math.sin(time * 0.55) * 0.04);
    const R = 46 * sc;
    const segs = 8;
    for (let i = 0; i < segs; i++) {
      const a0 = Math.PI + (i / segs) * Math.PI;
      const a1 = Math.PI + ((i + 1) / segs) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, a0, a1);
      ctx.closePath();
      ctx.fillStyle = i % 2 ? "#fef3c7" : "#fb7185";
      ctx.fill();
    }
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.beginPath();
    ctx.ellipse(0, 2 * sc, R * 0.96, 7 * sc, 0, 0, Math.PI);
    ctx.fill();
    ctx.restore();

    // body
    const breath = Math.sin(time * 1.4) * 1.2 * sc;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.05);

    ctx.fillStyle = "#d9a066";
    ctx.beginPath();
    ctx.ellipse(-40 * sc, 0, 26 * sc, 6.5 * sc, 0.02, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-38 * sc, 7 * sc, 24 * sc, 5.5 * sc, 0.02, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#e0b083";
    rr(-16 * sc, -9 * sc - breath * 0.2, 34 * sc, 18 * sc + breath * 0.2, 8 * sc);
    ctx.fill();

    ctx.fillStyle = "#0d9488";
    rr(-18 * sc, -8 * sc, 14 * sc, 16 * sc, 4 * sc);
    ctx.fill();

    ctx.fillStyle = "#e0b083";
    ctx.beginPath();
    ctx.arc(24 * sc, -2 * sc, 7.5 * sc, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#3b2a1a";
    ctx.beginPath();
    ctx.arc(25 * sc, -5 * sc, 7.6 * sc, Math.PI * 1.05, Math.PI * 2.05);
    ctx.fill();

    ctx.strokeStyle = "#d9a066";
    ctx.lineWidth = 4 * sc;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(14 * sc, -6 * sc);
    ctx.quadraticCurveTo(26 * sc, -16 * sc, 20 * sc, -14 * sc);
    ctx.stroke();
    ctx.restore();
  }

  function drawPalm(x, baseY, height, lean, sc, seed, time) {
    const topX = x + lean + Math.sin(time * 0.6 + seed) * 4 * sc;
    const topY = baseY - height;

    ctx.fillStyle = "rgba(45,28,12,0.28)";
    ctx.beginPath();
    ctx.ellipse(x - height * 0.22, baseY + 6 * sc, height * 0.3, 10 * sc, -0.06, 0, TAU);
    ctx.fill();

    const segs = 16;
    ctx.lineCap = "round";
    for (let i = 0; i < segs; i++) {
      const p0 = i / segs;
      const p1 = (i + 1) / segs;
      const x0 = x + (topX - x) * Math.pow(p0, 1.7);
      const y0 = baseY + (topY - baseY) * p0;
      const x1 = x + (topX - x) * Math.pow(p1, 1.7);
      const y1 = baseY + (topY - baseY) * p1;
      ctx.strokeStyle = i % 2 ? "#6b4726" : "#825a33";
      ctx.lineWidth = (17 - p0 * 9) * sc;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255,196,130,0.22)";
      ctx.lineWidth = (4 - p0 * 2) * sc;
      ctx.beginPath();
      ctx.moveTo(x0 + 5 * sc, y0);
      ctx.lineTo(x1 + 4 * sc, y1);
      ctx.stroke();
    }

    const fronds = 10;
    for (let i = 0; i < fronds; i++) {
      const a = -Math.PI * 0.92 + (i / (fronds - 1)) * Math.PI * 1.84;
      const len = height * 0.4 * sc * (0.82 + 0.18 * Math.sin(i * 2.3 + seed));
      const sway = Math.sin(time * 1.2 + i * 0.8 + seed) * 9 * sc;
      const tx = topX + Math.cos(a) * len + sway;
      const ty = topY + Math.sin(a) * len * 0.5 + Math.abs(Math.cos(a)) * len * 0.28 + 12 * sc;
      const cx = topX + Math.cos(a) * len * 0.55 + sway * 0.4;
      const cy = topY + Math.sin(a) * len * 0.22 - 16 * sc;

      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(cx, cy, tx, ty);
      ctx.quadraticCurveTo(cx, cy + 17 * sc, topX, topY + 5 * sc);
      ctx.closePath();

      const fg = ctx.createLinearGradient(topX, topY, tx, ty);
      fg.addColorStop(0, i % 2 ? "#1f6b3a" : "#175c31");
      fg.addColorStop(0.6, "#14502b");
      fg.addColorStop(1, "#0c3a1e");
      ctx.fillStyle = fg;
      ctx.fill();

      ctx.strokeStyle = "rgba(160,230,150,0.22)";
      ctx.lineWidth = 1.2 * sc;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(cx, cy, tx, ty);
      ctx.stroke();
    }

    ctx.fillStyle = "#4a2f16";
    [[-5, 3], [4, 5], [0, -2]].forEach(([dx, dy]) => {
      ctx.beginPath();
      ctx.arc(topX + dx * sc, topY + dy * sc, 4.2 * sc, 0, TAU);
      ctx.fill();
    });
  }

  function drawBeachScene(time, groundY) {
    const sc = Math.max(0.72, Math.min(1.15, h / 900));
    drawSunbather(w * 0.72, groundY + 4 * sc, sc * 0.92, time);
    drawKidCastle(w * 0.13, groundY, sc, time);
    drawTosser(w * 0.88, groundY - 4 * sc, sc, time);
    const bx = w * 0.2 + Math.sin(time * 0.8) * 12 * sc;
    const by = groundY - 8 * sc - Math.abs(Math.sin(time * 2.1)) * 22 * sc;
    drawBeachBall(bx, by, 9 * sc, time);
  }

  // ---------- Photo Overlay Mode ----------
  function renderPhotoOverlay() {
    ctx.clearRect(0, 0, w, h);
    const gx = w * 0.8 + Math.sin(t * 0.25) * 30;
    const gy = h * 0.14 + Math.cos(t * 0.2) * 18;
    const g = ctx.createRadialGradient(gx, gy, 8, gx, gy, h * 0.7);
    g.addColorStop(0, "rgba(255,224,170,0.32)");
    g.addColorStop(0.35, "rgba(255,160,95,0.12)");
    g.addColorStop(1, "rgba(255,140,80,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 5; i++) {
      const ang = 2.15 + i * 0.07 + Math.sin(t * 0.2 + i) * 0.02;
      const len = h * 0.9;
      const x2 = gx + Math.cos(ang) * len;
      const y2 = gy + Math.sin(ang) * len;
      const grad = ctx.createLinearGradient(gx, gy, x2, y2);
      grad.addColorStop(0, "rgba(255,225,180,0.14)");
      grad.addColorStop(1, "rgba(255,225,180,0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 18 + i * 8;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();

    motes.forEach(m => {
      if (!reduced) {
        m.x += m.vx;
        m.y += m.vy + Math.sin(t * 0.6 + m.phase) * 0.00008;
        if (m.x > 1.05) m.x = -0.05;
        if (m.x < -0.05) m.x = 1.05;
        if (m.y > 1.05) m.y = -0.05;
        if (m.y < -0.05) m.y = 1.05;
      }
      const px = m.x * w;
      const py = m.y * h;
      const a = (0.25 + 0.35 * Math.sin(t * 1.2 + m.phase)) * m.a;
      const rad = m.r * (1 + 0.25 * Math.sin(t * 2 + m.phase));
      const mg = ctx.createRadialGradient(px, py, 0, px, py, rad * 3);
      mg.addColorStop(0, `rgba(255,240,205,${Math.max(0, a)})`);
      mg.addColorStop(0.4, `rgba(255,200,140,${Math.max(0, a * 0.35)})`);
      mg.addColorStop(1, "rgba(255,200,140,0)");
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(px, py, rad * 3, 0, TAU);
      ctx.fill();
    });

    for (let i = 0; i < 3; i++) {
      const y = h * (0.72 + i * 0.09) + Math.sin(t * 1.1 + i) * 5;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 24) {
        const yy = y + Math.sin(x * 0.012 + t * 1.4 + i * 1.7) * 6;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.strokeStyle = `rgba(255,250,235,${0.05 - i * 0.012})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.85);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.38)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  // ---------- Main Render ----------
  function render() {
    if (photoActive) {
      renderPhotoOverlay();
      return;
    }

    const horizonY = h * 0.44;
    const shoreBaseY = h * 0.74;
    const sunX = w * 0.72;
    const sunY = h * 0.27;

    // Sky
    if (skyCanvas) {
      ctx.drawImage(skyCanvas, 0, 0, w, h * 0.62);
    } else {
      ctx.fillStyle = "#12304a";
      ctx.fillRect(0, 0, w, h);
    }

    // Tiled moving clouds
    if (cloudCanvas) {
      const cH = h * 0.45;
      let ox = ((t * 6 + pointer.x * 14) % w + w) % w;
      ctx.drawImage(cloudCanvas, ox, 0, w, cloudCanvas.height, 0, 0, w, cH);
    }

    drawGulls(t);

    // Ocean fill to dynamic water edge
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(w, horizonY);
    ctx.lineTo(w, waterEdgeY(w, t, shoreBaseY));
    for (let x = w; x >= 0; x -= 18) {
      ctx.lineTo(x, waterEdgeY(x, t, shoreBaseY));
    }
    ctx.closePath();

    const wg = ctx.createLinearGradient(0, horizonY, 0, shoreBaseY + 15);
    wg.addColorStop(0, "#0a4763");
    wg.addColorStop(0.3, "#0e7694");
    wg.addColorStop(0.65, "#25aebd");
    wg.addColorStop(1, "#78e0d4");
    ctx.fillStyle = wg;
    ctx.fill();

    // Perspective wave rows
    for (let i = 0; i < 16; i++) {
      const p = i / 15;
      const baseY = horizonY + Math.pow(p, 1.55) * (shoreBaseY - horizonY);
      const amp = 1.2 + p * 7;
      const wavelength = 35 + p * 160;
      const speed = 0.5 + p * 1.4;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 14) {
        const y = baseY + Math.sin((x / wavelength) * TAU + t * speed + i * 1.3) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(255,255,255,${0.04 + p * 0.16})`;
      ctx.lineWidth = 0.8 + p * 1.8;
      ctx.stroke();
    }

    // Sun glitter path
    glitter.forEach(gl => {
      const p = gl.p;
      const baseY = horizonY + Math.pow(p, 1.55) * (shoreBaseY - horizonY);
      const spread = 12 + p * 125;
      const gx = sunX + gl.off * spread + Math.sin(t * 1.3 + gl.phase) * 8;
      const gw = gl.w * (0.4 + p * 1.1) * (0.7 + 0.3 * Math.sin(t * gl.speed + gl.phase));
      const alpha = Math.max(0, Math.sin(t * gl.speed + gl.phase)) * (0.12 + p * 0.42);
      ctx.fillStyle = `rgba(255,240,205,${alpha})`;
      ctx.beginPath();
      ctx.ellipse(gx, baseY + Math.sin(gl.phase) * 2, Math.max(1, gw), 1.6 + p * 1.4, 0, 0, TAU);
      ctx.fill();
    });

    // Swimmers + splash updates
    drawSwimmers(t, horizonY, shoreBaseY);
    for (let i = splashes.length - 1; i >= 0; i--) {
      const p = splashes[i];
      p.vy += 0.07;
      p.x += p.vx;
      p.y += p.vy;
      p.life++;
      if (p.life >= p.max) {
        splashes.splice(i, 1);
        continue;
      }
      const alpha = 1 - p.life / p.max;
      ctx.fillStyle = `rgba(255,255,255,${alpha * 0.9})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
    }

    // Wet sand band
    ctx.beginPath();
    ctx.moveTo(0, waterEdgeY(0, t, shoreBaseY) - 2);
    for (let x = 0; x <= w; x += 18) {
      ctx.lineTo(x, waterEdgeY(x, t, shoreBaseY) - 2);
    }
    ctx.lineTo(w, shoreBaseY + 58);
    ctx.lineTo(0, shoreBaseY + 58);
    ctx.closePath();

    const wsg = ctx.createLinearGradient(0, shoreBaseY - 15, 0, shoreBaseY + 58);
    wsg.addColorStop(0, "rgba(142,112,78,0.9)");
    wsg.addColorStop(0.5, "rgba(196,162,116,0.94)");
    wsg.addColorStop(1, "rgba(216,184,138,0.96)");
    ctx.fillStyle = wsg;
    ctx.fill();

    // Sun reflection on wet sand
    const rg = ctx.createRadialGradient(sunX, shoreBaseY + 18, 2, sunX, shoreBaseY + 18, 130);
    rg.addColorStop(0, "rgba(255,236,190,0.4)");
    rg.addColorStop(1, "rgba(255,236,190,0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.ellipse(sunX, shoreBaseY + 18, 130, 20, 0, 0, TAU);
    ctx.fill();

    // Foam shoreline
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let x = 0; x <= w; x += 10) {
      const y = waterEdgeY(x, t, shoreBaseY);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 16;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 4.2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const y = waterEdgeY(x, t, shoreBaseY) + 10 + Math.sin(t * 1.8 + x * 0.02) * 4;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Dry sand
    const dryTop = shoreBaseY + 38;
    const dg = ctx.createLinearGradient(0, dryTop, 0, h);
    dg.addColorStop(0, "rgba(233,201,150,0)");
    dg.addColorStop(0.06, "rgba(233,201,150,1)");
    dg.addColorStop(0.5, "#e1bd85");
    dg.addColorStop(1, "#c99a5d");
    ctx.fillStyle = dg;
    ctx.fillRect(0, dryTop, w, h - dryTop);

    if (sandPattern) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = sandPattern;
      ctx.fillRect(0, dryTop + 6, w, h - dryTop - 6);
      ctx.restore();
    }

    // Sand ripples
    ctx.save();
    for (let i = 0; i < 16; i++) {
      const ry = dryTop + 30 + ((i * 37) % Math.max(40, h - dryTop - 20));
      const rx = (i * 131) % w;
      ctx.strokeStyle = i % 2 ? "rgba(120,85,45,0.12)" : "rgba(255,240,200,0.16)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rx - 50, ry);
      ctx.quadraticCurveTo(rx, ry - 6, rx + 50, ry);
      ctx.stroke();
    }
    ctx.restore();

    // Palms
    const palmScale = Math.max(0.75, Math.min(1.15, h / 900));
    const palmBaseY = h * 0.86;
    drawPalm(w * 0.045, palmBaseY, h * 0.42, h * 0.08, palmScale, 0.4, t);
    drawPalm(w * 0.955, palmBaseY, h * 0.38, -h * 0.07, palmScale, 2.1, t);

    // Beach people & play
    const groundY = h * 0.885;
    drawBeachScene(t, groundY);

    // Sand puff particles
    for (let i = sandPuffs.length - 1; i >= 0; i--) {
      const p = sandPuffs[i];
      p.vy += 0.09;
      p.x += p.vx;
      p.y += p.vy;
      p.life++;
      if (p.life >= p.max) {
        sandPuffs.splice(i, 1);
        continue;
      }
      const alpha = 1 - p.life / p.max;
      ctx.fillStyle = `rgba(232,200,150,${alpha * 0.85})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
    }

    // Subtle lens flare
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (let k = 1; k <= 3; k++) {
      const fx = sunX + (w / 2 - sunX) * k * 0.32;
      const fy = sunY + (h / 2 - sunY) * k * 0.32;
      const fr = 14 + k * 22;
      const fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr);
      fg.addColorStop(0, "rgba(255,230,180,0.08)");
      fg.addColorStop(1, "rgba(255,230,180,0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Vignette
    const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.32, w / 2, h / 2, h * 0.9);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.3)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  function loop() {
    if (!reduced) t += 0.016;
    render();
    if (!reduced) raf = requestAnimationFrame(loop);
  }

  // Photo panel logic
  function setPhotoSource(src) {
    if (!src) {
      photoActive = false;
      photoEl.style.opacity = "0";
      photoEl.removeAttribute("src");
      photoEl.style.transform = "";
      if (reduced) render();
      return;
    }
    photoEl.onload = () => {
      photoActive = true;
      photoEl.style.opacity = "1";
      photoEl.style.transform = `translate(${-pointer.x * 10}px, ${-pointer.y * 8}px) scale(1.04)`;
      if (reduced) render();
    };
    photoEl.onerror = () => {
      alert("Could not load that image URL. Try a direct image link or upload a file.");
    };
    photoEl.src = src;
  }

  if (photoFab && photoPanel) {
    photoFab.addEventListener("click", () => {
      photoPanel.classList.toggle("open");
    });

    if (applyPhotoUrlBtn && photoUrlInput) {
      applyPhotoUrlBtn.addEventListener("click", () => {
        const url = photoUrlInput.value.trim();
        if (url) setPhotoSource(url);
      });

      photoUrlInput.addEventListener("keydown", e => {
        if (e.key === "Enter") {
          e.preventDefault();
          const url = photoUrlInput.value.trim();
          if (url) setPhotoSource(url);
        }
      });
    }

    if (photoFileInput) {
      photoFileInput.addEventListener("change", e => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          setPhotoSource(String(reader.result));
          photoFileInput.value = "";
        };
        reader.readAsDataURL(file);
      });
    }

    if (clearPhotoBtn) {
      clearPhotoBtn.addEventListener("click", () => {
        setPhotoSource(null);
        if (photoUrlInput) photoUrlInput.value = "";
      });
    }
  }

  window.addEventListener("pointermove", e => {
    pointer.x = (e.clientX / window.innerWidth - 0.5) * 2;
    pointer.y = (e.clientY / window.innerHeight - 0.5) * 2;
    if (photoActive && photoEl) {
      photoEl.style.transform = `translate(${-pointer.x * 10}px, ${-pointer.y * 8}px) scale(1.04)`;
    }
  });

  window.addEventListener("resize", () => {
    resize();
    if (reduced) render();
  });

  resize();
  loop();
})();
