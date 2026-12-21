// Gan River Mail Run — an original chase-view flight game.
// Fly the mail plane down a winding river valley at dusk: thread ten golden
// rings, mind fuel and airspeed, dodge birds and gust fronts, then put her
// down gently on the lakeside strip before the tank runs dry.
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = parseInt(params.get('seed') || '7', 10);

function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COURSE = 9000;
const RING_COUNT = 10;
const SORTIES = [
  { name: 'Sortie 1 · Dusk Post', wind: 0.4, birds: 6, fuel: 100, ringR: 26 },
  { name: 'Sortie 2 · Gust Front', wind: 1.1, birds: 10, fuel: 88, ringR: 22 },
  { name: 'Sortie 3 · Night Mail', wind: 1.7, birds: 14, fuel: 78, ringR: 19 },
];

let W = 1280, H = 720;
function resize() {
  W = canvas.width = Math.floor(innerWidth * devicePixelRatio);
  H = canvas.height = Math.floor(innerHeight * devicePixelRatio);
}
addEventListener('resize', resize);
resize();

function centreX(z) { return Math.sin(z * 0.00055) * 130 + Math.sin(z * 0.0017 + 1.3) * 45; }
function groundY(x, z) {
  const d = Math.abs(x - centreX(z));
  return Math.max(0, d - 120) * 0.55 + Math.sin(z * 0.004 + x * 0.01) * 6 * Math.min(1, d / 200);
}

function makeWorld(sortieIdx) {
  const rng = mulberry(SEED * 1000 + sortieIdx * 77 + 13);
  const cfg = SORTIES[sortieIdx];
  const names = ['Harbour Gate', 'Reed Bend', 'Pagoda Turn', 'Ferry Crossing', 'Pine Ridge',
    'Crane Flats', 'Cliff Notch', 'Lantern Reach', 'Ember Bluff', 'Final Approach'];
  const rings = [];
  for (let i = 0; i < RING_COUNT; i++) {
    const z = 700 + i * ((COURSE - 1600) / (RING_COUNT - 1));
    rings.push({ z, x: centreX(z) + (rng() - 0.5) * 90, y: 55 + rng() * 55,
      r: cfg.ringR, hit: false, missed: false, name: names[i] });
  }
  const birds = [];
  for (let i = 0; i < cfg.birds; i++) {
    birds.push({ z: 900 + rng() * (COURSE - 1800), x: (rng() - 0.5) * 220,
      y: 45 + rng() * 70, phase: rng() * 6.28, hit: false });
  }
  const trees = [];
  for (let i = 0; i < 260; i++) {
    const z = rng() * COURSE, side = rng() < 0.5 ? -1 : 1;
    trees.push({ z, x: centreX(z) + side * (70 + rng() * 260), s: 0.7 + rng() * 0.9 });
  }
  return { cfg, rings, birds, trees, sortieIdx };
}

function freshState(sortieIdx) {
  const world = makeWorld(sortieIdx);
  return { world, mode: 'title', t: 0, x: centreX(0), y: 85, z: 0, vx: 0, vy: 0,
    speed: 52, throttle: 0.62, bank: 0, pitch: 0, fuel: world.cfg.fuel,
    hull: 100, score: 0, ringsHit: 0, message: '', messageT: 0, shake: 0, result: null, prop: 0 };
}

let S = freshState(0);
const keys = {};
addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault();
  if (S.mode === 'title' && (e.key === 'Enter' || e.key === ' ')) startFlight();
  else if (S.mode === 'over' && (e.key.toLowerCase() === 'r' || e.key === 'Enter')) {
    const next = S.result && S.result.landed ? Math.min(2, S.world.sortieIdx + 1) : S.world.sortieIdx;
    S = freshState(next); startFlight();
  }
  if (e.key >= '1' && e.key <= '3' && S.mode !== 'play') S = freshState(+e.key - 1);
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

let mouse = null;
canvas.addEventListener('pointermove', (e) => { mouse = { x: e.clientX / innerWidth, y: e.clientY / innerHeight }; });
canvas.addEventListener('pointerdown', () => { if (S.mode === 'title') startFlight(); });

