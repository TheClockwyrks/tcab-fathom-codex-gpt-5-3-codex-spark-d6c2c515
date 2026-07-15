const STAGE_WIDTH = 1280;
const STAGE_HEIGHT = 720;
const TILE = 32;
const MAZE_COLS = 36;
const MAZE_ROWS = 18;
const MAZE_X = 64;
const MAZE_Y = 80;
const MAZE_WIDTH = MAZE_COLS * TILE;
const MAZE_HEIGHT = MAZE_ROWS * TILE;
const HUD_TOP = 80;
const HUD_BOTTOM = 656;
const WRAP_ROW = 12;
const GATE_TILE = { c: 18, r: 6 };
const PLAYER_START_TILE = { c: 18, r: 13 };
const FIXED_DT = 1 / 120;
const GRAVITY_NONE = 0;

const PALETTE = {
  bg: "#03060c",
  floor: "#0a1422",
  wall: "#16293d",
  wallRim: "#24506b",
  forager: "#46f0e0",
  plankton: "#b8f5c8",
  sonar: "#5ef2ff",
  lantern: "#ffd166",
  drifter: "#ffd166",
  gloam: "#c46bff",
  flarefish: "#ff7a59",
  ink: "#0b0a1f",
  textMain: "#e6edf3",
  textSub: "#8a94a6",
};

const STATES = {
  TITLE: "title",
  HOW_TO: "how",
  DIVE: "dive",
  TRENCH: "trench",
  PAUSED: "paused",
  CLEARED: "cleared",
  GAME_OVER: "gameover",
};

const DIRECTIONS = [
  { dx: 0, dy: -1, name: "UP", bit: 1, angle: -Math.PI / 2, idx: 0 },
  { dx: 1, dy: 0, name: "RIGHT", bit: 2, angle: 0, idx: 1 },
  { dx: 0, dy: 1, name: "DOWN", bit: 4, angle: Math.PI / 2, idx: 2 },
  { dx: -1, dy: 0, name: "LEFT", bit: 8, angle: Math.PI, idx: 3 },
];

const DIR_BY_CODE = {
  ArrowUp: 0,
  KeyW: 0,
  ArrowRight: 1,
  KeyD: 1,
  ArrowDown: 2,
  KeyS: 2,
  ArrowLeft: 3,
  KeyA: 3,
};

const KEY_CONFIRM = new Set(["Enter", "Space"]);
const KEY_ESCAPE = new Set(["Escape", "KeyP"]);

const SPRITES = {
  glimmerfin: 8,
  lanternjaw: 16,
  gloamfin: 8,
  flarefish: 8,
  drifter: 8,
  flareBloom: 8,
};

const audio = {
  ctx: null,
  muted: false,
  unlocked: false,
};

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;

const game = {
  state: STATES.TITLE,
  menuIndex: 0,
  depth: 1,
  score: 0,
  lives: 3,
  diveTimer: 0,
  clearedTimer: 0,
  simTime: 0,
};

const input = {
  held: new Set(),
  moveOrder: [],
  desiredDir: -1,
};

const player = {
  x: 0,
  y: 0,
  dir: -1,
  desiredDir: -1,
  facing: 2,
  speed: 128,
  anim: 0,
  brightness: 0,
  holdUntil: 0,
  glowRadius: 96,
  cooldowns: {
    sonar: 0,
    ink: 0,
  },
};

const assets = {
  glimmerfin: [],
  lanternjaw: [],
  gloamfin: [],
  flarefish: [],
  drifter: [],
  flareBloom: [],
};

let mazeOpen = [];
let mazeDen = [];
let mazeRevealed = [];
let plankton = [];
let planktonRemaining = 0;
let predators = [];
let drifters = [];
let pulses = [];
let inkCloud = { active: false, x: 0, y: 0, radius: 80, timer: 0 };
let lastDrifterSpawn = -999;
let scale = 1;
let offsetX = 0;
let offsetY = 0;

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function idx(c, r) {
  return r * MAZE_COLS + c;
}

function cellFromTileIndex(i) {
  return { c: i % MAZE_COLS, r: Math.floor(i / MAZE_COLS) };
}

function tileToWorld(c, r) {
  return {
    x: MAZE_X + c * TILE + TILE / 2,
    y: MAZE_Y + r * TILE + TILE / 2,
  };
}

function worldToTileX(x) {
  return Math.floor((x - MAZE_X) / TILE);
}

function worldToTileY(y) {
  return Math.floor((y - MAZE_Y) / TILE);
}

function toTile(x, y) {
  const c = clamp(worldToTileX(x), 0, MAZE_COLS - 1);
  const r = clamp(worldToTileY(y), 0, MAZE_ROWS - 1);
  return { c, r };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function opposite(d) {
  return (d + 2) & 3;
}

function spritePath(folder, index) {
  return `./assets/${folder}/${index}.png`;
}

function loadImage(path) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = path;
  });
}

async function loadSprites(folder, count) {
  const frames = [];
  for (let i = 0; i < count; i++) {
    frames.push(await loadImage(spritePath(folder, i)));
  }
  return frames;
}

async function loadAssets() {
  const [glimmerfin, lanternjaw, gloamfin, flarefish, drifter, flareBloom] = await Promise.all([
    loadSprites("glimmerfin", SPRITES.glimmerfin),
    loadSprites("lanternjaw", SPRITES.lanternjaw),
    loadSprites("gloamfin", SPRITES.gloamfin),
    loadSprites("flarefish", SPRITES.flarefish),
    loadSprites("drifter", SPRITES.drifter),
    loadSprites("flare-bloom", SPRITES.flareBloom),
  ]);
  assets.glimmerfin = glimmerfin;
  assets.lanternjaw = lanternjaw;
  assets.gloamfin = gloamfin;
  assets.flarefish = flarefish;
  assets.drifter = drifter;
  assets.flareBloom = flareBloom;
}

function isOpen(c, r) {
  if (c < 0 || c >= MAZE_COLS || r < 0 || r >= MAZE_ROWS) return false;
  return mazeOpen[r][c];
}

function isDen(c, r) {
  if (c < 0 || c >= MAZE_COLS || r < 0 || r >= MAZE_ROWS) return false;
  return mazeDen[r][c];
}

function isWall(c, r) {
  if (c < 0 || c >= MAZE_COLS || r < 0 || r >= MAZE_ROWS) return true;
  return !mazeOpen[r][c];
}

function isGate(c, r) {
  return c === GATE_TILE.c && r === GATE_TILE.r;
}

function canPlayerEnter(c, r) {
  return isOpen(c, r) && !isDen(c, r) && !isGate(c, r);
}

function isCellVisible(idx) {
  return mazeRevealed[idx];
}

function getNeighbors(c, r, passable) {
  const n = [];
  for (const d of DIRECTIONS) {
    let nc = c + d.dx;
    let nr = r + d.dy;
    if (r === WRAP_ROW) {
      if (nc < 0) nc = MAZE_COLS - 1;
      if (nc >= MAZE_COLS) nc = 0;
    }
    if (passable(nc, nr)) {
      n.push({ c: nc, r: nr, dir: d.idx });
    }
  }
  return n;
}

function buildWallMask(c, r) {
  if (!isWall(c, r)) return 16;
  let bits = 0;
  if (isWall(c, r - 1)) bits |= DIRECTIONS[0].bit;
  if (isWall(c + 1, r)) bits |= DIRECTIONS[1].bit;
  if (isWall(c, r + 1)) bits |= DIRECTIONS[2].bit;
  if (isWall(c - 1, r)) bits |= DIRECTIONS[3].bit;
  return bits;
}

function buildMaze() {
  const open = Array.from({ length: MAZE_ROWS }, () => Array(MAZE_COLS).fill(false));
  const den = Array.from({ length: MAZE_ROWS }, () => Array(MAZE_COLS).fill(false));
  let count = 0;

  const set = (c, r) => {
    if (c >= 0 && c < MAZE_COLS && r >= 0 && r < MAZE_ROWS) {
      open[r][c] = true;
    }
  };
  const lineH = (r, a, b) => {
    const from = Math.min(a, b);
    const to = Math.max(a, b);
    for (let c = from; c <= to; c++) set(c, r);
  };
  const lineV = (c, a, b) => {
    const from = Math.min(a, b);
    const to = Math.max(a, b);
    for (let r = from; r <= to; r++) set(c, r);
  };

  // Primary winding corridors (left half; mirrored to the right).
  lineH(3, 4, 17);
  lineH(14, 4, 17);
  lineV(4, 3, 14);
  lineV(18, 3, 14);
  lineH(6, 4, 17);
  lineH(9, 5, 17);
  lineH(10, 4, 17);
  lineH(11, 6, 17);
  lineV(8, 5, 14);
  lineV(13, 4, 14);
  lineV(17, 4, 14);

  // The wrap row punches through the entire trench.
  lineH(WRAP_ROW, 0, MAZE_COLS - 1);

  // Mirror for right half.
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS / 2; c++) {
      const mirror = MAZE_COLS - 1 - c;
      open[r][mirror] = open[r][c];
      den[r][mirror] = den[r][c];
    }
  }

  // Central den chamber and gate.
  for (let r = 7; r <= 9; r++) {
    for (let c = 15; c <= 20; c++) {
      open[r][c] = true;
      den[r][c] = true;
    }
  }
  // Gate and den connector.
  set(GATE_TILE.c, GATE_TILE.r);
  set(17, 7);
  set(18, 7);
  set(19, 7);
  set(18, 8);

  // Keep the outer boundary solid except row-mirror points.
  for (let c = 0; c < MAZE_COLS; c++) {
    if (c !== 0 && c !== MAZE_COLS - 1) {
      open[0][c] = false;
      open[MAZE_ROWS - 1][c] = false;
    }
  }
  for (let r = 0; r < MAZE_ROWS; r++) {
    open[r][0] = open[r][0];
    open[r][MAZE_COLS - 1] = open[r][MAZE_COLS - 1];
  }

  const row = Array.from({ length: MAZE_ROWS }, () => Array(MAZE_COLS).fill(0));
  const revealed = Array.from({ length: MAZE_ROWS }, () => Array(MAZE_COLS).fill(false));
  const p = Array.from({ length: MAZE_ROWS }, () => Array(MAZE_COLS).fill(false));
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (!open[r][c]) continue;
      if (den[r][c]) continue;
      if (isGate(c, r)) continue;
      if (r === WRAP_ROW && (c === 0 || c === MAZE_COLS - 1)) continue;
      p[r][c] = true;
      count += 1;
    }
  }

  return {
    open,
    den,
    row,
    revealed: new Uint8Array(MAZE_ROWS * MAZE_COLS),
    plankton: p,
    planktonRemaining: count,
  };
}