let audio = null;
function beep(freq, dur, type, gain) {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(gain || 0.08, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch (e) { /* sound optional */ }
}

function startFlight() {
  S.mode = 'play'; S.t = 0;
  S.message = S.world.cfg.name + ' — thread the rings, then land on the strip';
  S.messageT = 4;
  statusEl.textContent = 'Flight started. ' + S.world.cfg.name;
  beep(392, 0.25, 'triangle', 0.06);
}
function say(msg, secs) { S.message = msg; S.messageT = secs || 2.6; }

function endFlight(landed, why) {
  S.mode = 'over';
  const fuelBonus = landed ? Math.round(S.fuel * 4) : 0;
  const hullBonus = landed ? Math.round(S.hull * 2) : 0;
  S.result = { landed, why, fuelBonus, hullBonus, total: S.score + fuelBonus + hullBonus };
  statusEl.textContent = why;
  beep(landed ? 659 : 147, 0.6, landed ? 'triangle' : 'sawtooth', 0.07);
}

function step(dt) {
  if (S.mode !== 'play') { S.prop += dt * 6; return; }
  S.t += dt; S.prop += dt * (10 + S.throttle * 40);
  const cfg = S.world.cfg;
  let rollIn = (keys['arrowright'] || keys['d'] ? 1 : 0) - (keys['arrowleft'] || keys['a'] ? 1 : 0);
  let pitchIn = (keys['arrowup'] || keys['w'] ? 1 : 0) - (keys['arrowdown'] || keys['s'] ? 1 : 0);
  if (mouse && rollIn === 0) rollIn = Math.max(-1, Math.min(1, (mouse.x - 0.5) * 2.4));
  if (mouse && pitchIn === 0) pitchIn = Math.max(-1, Math.min(1, (0.45 - mouse.y) * 2.2));
  if (keys['shift']) S.throttle = Math.min(1, S.throttle + dt * 0.55);
  if (keys['control'] || keys['c']) S.throttle = Math.max(0, S.throttle - dt * 0.55);

  const targetSpeed = 26 + S.throttle * 62 - Math.max(0, S.vy) * 0.35;
  S.speed += (targetSpeed - S.speed) * Math.min(1, dt * 0.8);
  S.bank += (rollIn * 0.85 - S.bank) * Math.min(1, dt * 5);
  S.pitch += (pitchIn * 0.5 - S.pitch) * Math.min(1, dt * 4);
  const gust = Math.sin(S.t * 0.7 + S.z * 0.002) * cfg.wind * 6;
  S.vx = S.bank * 46 + gust;
  S.vy = S.pitch * 30 - (S.speed < 34 ? (34 - S.speed) * 0.55 : 0);
  S.x += S.vx * dt; S.y += S.vy * dt; S.z += S.speed * dt;
  S.fuel -= dt * (0.55 + S.throttle * 1.15);
  if (S.messageT > 0) S.messageT -= dt;
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 2.2);

  const gy = groundY(S.x, S.z);
  const onStrip = S.z > COURSE - 520 && Math.abs(S.x - centreX(COURSE)) < 26;

  for (const ring of S.world.rings) {
    if (ring.hit || ring.missed) continue;
    if (S.z >= ring.z) {
      const d = Math.hypot(S.x - ring.x, S.y - ring.y);
      if (d <= ring.r) {
        ring.hit = true; S.ringsHit += 1;
        const centre = d <= ring.r / 3;
        const pts = 250 + (centre ? 150 : 0) + S.world.sortieIdx * 50;
        S.score += pts;
        say((centre ? 'Dead centre! ' : '') + ring.name + ' +' + pts, 2.2);
        beep(centre ? 880 : 660, 0.3, 'sine', 0.08);
      } else { ring.missed = true; say('Missed ' + ring.name, 1.8); beep(220, 0.25, 'sine', 0.05); }
    }
  }
  for (const b of S.world.birds) {
    if (b.hit) continue;
    const bx = b.x + Math.sin(S.t * 1.3 + b.phase) * 14;
    if (Math.abs(S.z - b.z) < 6 && Math.hypot(S.x - bx, S.y - b.y) < 9) {
      b.hit = true; S.hull -= 14; S.shake = 1; S.speed *= 0.82;
      say('Bird strike! Hull ' + Math.max(0, Math.round(S.hull)) + '%', 2.4);
      beep(110, 0.4, 'sawtooth', 0.09);
    }
  }

  if (S.fuel <= 0) { S.fuel = 0; S.throttle = 0; if (S.speed < 30) return endFlight(false, 'Out of fuel over the valley. The mail gets wet.'); }
  if (S.hull <= 0) return endFlight(false, 'Hull gave out. She settles into the reeds.');
  if (S.y <= gy + 2.5) {
    if (onStrip && S.speed < 46 && Math.abs(S.vy) < 9 && Math.abs(S.bank) < 0.45) {
      S.y = gy + 2.5;
      return endFlight(true, 'Touchdown on the lakeside strip. Mail delivered.');
    }
    if (onStrip) return endFlight(false, 'Too hot and heavy — she bounces off the strip into the shallows.');
    return endFlight(false, 'Clipped the hillside. The valley keeps the mail tonight.');
  }
  if (S.z > COURSE + 260) return endFlight(false, 'Overshot the strip and ran out of valley.');
  S.y = Math.min(S.y, 240);
}

function project(x, y, z) {
  const dz = z - S.z;
  if (dz < 4) return null;
  const f = (H * 0.92) / dz;
  return { sx: W / 2 + (x - S.x * 0.82) * f, sy: H * 0.52 - (y - (S.y + 13)) * f, f, dz };
}

function drawSky() {
  const night = S.world.sortieIdx === 2;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  if (night) { g.addColorStop(0, '#0b1026'); g.addColorStop(0.55, '#1d2a4a'); g.addColorStop(1, '#3a3f5e'); }
  else { g.addColorStop(0, '#2e4a7a'); g.addColorStop(0.45, '#c96f4a'); g.addColorStop(0.72, '#f2a65a'); g.addColorStop(1, '#f7d08a'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const sunX = W * 0.72 - S.bank * W * 0.04, sunY = H * (night ? 0.16 : 0.34);
  const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, H * 0.34);
  sg.addColorStop(0, night ? 'rgba(230,238,255,0.95)' : 'rgba(255,236,190,1)');
  sg.addColorStop(0.12, night ? 'rgba(190,205,255,0.35)' : 'rgba(255,190,110,0.55)');
  sg.addColorStop(1, 'rgba(255,180,100,0)');
  ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
  ctx.beginPath(); ctx.arc(sunX, sunY, H * (night ? 0.035 : 0.045), 0, 6.29);
  ctx.fillStyle = night ? '#e8eeff' : '#fff3cf'; ctx.fill();
  ctx.fillStyle = night ? 'rgba(160,175,220,0.16)' : 'rgba(255,225,200,0.35)';
  for (let i = 0; i < 9; i++) {
    const cx = ((i * 373 + 120 - S.z * 0.12) % (W + 400) + W + 400) % (W + 400) - 200;
    ctx.beginPath();
    ctx.ellipse(cx, H * (0.08 + (i % 4) * 0.07), 90 + (i % 3) * 46, 13 + (i % 3) * 5, 0, 0, 6.29); ctx.fill();
  }
  if (night) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    const rng = mulberry(42);
    for (let i = 0; i < 130; i++) ctx.fillRect(rng() * W, rng() * H * 0.5, 2, 2);
  }
}