function worldXInBounds(x) {
  return x >= MAZE_X - TILE && x <= MAZE_X + MAZE_WIDTH + TILE;
}

function worldYInBounds(y) {
  return y >= MAZE_Y - TILE && y <= MAZE_Y + MAZE_HEIGHT + TILE;
}

function atTileCenter(ent) {
  const t = toTile(ent.x, ent.y);
  const p = tileToWorld(t.c, t.r);
  return Math.abs(ent.x - p.x) < 0.35 && Math.abs(ent.y - p.y) < 0.35;
}

function canMoveFrom(ent, dir, allowPredator = false) {
  const pos = toTile(ent.x, ent.y);
  let nc = pos.c + DIRECTIONS[dir].dx;
  let nr = pos.r + DIRECTIONS[dir].dy;
  if (pos.r === WRAP_ROW) {
    if (nc < 0) nc = MAZE_COLS - 1;
    if (nc >= MAZE_COLS) nc = 0;
  }
  if (!allowPredator) return canPlayerEnter(nc, nr);
  return isOpen(nc, nr);
}

function moveEntity(ent, speed, dt, allowPredator) {
  if (ent.dir < 0) return;
  const d = DIRECTIONS[ent.dir];
  const sx = ent.x;
  const sy = ent.y;
  let nx = sx + d.dx * speed * dt;
  let ny = sy + d.dy * speed * dt;

  const tile = toTile(sx, sy);
  if (tile.r === WRAP_ROW) {
    if (d.dx === 1 && tile.c === MAZE_COLS - 1 && nx > tileToWorld(MAZE_COLS - 1, tile.r).x + TILE * 0.5 - 1) {
      nx = tileToWorld(0, tile.r).x;
      ent.x = nx;
      ent.y = ny;
      return;
    }
    if (d.dx === -1 && tile.c === 0 && nx < tileToWorld(0, tile.r).x - TILE * 0.5 + 1) {
      nx = tileToWorld(MAZE_COLS - 1, tile.r).x;
      ent.x = nx;
      ent.y = ny;
      return;
    }
  }

  const nt = toTile(nx, ny);
  if (!canMoveFrom(ent, ent.dir, allowPredator) || nt.c !== Math.max(0, Math.min(MAZE_COLS - 1, nt.c))) {
    const t = toTile(sx, sy);
    const tc = tileToWorld(t.c, t.r);
    ent.x = tc.x;
    ent.y = tc.y;
    return;
  }
  ent.x = nx;
  ent.y = ny;
  const ntc = toTile(ent.x, ent.y);
  if (canMoveFrom({ x: ent.x, y: ent.y }, ent.dir, allowPredator)) {
    if (!atTileCenter(ent)) ent.facing = ent.dir;
  }
}

function tileDistanceLine(start, end) {
  let x0 = start.c + 0.5;
  let y0 = start.r + 0.5;
  const x1 = end.c + 0.5;
  const y1 = end.r + 0.5;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.floor(Math.hypot(dx, dy) * 4));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tx = x0 + dx * t;
    const ty = y0 + dy * t;
    const c = Math.floor(tx);
    const r = Math.floor(ty);
    if (isWall(c, r)) return false;
  }
  return true;
}

function lineSight(startC, startR, endC, endR) {
  return tileDistanceLine({ c: startC, r: startR }, { c: endC, r: endR });
}

function inRange(a, b, maxPx) {
  return distance(a, b) <= maxPx;
}

function segmentThroughInk(x1, y1, x2, y2, cloud) {
  if (!cloud.active) return false;
  const steps = Math.max(4, Math.floor(distance({ x: x1, y: y1 }, { x: x2, y: y2 }) / 8));
  const r2 = inkCloud.radius * inkCloud.radius;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    const d2 = (x - cloud.x) * (x - cloud.x) + (y - cloud.y) * (y - cloud.y);
    if (d2 <= r2) return true;
  }
  return false;
}

function isPredatorBlindedByInk(pred) {
  if (!inkCloud.active) return false;
  if (pred.state !== "chase" && pred.state !== "wander" && pred.state !== "search") return false;
  const c1 = tileToWorld(toTile(pred.x, pred.y).c, toTile(pred.x, pred.y).r);
  const c2 = tileToWorld(toTile(player.x, player.y).c, toTile(player.x, player.y).r);
  const d2 = (pred.x - inkCloud.x) * (pred.x - inkCloud.x) + (pred.y - inkCloud.y) * (pred.y - inkCloud.y);
  if (d2 <= inkCloud.radius * inkCloud.radius) return true;
  return segmentThroughInk(pred.x, pred.y, player.x, player.y, inkCloud);
}

function getDepthMultiplier() {
  return clamp(1 + (game.depth - 1) * 0.08, 1, 1.4);
}

function getSonarRange() {
  return Math.max(5, 9 - (game.depth - 1));
}

function startPulse(originTile, maxTiles, color, reveal, options = {}) {
  const wave = buildPulseWavefront(originTile, maxTiles);
  pulses.push({
    origin: originTile,
    wave,
    maxTiles,
    color,
    reveal,
    duration: 0.45,
    elapsed: 0,
    seen: new Set(),
    source: options.source || "player",
    predator: options.predator || null,
    allowMarkPredators: options.allowMarkPredators || false,
    catchPlayer: options.catchPlayer || false,
  });
  if (options.consume) {
    player.cooldowns.sonar = 1.5;
  }
}

function buildPulseWavefront(origin, maxRange) {
  const dist = new Int16Array(MAZE_ROWS * MAZE_COLS).fill(-1);
  const dirFromParent = new Int8Array(MAZE_ROWS * MAZE_COLS).fill(-1);
  const q = [];
  const start = idx(origin.c, origin.r);
  dist[start] = 0;
  q.push({ c: origin.c, r: origin.r, d: 0 });

  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    if (cur.d >= maxRange) continue;
    const nbs = getNeighbors(cur.c, cur.r, (nC, nR) => {
      if (!isOpen(nC, nR)) return false;
      // Don't allow player sonar through den interior, keeps den special.
      if (nC === GATE_TILE.c && nR === GATE_TILE.r) return false;
      if (isDen(nC, nR)) return false;
      return true;
    });
    for (const nb of nbs) {
      const ni = idx(nb.c, nb.r);
      if (dist[ni] !== -1) continue;
      dist[ni] = cur.d + 1;
      dirFromParent[ni] = nb.dir;
      q.push({ c: nb.c, r: nb.r, d: cur.d + 1 });
    }
  }
  return { dist, dirFromParent };
}

function updatePulses(dt, now) {
  for (let i = pulses.length - 1; i >= 0; i--) {
    const pulse = pulses[i];
    pulse.elapsed += dt;
    const front = (pulse.elapsed / pulse.duration) * pulse.maxTiles;
    const frontStep = Math.floor(front);
    const playerTile = toTile(player.x, player.y);
    const playerIdx = idx(playerTile.c, playerTile.r);

    for (let i = 0; i < MAZE_ROWS * MAZE_COLS; i++) {
      const d = pulse.wave.dist[i];
      if (d < 0 || d > frontStep) continue;
      if (!pulse.seen.has(i)) {
        pulse.seen.add(i);
      }
      if (pulse.reveal) {
        mazeRevealed[i] = 1;
        const c = i % MAZE_COLS;
        const r = Math.floor(i / MAZE_COLS);
        for (const n of getNeighbors(c, r, (a, b) => isWall(a, b))) {
          mazeRevealed[idx(n.c, n.r)] = 1;
        }
      }
    }

    if (!pulse.catchPlayer && !pulse.seen.has(playerIdx) && pulse.wave.dist[playerIdx] >= 0 && pulse.wave.dist[playerIdx] <= frontStep) {
      if (pulse.source === "gloamfin") {
        triggerGloamfinPulseCatch(pulse);
      }
      if (pulse.source === "gloamfin-lost" && now >= pulse.predator.nextPingTime - 0.001) {
        triggerGloamfinPulseCatch(pulse);
      }
      pulse.catchPlayer = true;
    }

    if (front >= pulse.maxTiles) {
      pulses.splice(i, 1);
      continue;
    }

    for (let p of predators) {
      if (p.kind === "lanternjaw") continue;
      if (pulse.source !== "player") continue;
      const pTile = toTile(p.x, p.y);
      const pi = idx(pTile.c, pTile.r);
      if (pulse.wave.dist[pi] >= 0 && pulse.wave.dist[pi] <= frontStep) {
        if (pulse.allowMarkPredators) {
          p.sonarSeenUntil = Math.max(p.sonarSeenUntil, now + 1.5);
        }
        if (!p.sawByPulse) {
          p.sawByPulse = true;
          if (p.kind === "gloamfin" || p.kind === "flarefish") {
            if (p.state !== "chase") {
              alertPredator(p, p.kind === "gloamfin" ? PALETTE.gloam : PALETTE.flarefish);
              p.state = "chase";
              p.chaseTile = playerTile;
              p.chaseLinger = 2;
            }
          }
        }
      } else if (pulse.wave.dist[pi] < 0 || pulse.wave.dist[pi] > frontStep) {
        p.sawByPulse = false;
      }
    }
  }
}