function drawTerrain() {
  const night = S.world.sortieIdx === 2;
  const mix = (c1, c2, shade) => {
    const p = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    const A = p(c1), B = p(c2);
    return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * shade)).join(',')})`;
  };
  const stepZ = 60, far = 2600;
  for (let dz = far; dz > 0; dz -= stepZ) {
    const z0 = S.z + dz, z1 = S.z + dz - stepZ, shade = 1 - dz / far;
    const xs = [-900, -560, -340, -190, -110, 110, 190, 340, 560, 900];
    for (let i = 0; i < xs.length - 1; i++) {
      const xa = xs[i], xb = xs[i + 1];
      if (xa === -110) continue; // river ribbon drawn below
      const mid = (xa + xb) / 2, ad = Math.abs(mid);
      const col = ad > 420 ? mix(night ? '#16203c' : '#7a5a52', night ? '#22355c' : '#4a6b4f', shade)
        : ad > 240 ? mix(night ? '#1b2c47' : '#a06a4e', night ? '#2c4a3a' : '#557f4c', shade)
        : mix(night ? '#20344f' : '#b57a52', night ? '#33543e' : '#6b9a58', shade);
      const a1 = project(centreX(z0) + xa, groundY(centreX(z0) + xa, z0), z0);
      const a2 = project(centreX(z0) + xb, groundY(centreX(z0) + xb, z0), z0);
      const b2 = project(centreX(z1) + xb, groundY(centreX(z1) + xb, z1), z1);
      const b1 = project(centreX(z1) + xa, groundY(centreX(z1) + xa, z1), z1);
      if (!a1 || !a2 || !b1 || !b2) continue;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(a1.sx, a1.sy); ctx.lineTo(a2.sx, a2.sy);
      ctx.lineTo(b2.sx, b2.sy); ctx.lineTo(b1.sx, b1.sy); ctx.closePath(); ctx.fill();
    }
    const r0a = project(centreX(z0) - 62, 0, z0), r0b = project(centreX(z0) + 62, 0, z0);
    const r1a = project(centreX(z1) - 62, 0, z1), r1b = project(centreX(z1) + 62, 0, z1);
    if (r0a && r1a) {
      ctx.fillStyle = mix(night ? '#274b73' : '#e8a06a', night ? '#1d3a5f' : '#3f7ea6', shade);
      ctx.beginPath(); ctx.moveTo(r0a.sx, r0a.sy); ctx.lineTo(r0b.sx, r0b.sy);
      ctx.lineTo(r1b.sx, r1b.sy); ctx.lineTo(r1a.sx, r1a.sy); ctx.closePath(); ctx.fill();
    }
  }
  const stripX = centreX(COURSE);
  const sA = project(stripX - 17, 1, COURSE - 520), sB = project(stripX + 17, 1, COURSE - 520);
  const sC = project(stripX + 17, 1, COURSE + 60), sD = project(stripX - 17, 1, COURSE + 60);
  if (sA && sC) {
    ctx.fillStyle = '#3c4148';
    ctx.beginPath(); ctx.moveTo(sA.sx, sA.sy); ctx.lineTo(sB.sx, sB.sy);
    ctx.lineTo(sC.sx, sC.sy); ctx.lineTo(sD.sx, sD.sy); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,200,0.9)'; ctx.lineWidth = Math.max(1, sA.f * 0.7);
    for (let i = 0; i < 7; i++) {
      const zz = COURSE - 480 + i * 78;
      const p1 = project(stripX, 1.2, zz), p2 = project(stripX, 1.2, zz + 34);
      if (p1 && p2) { ctx.beginPath(); ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy); ctx.stroke(); }
    }
    for (const dx of [-20, 20]) for (let i = 0; i < 5; i++) {
      const p = project(stripX + dx, 3, COURSE - 500 + i * 130);
      if (p) { ctx.beginPath(); ctx.arc(p.sx, p.sy, Math.max(1.6, p.f * 1.1), 0, 6.29); ctx.fillStyle = '#ffd98a'; ctx.fill(); }
    }
  }
  for (const t of S.world.trees) {
    const dz = t.z - S.z;
    if (dz < 30 || dz > 1500) continue;
    const p = project(t.x, groundY(t.x, t.z), t.z);
    if (!p) continue;
    const h = 13 * t.s * p.f;
    ctx.fillStyle = night ? '#14263a' : '#2e5d3a';
    ctx.beginPath(); ctx.moveTo(p.sx, p.sy - h);
    ctx.lineTo(p.sx - h * 0.32, p.sy); ctx.lineTo(p.sx + h * 0.32, p.sy);
    ctx.closePath(); ctx.fill();
  }
}

function drawRingsAndBirds() {
  const next = S.world.rings.find((q) => !q.hit && !q.missed);
  for (const ring of [...S.world.rings].sort((a, b) => b.z - a.z)) {
    const dz = ring.z - S.z;
    if (dz < 6 || dz > 2400) continue;
    const p = project(ring.x, ring.y, ring.z);
    if (!p) continue;
    const r = ring.r * p.f, isNext = next === ring;
    ctx.lineWidth = Math.max(2, r * 0.09);
    ctx.strokeStyle = ring.hit ? 'rgba(120,255,170,0.85)' : ring.missed ? 'rgba(150,150,160,0.4)'
      : isNext ? '#ffd34d' : 'rgba(255,190,90,0.75)';
    if (isNext) { ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 18; }
    ctx.beginPath(); ctx.arc(p.sx, p.sy, r, 0, 6.29); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(p.sx, p.sy, r * 0.34, 0, 6.29);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = Math.max(1, r * 0.03); ctx.stroke();
    if (isNext && dz < 900) {
      ctx.font = `600 ${Math.max(13, H * 0.02)}px system-ui, sans-serif`;
      const label = ring.name + ' · ' + Math.round(dz) + ' m';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(20,16,8,0.55)';
      ctx.fillRect(p.sx - tw / 2 - 8, p.sy - r - H * 0.045, tw + 16, H * 0.032);
      ctx.fillStyle = '#ffe9b0'; ctx.textAlign = 'center';
      ctx.fillText(label, p.sx, p.sy - r - H * 0.045 + H * 0.023);
      ctx.textAlign = 'left';
    }
  }
  for (const b of S.world.birds) {
    const dz = b.z - S.z;
    if (dz < 8 || dz > 900 || b.hit) continue;
    const bx = b.x + Math.sin(S.t * 1.3 + b.phase) * 14;
    const p = project(bx, b.y + Math.sin(S.t * 2.1 + b.phase) * 3, b.z);
    if (!p) continue;
    const s = Math.max(3, 4.5 * p.f), flap = Math.sin(S.t * 9 + b.phase) * s * 0.55;
    ctx.strokeStyle = 'rgba(30,28,40,0.9)'; ctx.lineWidth = Math.max(1.4, s * 0.16);
    ctx.beginPath();
    ctx.moveTo(p.sx - s, p.sy - flap); ctx.quadraticCurveTo(p.sx - s * 0.3, p.sy + s * 0.2, p.sx, p.sy);
    ctx.quadraticCurveTo(p.sx + s * 0.3, p.sy + s * 0.2, p.sx + s, p.sy - flap);
    ctx.stroke();
  }
}

function drawPlane() {
  const cx = W / 2 + S.bank * W * 0.05 + (S.shake ? (Math.random() - 0.5) * S.shake * 14 : 0);
  const cy = H * 0.66 - S.pitch * H * 0.05 + (S.shake ? (Math.random() - 0.5) * S.shake * 10 : 0);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-S.bank * 0.55); ctx.scale(H / 720, H / 720);
  const body = '#b8433a', cream = '#f3e3c2', dark = '#5e2622';
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.moveTo(-6, 26); ctx.lineTo(-64, 44); ctx.lineTo(-58, 58); ctx.lineTo(0, 44); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(6, 26); ctx.lineTo(64, 44); ctx.lineTo(58, 58); ctx.lineTo(0, 44); ctx.closePath(); ctx.fill();
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.moveTo(-4, 30); ctx.lineTo(0, -34); ctx.lineTo(10, 30); ctx.closePath(); ctx.fill();
  const wingGrad = ctx.createLinearGradient(-190, 0, 190, 0);
  wingGrad.addColorStop(0, '#8f322b'); wingGrad.addColorStop(0.5, body); wingGrad.addColorStop(1, '#8f322b');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-196, 6); ctx.quadraticCurveTo(-90, -16, -14, -8);
  ctx.lineTo(14, -8); ctx.quadraticCurveTo(90, -16, 196, 6);
  ctx.lineTo(188, 20); ctx.quadraticCurveTo(80, 6, 0, 10);
  ctx.quadraticCurveTo(-80, 6, -188, 20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = cream; ctx.fillRect(-196, 4, 26, 12); ctx.fillRect(170, 4, 26, 12);
  const fus = ctx.createLinearGradient(0, -30, 0, 60);
  fus.addColorStop(0, '#d65a4c'); fus.addColorStop(0.55, body); fus.addColorStop(1, dark);
  ctx.fillStyle = fus;
  ctx.beginPath(); ctx.moveTo(0, -58);
  ctx.quadraticCurveTo(24, -40, 22, 6); ctx.quadraticCurveTo(20, 44, 8, 62);
  ctx.lineTo(-8, 62); ctx.quadraticCurveTo(-20, 44, -22, 6);
  ctx.quadraticCurveTo(-24, -40, 0, -58); ctx.closePath(); ctx.fill();
  ctx.fillStyle = cream; ctx.fillRect(-21, 18, 42, 7);
  const can = ctx.createLinearGradient(0, -44, 0, -6);
  can.addColorStop(0, 'rgba(190,230,255,0.95)'); can.addColorStop(1, 'rgba(70,110,150,0.9)');
  ctx.fillStyle = can;
  ctx.beginPath(); ctx.ellipse(0, -24, 13, 21, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath(); ctx.ellipse(-4, -32, 4, 9, -0.4, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#c9a86a';
  ctx.beginPath(); ctx.ellipse(-30, 26, 12, 9, 0.3, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(30, 26, 12, 9, -0.3, 0, 6.29); ctx.fill();
  ctx.save(); ctx.translate(0, -60);
  ctx.fillStyle = 'rgba(240,240,245,0.20)';
  ctx.beginPath(); ctx.ellipse(0, 0, 52, 7, S.prop % 3.14, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 0, 52, 7, (S.prop + 1.57) % 3.14, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#2c2c34'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, 6.29); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ff5544'; ctx.beginPath(); ctx.arc(-194, 12, 4, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#44ff88'; ctx.beginPath(); ctx.arc(194, 12, 4, 0, 6.29); ctx.fill();
  if (Math.sin(S.t * 6) > 0) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 60, 3.4, 0, 6.29); ctx.fill(); }
  ctx.restore();
}

function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(12,16,28,0.62)';
  ctx.strokeStyle = 'rgba(255,211,77,0.35)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
}

function drawHUD() {
  const u = H / 720;
  const alt = Math.max(0, Math.round(S.y - groundY(S.x, S.z)));
  const spd = Math.round(S.speed * 3.6);
  const hdg = Math.round(((Math.atan2(S.vx, S.speed) * 180 / Math.PI) + 90 + 360) % 360);
  ctx.textAlign = 'left';
  panel(22 * u, 20 * u, 272 * u, 118 * u);
  ctx.font = `700 ${15 * u}px system-ui, sans-serif`; ctx.fillStyle = '#ffd34d';
  ctx.fillText('GAN RIVER MAIL RUN', 38 * u, 46 * u);
  ctx.font = `600 ${21 * u}px ui-monospace, monospace`; ctx.fillStyle = '#f5f7ff';
  ctx.fillText('ALT ' + String(alt).padStart(3, '0') + ' m', 38 * u, 78 * u);
  ctx.fillText('SPD ' + spd + ' km/h', 38 * u, 104 * u);
  ctx.fillText('HDG ' + String(hdg).padStart(3, '0') + '°', 168 * u, 78 * u);
  ctx.fillStyle = S.speed < 36 ? '#ff7a6b' : '#9fe8b1';
  ctx.font = `600 ${14 * u}px system-ui, sans-serif`;
  if (S.speed < 36) ctx.fillText('STALL!', 168 * u, 104 * u);
  panel(W - 274 * u, 20 * u, 252 * u, 118 * u);
  ctx.fillStyle = '#ffd34d'; ctx.font = `700 ${15 * u}px system-ui, sans-serif`;
  ctx.fillText(S.world.cfg.name.toUpperCase(), W - 258 * u, 46 * u);
  ctx.fillStyle = '#f5f7ff'; ctx.font = `600 ${20 * u}px ui-monospace, monospace`;
  ctx.fillText('SCORE ' + S.score, W - 258 * u, 76 * u);
  ctx.font = `600 ${15 * u}px system-ui, sans-serif`;
  ctx.fillText('Rings ' + S.ringsHit + ' / ' + RING_COUNT, W - 258 * u, 100 * u);
  ctx.fillText('Strip ' + Math.max(0, Math.round(COURSE - S.z)) + ' m', W - 140 * u, 100 * u);
  const bar = (x, y, w, frac, col, label) => {
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(x, y, w, 9 * u);
    ctx.fillStyle = col; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), 9 * u);
    ctx.fillStyle = '#dfe6ff'; ctx.font = `600 ${11 * u}px system-ui, sans-serif`;
    ctx.fillText(label, x, y - 4 * u);
  };
  bar(W - 258 * u, 126 * u, 104 * u, S.fuel / 100, S.fuel < 22 ? '#ff7a6b' : '#ffb347', 'FUEL');
  bar(W - 140 * u, 126 * u, 104 * u, S.hull / 100, S.hull < 35 ? '#ff7a6b' : '#7dd87d', 'HULL');
  panel(22 * u, H - 92 * u, 190 * u, 68 * u);
  ctx.fillStyle = '#dfe6ff'; ctx.font = `600 ${12 * u}px system-ui, sans-serif`;
  ctx.fillText('THROTTLE  Shift / Ctrl', 36 * u, H - 66 * u);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(36 * u, H - 56 * u, 162 * u, 12 * u);
  ctx.fillStyle = '#ffd34d'; ctx.fillRect(36 * u, H - 56 * u, 162 * u * S.throttle, 12 * u);
  ctx.fillStyle = 'rgba(223,230,255,0.85)'; ctx.font = `500 ${13 * u}px system-ui, sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText('Arrows / WASD steer · mouse nudges', W - 26 * u, H - 34 * u);
  ctx.textAlign = 'left';
  if (S.message && S.messageT > 0) {
    ctx.font = `700 ${Math.max(18, H * 0.03)}px system-ui, sans-serif`;
    const tw = ctx.measureText(S.message).width;
    ctx.fillStyle = 'rgba(12,16,28,0.66)';
    ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2 - 18, H * 0.13, tw + 36, H * 0.052, 12); ctx.fill();
    ctx.fillStyle = '#ffe9b0'; ctx.textAlign = 'center';
    ctx.fillText(S.message, W / 2, H * 0.13 + H * 0.036);
    ctx.textAlign = 'left';
  }
}

function drawScene() { drawSky(); drawTerrain(); drawRingsAndBirds(); drawPlane(); drawHUD(); }

function drawTitle() {
  drawScene();
  ctx.fillStyle = 'rgba(8,10,20,0.42)'; ctx.fillRect(0, 0, W, H);
  const u = H / 720;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd34d'; ctx.font = `800 ${64 * u}px Georgia, serif`;
  ctx.fillText('GAN RIVER MAIL RUN', W / 2, H * 0.3);
  ctx.fillStyle = '#f5f7ff'; ctx.font = `500 ${21 * u}px system-ui, sans-serif`;
  ctx.fillText('Thread ten golden rings down the dusk valley, then land the mail plane', W / 2, H * 0.3 + 44 * u);
  ctx.fillText('on the lakeside strip before the fuel runs dry.', W / 2, H * 0.3 + 72 * u);
  ctx.font = `700 ${24 * u}px system-ui, sans-serif`; ctx.fillStyle = '#ffe9b0';
  ctx.fillText('Press Enter or click to fly · 1 / 2 / 3 choose sortie', W / 2, H * 0.52);
  ctx.font = `500 ${17 * u}px system-ui, sans-serif`; ctx.fillStyle = 'rgba(223,230,255,0.92)';
  SORTIES.forEach((s, i) => {
    ctx.fillText((i + 1) + '  ' + s.name + '   wind ' + s.wind.toFixed(1) + ' · birds ' + s.birds + ' · fuel ' + s.fuel,
      W / 2, H * 0.52 + (40 + i * 28) * u);
  });
  ctx.textAlign = 'left';
}