function triggerGloamfinPulseCatch(pulse) {
  if (pulse.sourcePred) {
    const p = pulse.sourcePred;
    const tile = toTile(player.x, player.y);
    if (p.state !== "chase" || isAtTile(p, tile)) {
      alertPredator(p, PALETTE.gloam);
      p.state = "chase";
      p.chaseTile = tile;
      p.chaseLinger = 2;
      p.heardByPlayerPing = true;
    }
  }
}

function ensureAudioUnlocked() {
  if (audio.unlocked) return;
  if (audio.muted) return;
  try {
    audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
    audio.unlocked = true;
  } catch (err) {
    audio.unlocked = false;
  }
}

function beep(frequency, duration, label = "sine", gain = 0.04, start = 0.0) {
  if (audio.muted || !audio.unlocked || !audio.ctx) return;
  try {
    const osc = audio.ctx.createOscillator();
    const g = audio.ctx.createGain();
    osc.type = label;
    osc.frequency.value = frequency;
    g.gain.value = gain;
    osc.connect(g);
    g.connect(audio.ctx.destination);
    const now = audio.ctx.currentTime;
    osc.start(now + start);
    g.gain.setValueAtTime(gain, now + start);
    g.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
    osc.stop(now + start + duration + 0.02);
  } catch (_err) {
    // Ignore audio failures.
  }
}

function playCue(name) {
  ensureAudioUnlocked();
  if (audio.muted) return;
  switch (name) {
    case "plankton":
      beep(900, 0.08, "triangle", 0.03);
      break;
    case "sonar":
      beep(360, 0.18, "sine", 0.05);
      break;
    case "ink":
      beep(180, 0.22, "sawtooth", 0.06);
      break;
    case "catch":
      beep(90, 0.5, "square", 0.06);
      break;
    case "flare":
      beep(680, 0.24, "triangle", 0.05);
      break;
    case "descend":
      beep(420, 0.5, "triangle", 0.05);
      break;
    default:
      break;
  }
}

function isAtTile(ent, tile) {
  const t = toTile(ent.x, ent.y);
  return t.c === tile.c && t.r === tile.r;
}

function markPlanktonGrid() {
  plankton = Array.from({ length: MAZE_ROWS }, () => Array(MAZE_COLS).fill(false));
  planktonRemaining = 0;
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (!mazeOpen[r][c]) continue;
      if (isDen(c, r)) continue;
      if (isGate(c, r)) continue;
      if (r === WRAP_ROW && (c === 0 || c === MAZE_COLS - 1)) continue;
      plankton[r][c] = true;
      planktonRemaining += 1;
    }
  }
}

function resetRevealedKeepMemory(resetAll) {
  if (resetAll) {
    mazeRevealed = new Uint8Array(MAZE_ROWS * MAZE_COLS);
  }
}

function createPredator(kind) {
  const start = tileToWorld(GATE_TILE.c, GATE_TILE.r);
  const base = {
    lanternjaw: {
      patrol: 64,
      chase: 116,
      color: PALETTE.lantern,
      releaseDelay: 0,
      hasWanderSpeedScale: false,
    },
    gloamfin: {
      patrol: 116,
      chase: 134,
      color: PALETTE.gloam,
      releaseDelay: 5,
      hasWanderSpeedScale: true,
    },
    flarefish: {
      patrol: 116,
      chase: 116,
      color: PALETTE.flarefish,
      releaseDelay: 10,
      hasWanderSpeedScale: true,
      flareCooldown: 7,
    },
  }[kind];

  return {
    kind,
    x: start.x,
    y: start.y,
    dir: -1,
    facing: 2,
    anim: 0,
    state: "den",
    releaseDelay: base.releaseDelay,
    releaseElapsed: 0,
    patrolSpeed: base.patrol,
    chaseSpeed: base.chase,
    hasWanderScale: base.hasWanderSpeedScale,
    color: base.color,
    alertTimer: 0,
    animTimer: 0,
    huntReady: false,
    chaseTile: null,
    chaseLinger: 0,
    sonarSeenUntil: 0,
    sawByPulse: false,
    flareCooldown: base.flareCooldown || 7,
    flareTimer: 0,
    flarePhase: "idle",
    flareFrame: 0,
    nextPingTime: 0,
    lastPingTime: -9,
    pingDelayTimer: 0,
    searchTimer: 0,
    searchPingPending: false,
    cornerPenalty: 0,
    cornerAccel: 0,
  };
}

function getPredators() {
  return [
    createPredator("lanternjaw"),
    createPredator("gloamfin"),
    createPredator("flarefish"),
  ];
}

function nearestNeighborForPredator(pred) {
  const tile = toTile(pred.x, pred.y);
  const options = getNeighbors(tile.c, tile.r, (c, r) => isOpen(c, r));
  if (options.length === 0) return -1;
  let filtered = options;
  if (pred.dir >= 0 && options.length > 1) {
    filtered = options.filter((n) => n.dir !== opposite(pred.dir));
  }
  if (filtered.length === 0) filtered = options;
  const choice = filtered[Math.floor(Math.random() * filtered.length)];
  return choice.dir;
}

function bfsNextDir(startTile, targetTile) {
  if (startTile.c === targetTile.c && startTile.r === targetTile.r) return -1;
  const dist = new Int16Array(MAZE_ROWS * MAZE_COLS).fill(-1);
  const parent = new Int16Array(MAZE_ROWS * MAZE_COLS).fill(-1);
  const q = [];
  const s = idx(startTile.c, startTile.r);
  dist[s] = 0;
  q.push({ c: startTile.c, r: startTile.r });
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    const cd = dist[idx(cur.c, cur.r)];
    const nbs = getNeighbors(cur.c, cur.r, (c, r) => isOpen(c, r));
    for (const nb of nbs) {
      const ni = idx(nb.c, nb.r);
      if (dist[ni] !== -1) continue;
      dist[ni] = cd + 1;
      parent[ni] = nb.dir;
      if (nb.c === targetTile.c && nb.r === targetTile.r) {
        head = q.length;
        break;
      }
      q.push(nb);
    }
  }
  const ti = idx(targetTile.c, targetTile.r);
  if (dist[ti] === -1) return -1;
  let curC = targetTile.c;
  let curR = targetTile.r;
  let curD = -1;
  let stepGuard = 0;
  while (!(curC === startTile.c && curR === startTile.r) && stepGuard < 64) {
    const curIdx = idx(curC, curR);
    curD = parent[curIdx];
    const d = DIRECTIONS[curD];
    if (curD === -1) break;
    curC -= d.dx;
    curR -= d.dy;
    stepGuard++;
    if (curC < 0 || curR < 0 || curC >= MAZE_COLS || curR >= MAZE_ROWS) break;
    if (!isOpen(curC, curR)) break;
  }
  return curD;
}

function lanternChaseRange() {
  return 128 + 192 * player.brightness;
}

function flareSenseRange() {
  return 128 + 192 * player.brightness;
}

function resetGame(fullReset) {
  if (fullReset) {
    game.depth = 1;
    game.score = 0;
    game.lives = 3;
    game.state = STATES.TITLE;
    game.menuIndex = 0;
    resetRevealedKeepMemory(true);
  } else {
    game.diveTimer = 1.8;
    game.state = STATES.DIVE;
  }
  const startTile = tileToWorld(PLAYER_START_TILE.c, PLAYER_START_TILE.r);
  player.x = startTile.x;
  player.y = startTile.y;
  player.dir = -1;
  player.desiredDir = -1;
  player.facing = 2;
  player.anim = 0;
  player.holdUntil = 0;
  player.brightness = 0;
  player.glowRadius = 96;
  player.cooldowns = { sonar: 0, ink: 0 };
  pulses = [];
  inkCloud = { active: false, x: 0, y: 0, radius: 80, timer: 0 };
  lastDrifterSpawn = game.simTime;

  if (!mazeOpen.length) {
    const data = buildMaze();
    mazeOpen = data.open;
    mazeDen = data.den;
    mazeRevealed = data.revealed;
    plankton = data.plankton;
    planktonRemaining = data.planktonRemaining;
  } else {
    markPlanktonGrid();
    if (fullReset) {
      mazeRevealed = new Uint8Array(MAZE_ROWS * MAZE_COLS);
    }
  }

  predators = getPredators();
  drifters = [];
  game.simTime = 0;
}

function startNewDive() {
  if (!mazeOpen.length) {
    const data = buildMaze();
    mazeOpen = data.open;
    mazeDen = data.den;
    mazeRevealed = data.revealed;
    plankton = data.plankton;
    planktonRemaining = data.planktonRemaining;
  }
  mazeRevealed = new Uint8Array(MAZE_ROWS * MAZE_COLS);
  markPlanktonGrid();
  playersForDepthReset();
  predators = getPredators();
  drifters = [];
  lastDrifterSpawn = game.simTime;
  game.diveTimer = 1.8;
  game.state = STATES.DIVE;
  playCue("descend");
}

function playersForDepthReset() {
  const startTile = tileToWorld(PLAYER_START_TILE.c, PLAYER_START_TILE.r);
  player.x = startTile.x;
  player.y = startTile.y;
  player.dir = -1;
  player.desiredDir = -1;
  player.facing = 2;
  player.anim = 0;
}

function resetToDepth(resetFog) {
  if (resetFog) mazeRevealed = new Uint8Array(MAZE_ROWS * MAZE_COLS);
  markPlanktonGrid();
  drifters = [];
  pulses = [];
  inkCloud.active = false;
  const startTile = tileToWorld(PLAYER_START_TILE.c, PLAYER_START_TILE.r);
  player.x = startTile.x;
  player.y = startTile.y;
  player.dir = -1;
  player.facing = 2;
  player.anim = 0;
  predators = getPredators();
  lastDrifterSpawn = game.simTime;
}

function clearDepth() {
  game.score += 500;
  game.depth += 1;
  game.state = STATES.CLEARED;
  game.clearedTimer = 1.5;
  game.depthReached = game.depth - 1;
  resetToDepth(true);
  playCue("descend");
}

function applyMovementInput() {
  if (!input.moveOrder.length) {
    player.desiredDir = -1;
    return;
  }
  player.desiredDir = input.moveOrder[input.moveOrder.length - 1];
}

function spawnDrifter() {
  if (game.state !== STATES.TRENCH) return;
  if (planktonRemaining <= 0) return;
  if (drifters.length >= 2) return;
  const t = tileToWorld(GATE_TILE.c, GATE_TILE.r);
  drifters.push({
    x: t.x,
    y: t.y,
    dir: Math.floor(Math.random() * 4),
    anim: 0,
    spawnTimer: 0,
  });
}

function drawImage(img, x, y, s = TILE) {
  if (!img) return;
  if (img.complete) ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
}