function drawOver() {
  drawScene();
  ctx.fillStyle = 'rgba(8,10,20,0.5)'; ctx.fillRect(0, 0, W, H);
  const u = H / 720, r = S.result;
  ctx.textAlign = 'center';
  ctx.fillStyle = r.landed ? '#9fe8b1' : '#ff9a8a';
  ctx.font = `800 ${52 * u}px Georgia, serif`;
  ctx.fillText(r.landed ? 'MAIL DELIVERED' : 'SORTIE LOST', W / 2, H * 0.3);
  ctx.fillStyle = '#f5f7ff'; ctx.font = `500 ${21 * u}px system-ui, sans-serif`;
  ctx.fillText(r.why, W / 2, H * 0.3 + 42 * u);
  ctx.font = `600 ${20 * u}px ui-monospace, monospace`;
  ['Rings threaded   ' + S.ringsHit + ' / ' + RING_COUNT,
   'Ring score       ' + S.score,
   'Fuel bonus       ' + r.fuelBonus,
   'Hull bonus       ' + r.hullBonus,
   'TOTAL            ' + r.total].forEach((ln, i) => ctx.fillText(ln, W / 2, H * 0.44 + i * 32 * u));
  ctx.font = `700 ${22 * u}px system-ui, sans-serif`; ctx.fillStyle = '#ffe9b0';
  ctx.fillText(r.landed && S.world.sortieIdx < 2 ? 'Press R for the next sortie' : 'Press R to fly again · 1 / 2 / 3 choose sortie',
    W / 2, H * 0.44 + 204 * u);
  ctx.textAlign = 'left';
}