function drawGlow(x, y, color, radiusInner, radiusOuter, alpha) {
  let rgb = "255,255,255";
  if (typeof color === "string" && color.startsWith("#")) {
    rgb = hexToRgb(color);
  } else {
    const rgba = /^rgba?\((\d+),(\d+),(\d+)/.exec(color || "");
    if (rgba) {
      rgb = `${rgba[1]},${rgba[2]},${rgba[3]}`;
    }
  }
  const g = ctx.createRadialGradient(x, y, radiusInner, x, y, radiusOuter);
  g.addColorStop(0, `rgba(${rgb},0)`);
  g.addColorStop(0.55, `rgba(${rgb},${clamp(alpha, 0, 1)})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radiusOuter, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlankton(t, lit) {
  const p = tileToWorld(t.c, t.r);
  const phase = lit ? 1 : 0.32;
  ctx.fillStyle = lit ? PALETTE.plankton : "rgba(184,245,200,0.35)";
  ctx.globalAlpha = phase;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawPulse(pulse) {
  const front = (pulse.elapsed / pulse.duration) * pulse.maxTiles;
  const frontStep = Math.floor(front);
  ctx.save();
  ctx.strokeStyle = pulse.color;
  for (let i = 0; i < MAZE_ROWS * MAZE_COLS; i++) {
    const d = pulse.wave.dist[i];
    if (d < 0 || d > frontStep) continue;
    const c = i % MAZE_COLS;
    const r = Math.floor(i / MAZE_COLS);
    const center = tileToWorld(c, r);
    const alpha = d === frontStep ? 0.9 : 0.2 + Math.max(0, 0.8 - (frontStep - d));
    const radius = 12 + Math.max(0, 1.5 * (frontStep - d));
    const dir = pulse.wave.dirFromParent ? pulse.wave.dirFromParent[i] : -1;
    ctx.globalAlpha = Math.min(1, alpha);
    if (d === 0) {
      ctx.beginPath();
      ctx.strokeStyle = pulse.color;
      ctx.lineWidth = 3;
      ctx.globalAlpha = Math.min(1, 0.5 + alpha * 0.5);
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    let a0 = -Math.PI / 2;
    let a1 = Math.PI / 2;
    if (dir === 1) {
      a0 = -0.25;
      a1 = -Math.PI + 0.25;
      if (a1 < 0) a1 += Math.PI * 2;
    } else if (dir === 3) {
      a0 = Math.PI - 0.25;
      a1 = 0.25;
    } else if (dir === 2) {
      a0 = Math.PI / 2 - 0.35;
      a1 = -Math.PI / 2 + 0.35;
    } else if (dir === 0) {
      a0 = -Math.PI / 2 - 0.35;
      a1 = Math.PI / 2 + 0.35;
    }
    if (a1 < a0) {
      const t = a1;
      a1 = a0;
      a0 = t;
    }
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, a0, a1);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawGauge(x, y, w, h, t, label) {
  ctx.fillStyle = "rgba(230,237,243,0.2)";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "rgba(70,240,224,0.6)";
  ctx.fillRect(x, y, w * clamp(t, 0, 1), h);
  ctx.fillStyle = PALETTE.textSub;
  ctx.font = "14px ui-monospace, Menlo, Monaco, monospace";
  ctx.textAlign = "center";
  ctx.fillText(label, x + w / 2, y - 4);
}

function drawMenuPanel() {
  if (game.state === STATES.TITLE) {
    ctx.fillStyle = "rgba(3,6,12,0.84)";
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.fillStyle = PALETTE.textMain;
    ctx.font = "bold 100px ui-monospace, Menlo, Monaco, monospace";
    ctx.textAlign = "center";
    ctx.fillText("FATHOM", STAGE_WIDTH / 2, 170);
    ctx.font = "26px ui-monospace, Menlo, Monaco, monospace";
    ctx.fillStyle = PALETTE.textSub;
    ctx.fillText("HUNT IN THE DARK", STAGE_WIDTH / 2, 212);
    const items = ["DIVE", "HOW TO PLAY"];
    for (let i = 0; i < items.length; i++) {
      ctx.fillStyle = game.menuIndex === i ? PALETTE.textMain : PALETTE.textSub;
      ctx.fillText(
        `${game.menuIndex === i ? ">" : " "} ${items[i]}`,
        STAGE_WIDTH / 2,
        330 + i * 58,
      );
    }
    return;
  }

  if (game.state === STATES.HOW_TO) {
    ctx.fillStyle = "rgba(3,6,12,0.88)";
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.fillStyle = PALETTE.textMain;
    ctx.font = "48px ui-monospace, Menlo, Monaco, monospace";
    ctx.textAlign = "center";
    ctx.fillText("HOW TO PLAY", STAGE_WIDTH / 2, 130);
    const lines = [
      "ARROWS or WASD: pilot the forager through the trench.",
      "SPACE: send a sonar pulse (1.5s cooldown).",
      "SHIFT: release ink (8s cooldown).",
      "PLANKTON: restore glow, reveal plankton path.",
      "LANTERNJAW hunts your light, GLOAMFIN hunts your sound,",
      "FLAREFISH hunts your light and flare for a burst.",
      "Keep your glow balanced: too bright draws hunters.",
      "Press ESC or P to pause and return.",
      "In menus use UP/DOWN and ENTER.",
    ];
    ctx.textAlign = "left";
    ctx.font = "20px ui-monospace, Menlo, Monaco, monospace";
    for (let i = 0; i < lines.length; i++) {
      ctx.fillStyle = i % 2 ? PALETTE.textSub : PALETTE.textMain;
      ctx.fillText(lines[i], 140, 190 + i * 38);
    }
    ctx.fillStyle = PALETTE.textMain;
    ctx.fillText("PRESS ENTER TO RETURN", STAGE_WIDTH / 2, 620);
  }

  if (game.state === STATES.PAUSED) {
    ctx.fillStyle = "rgba(3,6,12,0.65)";
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    const items = ["RESUME", "RESTART", "QUIT TO MENU"];
    ctx.fillStyle = PALETTE.textMain;
    ctx.textAlign = "center";
    ctx.font = "58px ui-monospace, Menlo, Monaco, monospace";
    ctx.fillText("PAUSED", STAGE_WIDTH / 2, 200);
    for (let i = 0; i < items.length; i++) {
      ctx.font = "34px ui-monospace, Menlo, Monaco, monospace";
      ctx.fillStyle = game.menuIndex === i ? PALETTE.textMain : PALETTE.textSub;
      ctx.fillText(`${game.menuIndex === i ? ">" : " "} ${items[i]}`, STAGE_WIDTH / 2, 300 + i * 56);
    }
  }

  if (game.state === STATES.CLEARED) {
    ctx.fillStyle = "rgba(3,6,12,0.8)";
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.fillStyle = PALETTE.textMain;
    ctx.font = "56px ui-monospace, Menlo, Monaco, monospace";
    ctx.textAlign = "center";
    const d = game.depth;
    ctx.fillText(`DEPTH ${d - 1} CLEARED`, STAGE_WIDTH / 2, 190);
    ctx.fillText(`${Math.ceil(game.clearedTimer)}`, STAGE_WIDTH / 2, 260);
  }

  if (game.state === STATES.GAME_OVER) {
    ctx.fillStyle = "rgba(3,6,12,0.85)";
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.fillStyle = PALETTE.textMain;
    ctx.textAlign = "center";
    ctx.font = "64px ui-monospace, Menlo, Monaco, monospace";
    ctx.fillText("GAME OVER", STAGE_WIDTH / 2, 190);
    ctx.font = "28px ui-monospace, Menlo, Monaco, monospace";
    ctx.fillStyle = PALETTE.textSub;
    ctx.fillText(`SCORE ${game.score}`, STAGE_WIDTH / 2, 250);
    ctx.fillText(`DEPTH ${game.depth}`, STAGE_WIDTH / 2, 285);

    const items = ["PLAY AGAIN", "MENU"];
    for (let i = 0; i < items.length; i++) {
      ctx.fillStyle = game.menuIndex === i ? PALETTE.textMain : PALETTE.textSub;
      ctx.font = "34px ui-monospace, Menlo, Monaco, monospace";
      ctx.fillText(`${game.menuIndex === i ? ">" : " "} ${items[i]}`, STAGE_WIDTH / 2, 370 + i * 58);
    }
    ctx.font = "16px ui-monospace, Menlo, Monaco, monospace";
    ctx.fillStyle = PALETTE.textSub;
    ctx.fillText("Mute audio: M", STAGE_WIDTH / 2, 620);
  }
}

function drawHUD() {
  const sonarRange = 1 - clamp((1.5 - player.cooldowns.sonar) / 1.5, 0, 1);
  const inkReady = 1 - clamp((8 - player.cooldowns.ink) / 8, 0, 1);

  ctx.fillStyle = "rgba(3,6,12,0.78)";
  ctx.fillRect(0, 0, STAGE_WIDTH, HUD_TOP);
  ctx.fillRect(0, HUD_BOTTOM, STAGE_WIDTH, STAGE_HEIGHT - HUD_BOTTOM);

  ctx.fillStyle = PALETTE.textMain;
  ctx.font = "48px ui-monospace, Menlo, Monaco, monospace";
  ctx.textAlign = "left";
  ctx.fillText(`SCORE ${game.score}`, 22, 58);
  ctx.font = "20px ui-monospace, Menlo, Monaco, monospace";
  ctx.fillStyle = PALETTE.textSub;
  ctx.fillText("TRENCH", STAGE_WIDTH - 170, 34);

  for (let i = 0; i < game.lives; i++) {
    const x = 24 + i * 34;
    drawImage(assets.glimmerfin[0], x, HUD_BOTTOM + 26, 18);
  }
  ctx.fillStyle = PALETTE.textMain;
  ctx.font = "24px ui-monospace, Menlo, Monaco, monospace";
  ctx.textAlign = "right";
  ctx.fillText(`DEPTH ${game.depth}`, STAGE_WIDTH - 22, HUD_BOTTOM + 48);

  drawGauge(240, HUD_BOTTOM + 12, 170, 12, sonarRange, "SONAR");
  drawGauge(460, HUD_BOTTOM + 12, 170, 12, inkReady, "INK");
}

function frameForEntity(ent, set, dir, moving, speed, offset = 0) {
  if (!set || set.length === 0) return null;
  let frame = 0;
  if (moving) frame = Math.floor(ent.anim) & 1;
  if (dir === 0) return set[0 + frame + offset];
  if (dir === 2) return set[2 + frame + offset];
  if (dir === 3) return set[4 + frame + offset];
  if (dir === 1) return set[6 + frame + offset];
  return set[0 + frame + offset];
}

function drawEntity(ent) {
  const t = toTile(ent.x, ent.y);
  const tileIdx = idx(t.c, t.r);
  if (ent.kind === "lanternjaw") {
    const tileLit = (tileStates.litAny[tileIdx] || ent.sonarSeenUntil > game.simTime || ent.alertTimer > 0) && playerStateCanSee();
    const hunting = ent.state === "chase";
    const moving = ent.dir !== -1;
    const frame = hunting
      ? frameForEntity(ent, assets.lanternjaw, ent.facing, moving, ent.anim, 0)
      : frameForEntity(ent, assets.lanternjaw, 0, moving, ent.anim, 8);
    const center = { x: ent.x, y: ent.y };
    drawGlow(center.x, center.y, "rgba(255,209,102,0.4)", 1.5, 15, 0.65);
    if (tileLit) drawImage(frame, center.x, center.y, TILE);
    return;
  }
  if (ent.kind === "gloamfin") {
    const tileLit = (tileStates.litAny[idx(t.c, t.r)] || ent.alertTimer > 0) && playerStateCanSee();
    const moving = ent.dir !== -1;
    const frame = frameForEntity(ent, assets.gloamfin, ent.facing, moving, ent.anim, 0);
    if (tileLit) {
      drawImage(frame, ent.x, ent.y, TILE);
    }
    return;
  }
  if (ent.kind === "flarefish") {
    const tileLit = (tileStates.litAny[idx(t.c, t.r)] || ent.alertTimer > 0) && playerStateCanSee();
    const moving = ent.dir !== -1;
    const frame = frameForEntity(ent, assets.flarefish, ent.facing, moving, ent.anim, 0);
    if (tileLit) {
      drawImage(frame, ent.x, ent.y, TILE);
    }
    return;
  }
}

function playerStateCanSee() {
  return game.state === STATES.TRENCH || game.state === STATES.DIVE;
}

const tileStates = {
  litAny: new Uint8Array(MAZE_ROWS * MAZE_COLS),
  litPlayer: new Uint8Array(MAZE_ROWS * MAZE_COLS),
  litFlare: new Uint8Array(MAZE_ROWS * MAZE_COLS),
  litSonar: new Uint8Array(MAZE_ROWS * MAZE_COLS),
};

function clearTileStates() {
  tileStates.litAny.fill(0);
  tileStates.litPlayer.fill(0);
  tileStates.litFlare.fill(0);
  tileStates.litSonar.fill(0);
}

function updatePlayerVision() {
  const t = toTile(player.x, player.y);
  const radiusPx = player.glowRadius;
  const radiusTiles = Math.ceil(radiusPx / TILE);
  const playerTile = idx(t.c, t.r);
  const maxRangeSq = radiusPx * radiusPx;
  for (let rr = Math.max(0, t.r - radiusTiles); rr <= Math.min(MAZE_ROWS - 1, t.r + radiusTiles); rr++) {
    for (let cc = Math.max(0, t.c - radiusTiles); cc <= Math.min(MAZE_COLS - 1, t.c + radiusTiles); cc++) {
      const i = idx(cc, rr);
      const center = tileToWorld(cc, rr);
      const d2 = (center.x - player.x) * (center.x - player.x) + (center.y - player.y) * (center.y - player.y);
      if (d2 > maxRangeSq) continue;
      const open = isOpen(cc, rr) || isDen(cc, rr) || isGate(cc, rr);
      if (!open) {
        if (!tileDistanceLine(t, { c: cc, r: rr })) continue;
      } else {
        if (!lineSight(t.c, t.r, cc, rr)) continue;
      }
      tileStates.litPlayer[i] = 1;
      tileStates.litAny[i] = 1;
      mazeRevealed[i] = 1;
      for (const n of getNeighbors(cc, rr, (x, y) => isWall(x, y))) {
        mazeRevealed[idx(n.c, n.r)] = 1;
      }
    }
  }
}

function updateFlareVision() {
  for (const p of predators) {
    if (p.kind !== "flarefish") continue;
    if (p.flarePhase === "idle") continue;
    const r = flareRadiusByTimer(p.flareTimer, p.flarePhase);
    if (r <= 0) continue;
    const rr = Math.ceil(r / TILE);
    const pt = toTile(p.x, p.y);
    for (let y = Math.max(0, pt.r - rr); y <= Math.min(MAZE_ROWS - 1, pt.r + rr); y++) {
      for (let x = Math.max(0, pt.c - rr); x <= Math.min(MAZE_COLS - 1, pt.c + rr); x++) {
        const pi = idx(x, y);
        const c = tileToWorld(x, y);
        const d2 = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
        if (d2 <= r * r) {
          tileStates.litFlare[pi] = 1;
          tileStates.litAny[pi] = 1;
          mazeRevealed[pi] = 1;
        }
      }
    }
  }
}

function flareRadiusByTimer(timer, phase) {
  if (phase === "charge") {
    return 64 + timer / 0.5 * 64;
  }
  if (phase === "bloom") {
    return 192;
  }
  if (phase === "fade") {
    return 128 + (1 - (timer - 1.5) / 0.5) * 64;
  }
  return 0;
}

function render() {
  resize();
  ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
  ctx.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

  // Maze.
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      const i = idx(c, r);
      const cellX = MAZE_X + c * TILE;
      const cellY = MAZE_Y + r * TILE;
      const open = isOpen(c, r);
      const revealed = mazeRevealed[i];
      const lit = tileStates.litAny[i];
      const wallFrame = isWall(c, r) ? (isGate(c, r) ? 18 : buildWallMask(c, r)) : 16;
      const img = assets.trenchW ? null : null;
      const frame = revealed ? wallFrame : 17;
      const imgFrame = wallFrames[frame];
      if (imgFrame) {
        if (!lit) ctx.globalAlpha = 0.35;
        ctx.drawImage(imgFrame, cellX, cellY, TILE, TILE);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = lit ? (open ? PALETTE.floor : PALETTE.wall) : PALETTE.bg;
        ctx.fillRect(cellX, cellY, TILE, TILE);
      }
      if (plankton[r][c] && revealed) {
        drawPlankton({ c, r }, !!lit);
      }
    }
  }

  // Visual effects.
  if (inkCloud.active) {
    const g = ctx.createRadialGradient(inkCloud.x, inkCloud.y, 0, inkCloud.x, inkCloud.y, inkCloud.radius);
    g.addColorStop(0, "rgba(11,10,31,0.75)");
    g.addColorStop(1, "rgba(11,10,31,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(inkCloud.x, inkCloud.y, inkCloud.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const pulse of pulses) drawPulse(pulse);

  // Flare discs.
  for (const pred of predators) {
    if (pred.kind !== "flarefish") continue;
    if (pred.flarePhase === "idle") continue;
    const progress = pred.flareTimer;
    let frame = 0;
    if (pred.flarePhase === "charge") {
      frame = progress < 0.17 ? 0 : progress < 0.33 ? 1 : 2;
    } else if (pred.flarePhase === "bloom") {
      frame = progress < 0.67 ? 3 : progress < 0.83 ? 4 : 5;
    } else {
      frame = 6;
    }
    const r = flareRadiusByTimer(pred.flareTimer, pred.flarePhase);
    const img = assets.flareBloom[Math.min(frame, assets.flareBloom.length - 1)];
    if (img) {
      ctx.globalAlpha = pred.flarePhase === "fade" ? 0.65 : 0.85;
      ctx.drawImage(img, pred.x - r, pred.y - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
    }
  }

  // Lamps and creatures.
  for (const d of drifters) {
    drawGlow(d.x, d.y, "rgba(255,209,102,0.42)", 2, 14, 0.9);
    const dtile = toTile(d.x, d.y);
    const di = idx(dtile.c, dtile.r);
    if (tileStates.litPlayer[di] || tileStates.litFlare[di] || di === idx(toTile(player.x, player.y).c, toTile(player.x, player.y).r)) {
      const f = frameForEntity(d, assets.drifter, 0, d.dir !== -1, d.anim, 0);
      drawImage(f, d.x, d.y, TILE);
    }
  }

  for (const pred of predators) {
    drawEntity(pred);
    if (pred.alertTimer > 0) {
      const pulse = 1 - (pred.alertTimer / 0.5);
      const g = ctx.createRadialGradient(pred.x, pred.y, 8, pred.x, pred.y, 70);
      g.addColorStop(0, `rgba(255,255,255,${pulse})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pred.x, pred.y, 70, 0, Math.PI * 2);
      ctx.fill();
    }
    drawGlow(pred.x, pred.y, `rgba(${hexToRgb(pred.kind === "gloamfin" ? PALETTE.gloam : pred.kind === "flarefish" ? PALETTE.flarefish : PALETTE.lantern)},0.2)`, 2, 12, 0.5);
  }

  // Player.
  const pLight = clamp((player.glowRadius - 96) / 64, 0, 1);
  drawGlow(player.x, player.y, PALETTE.forager, 12, player.glowRadius, 0.24 + 0.3 * pLight);
  const movement = player.dir !== -1;
  let pFrame;
  if (player.dir === -1) {
    const base = player.facing === 0 ? 2 : player.facing === 1 ? 6 : player.facing === 2 ? 0 : 4;
    pFrame = assets.glimmerfin[Math.floor(base)];
  } else {
    const moveFrame = Math.floor(player.anim) % 2;
    if (player.facing === 0) pFrame = assets.glimmerfin[2 + moveFrame];
    else if (player.facing === 1) pFrame = assets.glimmerfin[6 + moveFrame];
    else if (player.facing === 2) pFrame = assets.glimmerfin[0 + moveFrame];
    else pFrame = assets.glimmerfin[4 + moveFrame];
  }
  drawImage(pFrame, player.x, player.y, TILE);

  // HUD + menus.
  drawHUD();
  if (
    game.state === STATES.TITLE ||
    game.state === STATES.HOW_TO ||
    game.state === STATES.PAUSED ||
    game.state === STATES.GAME_OVER ||
    game.state === STATES.CLEARED
  ) {
    drawMenuPanel();
  }

  if (game.state === STATES.DIVE) {
    ctx.fillStyle = "rgba(3,6,12,0.77)";
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.fillStyle = PALETTE.textMain;
    ctx.textAlign = "center";
    ctx.font = "72px ui-monospace, Menlo, Monaco, monospace";
    ctx.fillText("DIVE", STAGE_WIDTH / 2, 300);
    ctx.font = "38px ui-monospace, Menlo, Monaco, monospace";
    ctx.fillText(`${Math.ceil(game.diveTimer)}`, STAGE_WIDTH / 2, 360);
  }

  if (game.state === STATES.CLEARED) {
    ctx.fillStyle = "rgba(3,6,12,0.5)";
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.fillStyle = PALETTE.textMain;
    ctx.textAlign = "center";
    ctx.font = "56px ui-monospace, Menlo, Monaco, monospace";
    ctx.fillText(`DEPTH ${game.depth - 1} CLEARED`, STAGE_WIDTH / 2, 240);
    ctx.font = "34px ui-monospace, Menlo, Monaco, monospace";
    ctx.fillText(`${Math.max(0, Math.ceil(game.clearedTimer))}`, STAGE_WIDTH / 2, 300);
  }
}

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const bigint = parseInt(h, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `${r},${g},${b}`;
}

const wallFrames = {};
let wallImagesReady = false;

function prepareWallFrames() {
  if (wallImagesReady) return;
  const img = [];
  for (let i = 0; i <= 18; i++) {
    img.push(new Image());
    img[i].src = `./assets/trench-walls/${i}.png`;
  }
  wallImagesReady = true;
  wallFrames[0] = img[0];
  for (let i = 0; i <= 18; i++) wallFrames[i] = img[i];
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  scale = Math.min(w / STAGE_WIDTH, h / STAGE_HEIGHT) * dpr;
  offsetX = ((w * dpr - STAGE_WIDTH * scale) / 2) / dpr;
  offsetY = ((h * dpr - STAGE_HEIGHT * scale) / 2) / dpr;
}

function updateDrifters(dt) {
  for (const d of drifters) {
    d.anim += dt * 8;
    if (atTileCenter(d)) {
      const tile = toTile(d.x, d.y);
      d.dir = nearestNeighborForPredator({ dir: d.dir, x: d.x, y: d.y, kind: "dummy" });
      if (d.dir < 0) d.dir = 2;
    }
    moveEntity(d, 64, dt, true);
    if (distance(d, player) < 16) {
      const p = toTile(player.x, player.y);
      const q = toTile(d.x, d.y);
      if (p.c === q.c && p.r === q.r) {
        game.score += 200;
        playCue("plankton");
        const removeIndex = drifters.indexOf(d);
        if (removeIndex >= 0) drifters.splice(removeIndex, 1);
        break;
      }
    }
  }
}

function alertPredator(pred, color) {
  pred.alertTimer = 0.5;
}

function updateLanternjaw(pred, dt) {
  if (pred.state === "den") {
    pred.releaseElapsed += dt;
    if (pred.releaseElapsed >= pred.releaseDelay) pred.state = "wander";
    return;
  }
  const playerTile = toTile(player.x, player.y);
  pred.animTimer += dt;
  pred.anim = pred.animTimer * 8;
  if (pred.alertTimer > 0) pred.alertTimer = Math.max(0, pred.alertTimer - dt);
  const playerSource = tileToWorld(playerTile.c, playerTile.r);
  const inInk = isPredatorBlindedByInk(pred);
  const seesPlayer = !inInk && inRange({ x: pred.x, y: pred.y }, playerSource, lanternChaseRange()) && lineSight(toTile(pred.x, pred.y).c, toTile(pred.x, pred.y).r, playerTile.c, playerTile.r);
  if (seesPlayer) {
    pred.huntReady = true;
    pred.state = "chase";
    pred.chaseTile = playerTile;
    pred.chaseLinger = 2;
    pred.alertTimer = 0.5;
  } else if (pred.state === "chase") {
    if (pred.chaseTile) {
      pred.chaseLinger = Math.max(0, pred.chaseLinger - dt);
      if (pred.chaseLinger <= 0) {
        pred.state = "wander";
        pred.chaseTile = null;
      }
    } else {
      pred.state = "wander";
    }
  }

  let dir = pred.dir;
  if (atTileCenter(pred)) {
    if (pred.state === "chase") {
      if (pred.chaseTile) dir = bfsNextDir(toTile(pred.x, pred.y), pred.chaseTile);
      else dir = nearestNeighborForPredator(pred);
    } else {
      dir = nearestNeighborForPredator(pred);
    }
  }
  if (dir >= 0) pred.dir = dir;
  if (pred.dir >= 0) pred.facing = pred.dir;
  const speed = pred.state === "chase" && !inInk ? pred.chaseSpeed * getDepthMultiplier() : pred.patrolSpeed;
  moveEntity(pred, speed, dt, true);
}