function draw() {
  if (S.mode === 'title') return drawTitle();
  if (S.mode === 'over') return drawOver();
  drawScene();
}

function stageShot() {
  if (!SHOT) return false;
  if (SHOT === 'start') { S = freshState(0); draw(); return true; }
  if (SHOT === 'play') {
    S = freshState(0); startFlight();
    S.z = 2550; S.x = centreX(2550) + 18; S.y = 96; S.speed = 74; S.bank = 0.34; S.pitch = 0.12;
    S.score = 1050; S.ringsHit = 3; S.fuel = 71;
    S.world.rings.forEach((r, i) => { if (i < 3) r.hit = true; });
    say('Pagoda Turn ahead — line her up', 9); draw(); return true;
  }
  if (SHOT === 'land') {
    S = freshState(1); startFlight();
    S.z = COURSE - 1150; S.x = centreX(COURSE) + 8; S.y = 42; S.speed = 44; S.throttle = 0.3;
    S.score = 2600; S.ringsHit = 8; S.fuel = 34; S.bank = -0.08;
    S.world.rings.forEach((r, i) => { if (i < 8) r.hit = true; });
    say('Final approach — slow her down, flare over the lanterns', 9); draw(); return true;
  }
  if (SHOT === 'end') {
    S = freshState(2); startFlight();
    S.z = COURSE - 300; S.x = centreX(COURSE); S.y = 8; S.speed = 38; S.throttle = 0.22;
    S.score = 3400; S.ringsHit = 9; S.fuel = 27; S.hull = 86;
    S.world.rings.forEach((r, i) => { if (i < 9) r.hit = true; });
    endFlight(true, 'Touchdown on the lakeside strip. Mail delivered.');
    draw(); return true;
  }
  return false;
}

if (!stageShot()) {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; step(dt); draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