function updateGloamfin(pred, dt, now) {
  if (pred.state === "den") {
    pred.releaseElapsed += dt;
    if (pred.releaseElapsed >= pred.releaseDelay) pred.state = "wander";
    return;
  }
  pred.animTimer += dt;
  pred.anim = pred.animTimer * 8;
  if (pred.alertTimer > 0) pred.alertTimer = Math.max(0, pred.alertTimer - dt);

  const tile = toTile(pred.x, pred.y);
  const playerTile = toTile(player.x, player.y);
  const heard = inRange({ x: pred.x, y: pred.y }, { x: player.x, y: player.y }, 64);
  if (heard && !isPredatorBlindedByInk(pred)) {
    if (pred.state !== "chase") {
      pred.state = "chase";
      pred.chaseTile = playerTile;
      pred.chaseLinger = 2;
      pred.alertTimer = 0.5;
    }
  } else if (pred.state === "chase" && pred.chaseTile) {
    if (pred.chaseTile.c !== playerTile.c || pred.chaseTile.r !== playerTile.r) {
      pred.chaseLinger = Math.max(0, pred.chaseLinger - dt);
      if (pred.chaseLinger <= 0) pred.state = "search";
    }
  }

  const canPing =
    !heard &&
    now - pred.nextPingTime >= 0 &&
    now - pred.lastPingTime >= 3 &&
    pred.state !== "search";
  if (canPing && pred.state !== "chase") {
    pred.lastPingTime = now;
    pred.nextPingTime = now + 4;
    spawnGloamPing(pred, false);
  }

  if (pred.state === "chase") {
    if (atTileCenter(pred) && pred.chaseTile) {
      const d = bfsNextDir(tile, pred.chaseTile);
      if (d >= 0) {
        if (d !== pred.dir && pred.dir >= 0 && d !== opposite(pred.dir)) {
          pred.cornerPenalty = 2;
          pred.cornerAccel = 0;
        }
        pred.dir = d;
      }
      pred.facing = pred.dir;
    }
    const targetSpeed = pred.chaseSpeed * getDepthMultiplier();
    let speed;
    if (pred.cornerPenalty > 0) {
      pred.cornerAccel += dt;
      const eased = clamp(pred.cornerAccel / 2, 0, 1);
      speed = (115 + (targetSpeed - 115) * eased) * getDepthMultiplier();
      pred.cornerPenalty = Math.max(0, pred.cornerPenalty - dt);
    } else {
      speed = targetSpeed;
      pred.cornerAccel = 0;
    }
    moveEntity(pred, speed, dt, true);
  } else if (pred.state === "search") {
    pred.searchTimer = (pred.searchTimer || 0) + dt;
    pred.pingDelayTimer = (pred.pingDelayTimer || 0) + dt;
    if (pred.chaseTile && atTileCenter(pred) && pred.searchTimer >= 0.5) pred.dir = nearestNeighborForPredator(pred);
    if (pred.chaseTile && pred.pingDelayTimer >= 1.2 && pred.nextPingTime <= now) {
      spawnGloamPing(pred, true);
      pred.nextPingTime = now + 3;
      pred.searchPingPending = true;
      pred.pingDelayTimer = 0;
    }
    if (pred.searchTimer >= 5 && !pred.state) pred.state = "wander";
    if (pred.searchTimer >= 5) {
      pred.state = "wander";
      pred.chaseTile = null;
      pred.searchTimer = 0;
    }
    moveEntity(pred, pred.patrolSpeed * getDepthMultiplier(), dt, true);
    if (heard) {
      pred.state = "chase";
      pred.chaseTile = playerTile;
      pred.chaseLinger = 2;
      pred.searchTimer = 0;
      alertPredator(pred, PALETTE.gloam);
    }
  } else {
    if (atTileCenter(pred)) pred.dir = nearestNeighborForPredator(pred);
    if (pred.dir >= 0) pred.facing = pred.dir;
    moveEntity(pred, pred.patrolSpeed * getDepthMultiplier(), dt, true);
  }
}

function spawnGloamPing(pred, lost) {
  const start = toTile(pred.x, pred.y);
  startPulse(start, 12, lost ? "#ff8f2a" : PALETTE.gloam, false, {
    source: lost ? "gloamfin-lost" : "gloamfin",
    predator: pred,
    allowMarkPredators: false,
  });
  pred.lastPingTime = game.simTime;
  playCue("sonar");
}

function updateFlarefish(pred, dt) {
  if (pred.state === "den") {
    pred.releaseElapsed += dt;
    if (pred.releaseElapsed >= pred.releaseDelay) pred.state = "wander";
    return;
  }
  pred.animTimer += dt;
  pred.anim = pred.animTimer * 8;
  if (pred.alertTimer > 0) pred.alertTimer = Math.max(0, pred.alertTimer - dt);
  const playerTile = toTile(player.x, player.y);
  const tile = toTile(pred.x, pred.y);

  const sawByLight = !isPredatorBlindedByInk(pred) &&
    inRange({ x: pred.x, y: pred.y }, { x: player.x, y: player.y }, flareSenseRange()) &&
    lineSight(tile.c, tile.r, playerTile.c, playerTile.r);

  if (pred.state === "chase" && (sawByLight || inRange({ x: pred.x, y: pred.y }, { x: player.x, y: player.y }, flareRadiusByTimer(pred.flareTimer, pred.flarePhase)))) {
    pred.chaseTile = playerTile;
    pred.chaseLinger = 2;
  } else if (pred.state === "chase" && pred.chaseTile) {
    if (inRange(pred, player, flareSenseRange()) && tileDistanceLine(tile, playerTile)) pred.chaseLinger = Math.max(0, pred.chaseLinger - dt);
  }
  if (sawByLight && pred.state !== "chase") {
    pred.state = "chase";
    pred.chaseTile = playerTile;
    pred.chaseLinger = 2;
    alertPredator(pred, PALETTE.flarefish);
  }

  if (sawByLight && pred.state === "chase") {
    pred.flarePhase = "idle";
    pred.flareTimer = 0;
  }

  if (pred.state === "chase") {
    if (pred.chaseLinger <= 0) {
      pred.state = "wander";
      pred.chaseTile = null;
      pred.flareCooldown = 7;
      return;
    }
    if (atTileCenter(pred) && pred.chaseTile) pred.dir = bfsNextDir(tile, pred.chaseTile);
    if (pred.dir >= 0) pred.facing = pred.dir;
    moveEntity(pred, pred.chaseSpeed * getDepthMultiplier(), dt, true);
    return;
  }

  if (pred.flarePhase === "idle") {
    pred.flareCooldown -= dt;
    if (pred.flareCooldown <= 0) pred.flarePhase = "charge";
  } else if (pred.flarePhase === "charge") {
    pred.flareTimer += dt;
    if (pred.flareTimer >= 0.5) {
      pred.flarePhase = "bloom";
      pred.flareTimer = 0.5;
      playCue("flare");
    }
  } else if (pred.flarePhase === "bloom") {
    pred.flareTimer += dt;
    if (pred.flareTimer >= 1.5) {
      pred.flarePhase = "fade";
      pred.flareTimer = 1.5;
    }
  } else if (pred.flarePhase === "fade") {
    pred.flareTimer += dt;
    if (pred.flareTimer >= 2) {
      pred.flarePhase = "idle";
      pred.flareTimer = 0;
      pred.flareCooldown = 7;
      // Start next flare only after cooldown completes.
      if (pred.state === "chase") pred.flarePhase = "idle";
    }
  }

  if (pred.state !== "chase") {
    if (atTileCenter(pred)) {
      const d = nearestNeighborForPredator(pred);
      if (d >= 0) {
        pred.dir = d;
        pred.facing = d;
      }
    }
    if (pred.dir >= 0) moveEntity(pred, pred.patrolSpeed * getDepthMultiplier(), dt, true);
  }
}

function updatePredators(dt) {
  const now = game.simTime;
  const playerTile = toTile(player.x, player.y);
  for (const pred of predators) {
    if (pred.kind === "lanternjaw") {
      updateLanternjaw(pred, dt);
    }
    if (pred.kind === "gloamfin") {
      updateGloamfin(pred, dt, now);
    }
    if (pred.kind === "flarefish") {
      updateFlarefish(pred, dt);
    }
    pred.lastHeard = inRange(pred, player, 64);
    if (!pred.huntReady && pred.kind !== "gloamfin") pred.huntReady = false;
    pred.huntReady = false;
    const pt = toTile(pred.x, pred.y);
    if ((pred.kind !== "lanternjaw") && pt.c === playerTile.c && pt.r === playerTile.r) {
      handleCaught();
      return;
    }
    const dist = distance({ x: pred.x, y: pred.y }, { x: player.x, y: player.y });
    if (dist < 20 && pred.alertTimer > 0 && pred.state === "chase") {
      handleCaught();
      return;
    }
  }
}

function updatePlayer(dt) {
  applyMovementInput();
  if (player.desiredDir >= 0) {
    const tile = toTile(player.x, player.y);
    if (player.dir >= 0 && player.desiredDir === opposite(player.dir)) player.dir = player.desiredDir;
    if (atTileCenter(player)) {
      if (canPlayerEnter(tile.c + DIRECTIONS[player.desiredDir].dx, tile.r + DIRECTIONS[player.desiredDir].dy)) {
        player.dir = player.desiredDir;
      }
    }
  }
  if (player.dir >= 0 && canMoveFrom(player, player.dir, false)) {
    player.facing = player.dir;
    player.dir = player.dir;
    player.anim += dt * 10;
    moveEntity(player, player.speed, dt, false);
  } else {
    player.dir = -1;
  }

  const pt = toTile(player.x, player.y);
  if (plankton[pt.r][pt.c]) {
    plankton[pt.r][pt.c] = false;
    planktonRemaining -= 1;
    game.score += 10;
    player.brightness = clamp(player.brightness + 0.34, 0, 1);
    player.holdUntil = game.simTime + 1;
    playCue("plankton");
  }

  if (game.simTime < player.holdUntil) {
    // holds.
  } else {
    const over = player.brightness;
    const decayBase = 0.9;
    player.brightness = Math.max(0, player.brightness * Math.pow(decayBase, dt / 0.9));
  }
  player.glowRadius = 96 + 64 * player.brightness;

  player.cooldowns.sonar = Math.max(0, player.cooldowns.sonar - dt);
  player.cooldowns.ink = Math.max(0, player.cooldowns.ink - dt);
}

function checkPlanktonClear() {
  if (planktonRemaining <= 0 && game.state === STATES.TRENCH) {
    clearDepth();
  }
}

function handleCaught() {
  if (game.state !== STATES.TRENCH) return;
  game.lives -= 1;
  playCue("catch");
  if (game.lives <= 0) {
    game.state = STATES.GAME_OVER;
    game.menuIndex = 0;
    return;
  }
  const start = tileToWorld(PLAYER_START_TILE.c, PLAYER_START_TILE.r);
  player.x = start.x;
  player.y = start.y;
  player.dir = -1;
  player.facing = 2;
  player.anim = 0;
  game.state = STATES.DIVE;
  game.diveTimer = 2;
  predators = getPredators();
  drifters = [];
  inkCloud.active = false;
  lastDrifterSpawn = game.simTime;
}

function update(dt) {
  game.simTime += dt;

  clearTileStates();
  if (game.state === STATES.DIVE) {
    game.diveTimer -= dt;
    if (game.diveTimer <= 0) game.state = STATES.TRENCH;
  }
  if (game.state === STATES.CLEARED) {
    game.clearedTimer -= dt;
    if (game.clearedTimer <= 0) {
      game.state = STATES.DIVE;
      game.diveTimer = 1.5;
      resetToDepth(false);
    }
  }

  if (game.state !== STATES.TRENCH) return;

  updatePlayer(dt);
  updatePulses(dt, game.simTime);
  updatePlayerVision();
  updateFlareVision();
  if (inkCloud.active) {
    inkCloud.timer -= dt;
    if (inkCloud.timer <= 0) inkCloud.active = false;
  }

  if (game.state !== STATES.TRENCH) return;

  if (player.cooldowns.ink > 0) {
    // continue.
  }

  for (let i = 0; i < MAZE_ROWS * MAZE_COLS; i++) tileStates.litAny[i] = tileStates.litPlayer[i] | tileStates.litFlare[i] | tileStates.litSonar[i];
  for (let i = 0; i < MAZE_ROWS * MAZE_COLS; i++) {
    if (tileStates.litSonar[i]) tileStates.litAny[i] = 1;
  }

  const now = game.simTime;
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (mazeOpen[r][c] && tileStates.litFlare[idx(c, r)]) {
        // already set by flare.
      }
    }
  }

  if (game.simTime - lastDrifterSpawn >= 25 && planktonRemaining > 0 && drifters.length < 2) {
    spawnDrifter();
    lastDrifterSpawn = game.simTime;
  }

  updatePredators(dt);
  updateDrifters(dt);
  checkPlanktonClear();
  // Update sonar from player.
  if (game.state === STATES.TRENCH) {
    // nothing
  }
}

function loop(time) {
  if (!loop.last) loop.last = time;
  let dt = (time - loop.last) / 1000;
  loop.last = time;
  if (dt > 0.25) dt = 0.25;
  game._acc = (game._acc || 0) + dt;
  while (game._acc >= FIXED_DT) {
    update(FIXED_DT);
    game._acc -= FIXED_DT;
  }
  render();
  requestAnimationFrame(loop);
}

window.addEventListener("keydown", (e) => {
  ensureAudioUnlocked();
  if (e.code === "KeyM") {
    audio.muted = !audio.muted;
    e.preventDefault();
    return;
  }
  if (e.code in DIR_BY_CODE) {
    e.preventDefault();
    const dir = DIR_BY_CODE[e.code];
    if (!input.held.has(dir)) {
      input.held.add(dir);
      input.moveOrder.push(dir);
      if (game.state === STATES.TRENCH) applyMovementInput();
    }
    return;
  }

  if (KEY_ESCAPE.has(e.code) && game.state !== STATES.TITLE && game.state !== STATES.HOW_TO) {
    e.preventDefault();
    if (game.state === STATES.TRENCH) {
      game.state = STATES.PAUSED;
      game.menuIndex = 0;
    } else if (game.state === STATES.PAUSED) {
      game.state = STATES.TRENCH;
    }
    return;
  }

  if (game.state === STATES.TITLE) {
    if (e.code === "ArrowUp" || e.code === "KeyW") {
      game.menuIndex = (game.menuIndex + 1 + 2) % 2;
      e.preventDefault();
      return;
    }
    if (e.code === "ArrowDown" || e.code === "KeyS") {
      game.menuIndex = (game.menuIndex + 1) % 2;
      e.preventDefault();
      return;
    }
    if (KEY_CONFIRM.has(e.code) && !e.repeat) {
      e.preventDefault();
      if (game.menuIndex === 0) {
        resetGame(true);
        startNewDive();
      } else {
        game.state = STATES.HOW_TO;
      }
    }
    return;
  }

  if (game.state === STATES.HOW_TO) {
    if (KEY_CONFIRM.has(e.code) || KEY_ESCAPE.has(e.code)) {
      game.state = STATES.TITLE;
      game.menuIndex = 0;
      e.preventDefault();
    }
    return;
  }

  if (game.state === STATES.PAUSED) {
    if (e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      game.menuIndex = (game.menuIndex + 2) % 3;
    } else if (e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      game.menuIndex = (game.menuIndex + 1) % 3;
    } else if (KEY_CONFIRM.has(e.code) && !e.repeat) {
      e.preventDefault();
      if (game.menuIndex === 0) {
        game.state = STATES.TRENCH;
      } else if (game.menuIndex === 1) {
        resetGame(true);
        startNewDive();
      } else {
        game.state = STATES.TITLE;
        game.menuIndex = 0;
      }
    }
    return;
  }

  if (game.state === STATES.GAME_OVER) {
    if (e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      game.menuIndex = (game.menuIndex + 1) % 2;
    }
    if (e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      game.menuIndex = (game.menuIndex + 1) % 2;
    }
    if (KEY_CONFIRM.has(e.code) && !e.repeat) {
      e.preventDefault();
      if (game.menuIndex === 0) {
        resetGame(true);
        startNewDive();
      } else {
        game.state = STATES.TITLE;
      }
    }
    return;
  }

  if (game.state === STATES.TRENCH || game.state === STATES.DIVE) {
    if (e.code === "Space") {
      e.preventDefault();
      if (player.cooldowns.sonar <= 0) {
        player.cooldowns.sonar = 1.5;
        const range = getSonarRange();
        const t = toTile(player.x, player.y);
        startPulse(t, range, PALETTE.sonar, true, { consume: false, allowMarkPredators: true });
        playCue("sonar");
      }
    }
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
      e.preventDefault();
      if (player.cooldowns.ink <= 0) {
        player.cooldowns.ink = 8;
        const t = tileToWorld(toTile(player.x, player.y).c, toTile(player.x, player.y).r);
        inkCloud.active = true;
        inkCloud.x = t.x;
        inkCloud.y = t.y;
        inkCloud.radius = 80;
        inkCloud.timer = 3;
        playCue("ink");
      }
    }
    return;
  }
});

window.addEventListener("keyup", (e) => {
  if (e.code in DIR_BY_CODE) {
    const dir = DIR_BY_CODE[e.code];
    input.held.delete(dir);
    input.moveOrder = input.moveOrder.filter((value) => value !== dir);
    applyMovementInput();
    return;
  }
});

window.addEventListener("blur", () => {
  input.held.clear();
  input.moveOrder = [];
  player.desiredDir = -1;
});

function tick() {
  if (!wallImagesReady) {
    prepareWallFrames();
    const data = buildMaze();
    mazeOpen = data.open;
    mazeDen = data.den;
    mazeRevealed = data.revealed;
    plankton = data.plankton;
    planktonRemaining = data.planktonRemaining;
  }
  resetGame(true);
  window.addEventListener("resize", resize);
  resize();
  requestAnimationFrame(loop);
}

(async function bootstrap() {
  await loadAssets();
  if (typeof window !== "undefined") {
    window.__fathomState = {
      getState: () => game.state,
      getLives: () => game.lives,
      getScore: () => game.score,
      getDepth: () => game.depth,
      getPredators: () =>
        predators.map((pred) => ({
          kind: pred.kind,
          state: pred.state,
          x: pred.x,
          y: pred.y,
          dir: pred.dir,
          facing: pred.facing,
        })),
      forcePredatorChase: (kind) => {
        const target = predators.find((pred) => pred.kind === kind);
        if (target) {
          target.state = "chase";
          target.chaseTile = toTile(player.x, player.y);
          target.chaseLinger = 2;
          target.alertTimer = 0.5;
        }
      },
      setLivesForProof: (n) => {
        game.lives = n;
      },
      setDiveState: (state) => {
        game.state = state;
      },
      setState: (s) => {
        game.state = s;
      },
    };
  }
  tick();
})();
