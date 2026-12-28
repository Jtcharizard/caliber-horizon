// Arte procedural: paletas, sprites dos veículos, miniaturas e cenários por bioma.
/* ---------- paletas e formas ---------- */

export interface Palette {
  main: string;
  light: string;
  dark: string;
  tread: string;
  barrel: string;
}

/** Temas cosméticos. null = pintura original do veículo. */
export const THEME_PALETTES: Readonly<Record<string, Palette | null>> = {
  padrao: null,
  camuflagem: { main: '#5a7a3a', light: '#8aab5e', dark: '#2c421d', tread: '#1a2015', barrel: '#2a3a1c' },
  aurora: { main: '#2fd0ad', light: '#9bf5dc', dark: '#0f6f66', tread: '#111c2b', barrel: '#1c5b56' },
  gelo: { main: '#86cdf0', light: '#d9f3ff', dark: '#356f96', tread: '#152131', barrel: '#2b5675' },
  ouro: { main: '#d6a437', light: '#ffe28c', dark: '#795414', tread: '#231b10', barrel: '#684711' },
  brasas: { main: '#d5432d', light: '#ff9d5e', dark: '#771c13', tread: '#21110e', barrel: '#5a190f' },
  neon: { main: '#1ad9ff', light: '#9df4ff', dark: '#7a18ff', tread: '#120b26', barrel: '#4811b5' },
};

interface ArtDef {
  palette: Palette;
  hull: readonly (readonly [number, number])[];
  tread: readonly [number, number, number, number]; // x0, x1, y0, altura (em raios)
  turret: readonly [number, number];
  domeR: number;
  barrelLen: number;
  barrelW: number;
  fin?: boolean;
  antenna?: boolean;
  hatch?: boolean;
}

export const ART: Readonly<Record<string, ArtDef>> = {
  lince: {
    palette: { main: '#2fb7c9', light: '#6ee3f1', dark: '#14606f', tread: '#141a2b', barrel: '#0f4b56' },
    hull: [[-1.15, 0.62], [-1.05, 0.05], [-0.5, -0.32], [0.55, -0.28], [1.1, 0.08], [1.2, 0.62]],
    tread: [-1.16, 1.2, 0.62, 0.38], turret: [-0.05, -0.52], domeR: 0.38, barrelLen: 1.5, barrelW: 0.2, antenna: true,
  },
  baluarte: {
    palette: { main: '#e07b3f', light: '#f7ad74', dark: '#84401d', tread: '#1a1e2e', barrel: '#632f16' },
    hull: [[-1.18, 0.62], [-1.18, -0.12], [-0.8, -0.42], [0.8, -0.42], [1.15, -0.15], [1.18, 0.62]],
    tread: [-1.2, 1.2, 0.62, 0.38], turret: [0, -0.62], domeR: 0.46, barrelLen: 1.35, barrelW: 0.3, hatch: true,
  },
  corsel: {
    palette: { main: '#4f7df0', light: '#8fb0ff', dark: '#253f8f', tread: '#131a2c', barrel: '#1e3477' },
    hull: [[-1.12, 0.62], [-1.05, 0.0], [-0.45, -0.4], [0.5, -0.34], [1.05, 0.02], [1.14, 0.62]],
    tread: [-1.14, 1.16, 0.62, 0.38], turret: [0.02, -0.52], domeR: 0.4, barrelLen: 1.5, barrelW: 0.24, hatch: true,
  },
  vespa: {
    palette: { main: '#f2c230', light: '#ffe37a', dark: '#8c6a10', tread: '#1d1e24', barrel: '#6e5310' },
    hull: [[-1.05, 0.62], [-0.9, 0.12], [-0.4, -0.2], [0.25, -0.42], [0.85, -0.18], [1.08, 0.22], [1.12, 0.62]],
    tread: [-1.06, 1.14, 0.62, 0.38], turret: [0, -0.48], domeR: 0.32, barrelLen: 1.35, barrelW: 0.18, antenna: true,
  },
  muralha: {
    palette: { main: '#8a99b3', light: '#c3cfe2', dark: '#48546c', tread: '#141722', barrel: '#343d52' },
    hull: [[-1.22, 0.62], [-1.2, -0.25], [-0.85, -0.52], [0.7, -0.52], [1.18, -0.28], [1.22, 0.62]],
    tread: [-1.24, 1.24, 0.62, 0.38], turret: [0.05, -0.7], domeR: 0.48, barrelLen: 1.25, barrelW: 0.34, hatch: true,
  },
  trovao: {
    palette: { main: '#9a6bff', light: '#c9aaff', dark: '#4b2b99', tread: '#141328', barrel: '#39217a' },
    hull: [[-1.14, 0.62], [-1.0, -0.05], [-0.35, -0.38], [0.45, -0.38], [1.0, -0.08], [1.16, 0.62]],
    tread: [-1.16, 1.18, 0.62, 0.38], turret: [-0.02, -0.56], domeR: 0.38, barrelLen: 1.55, barrelW: 0.22, antenna: true, fin: true,
  },
  tatu: {
    palette: { main: '#b5763f', light: '#dfa470', dark: '#633a18', tread: '#1a1814', barrel: '#4e2c11' },
    hull: [[-1.12, 0.62], [-1.1, -0.1], [-0.7, -0.5], [0.05, -0.55], [0.85, -0.36], [1.16, -0.02], [1.16, 0.62]],
    tread: [-1.14, 1.18, 0.62, 0.38], turret: [0.15, -0.68], domeR: 0.42, barrelLen: 1.05, barrelW: 0.36, hatch: true,
  },
  falcao: {
    palette: { main: '#4caf6e', light: '#8fdc9f', dark: '#215c38', tread: '#121c18', barrel: '#1a4a2c' },
    hull: [[-1.12, 0.62], [-1.02, -0.02], [-0.5, -0.36], [0.4, -0.3], [0.95, 0.02], [1.18, 0.3], [1.18, 0.62]],
    tread: [-1.14, 1.2, 0.62, 0.38], turret: [-0.05, -0.54], domeR: 0.36, barrelLen: 1.75, barrelW: 0.18, fin: true,
  },
  pantera: {
    palette: { main: '#d24fa8', light: '#ff96da', dark: '#74235a', tread: '#191323', barrel: '#5a1a45' },
    hull: [[-1.16, 0.62], [-1.08, 0.02], [-0.55, -0.3], [0.35, -0.3], [0.95, 0.0], [1.2, 0.3], [1.22, 0.62]],
    tread: [-1.18, 1.24, 0.62, 0.38], turret: [0, -0.5], domeR: 0.34, barrelLen: 1.45, barrelW: 0.18, antenna: true,
  },
  tita: {
    palette: { main: '#c93a3a', light: '#f57d70', dark: '#6a1a1f', tread: '#1a1416', barrel: '#531519' },
    hull: [[-1.25, 0.62], [-1.25, -0.3], [-0.9, -0.58], [0.75, -0.58], [1.2, -0.3], [1.25, 0.62]],
    tread: [-1.27, 1.27, 0.62, 0.38], turret: [0, -0.74], domeR: 0.5, barrelLen: 1.2, barrelW: 0.38, hatch: true, fin: true,
  },
  lontra: {
    palette: { main: '#3d9c8f', light: '#7fd4c6', dark: '#1c524c', tread: '#121a1f', barrel: '#143e3a' },
    hull: [[-1.14, 0.62], [-1.1, 0.05], [-0.62, -0.36], [0.3, -0.36], [0.9, -0.1], [1.16, 0.2], [1.18, 0.62]],
    tread: [-1.16, 1.2, 0.62, 0.38], turret: [0, -0.54], domeR: 0.4, barrelLen: 1.42, barrelW: 0.24, hatch: true,
  },
  fenix: {
    palette: { main: '#ef6a2e', light: '#ffb56b', dark: '#8a2d0f', tread: '#1e1512', barrel: '#66200a' },
    hull: [[-1.1, 0.62], [-1.0, -0.05], [-0.4, -0.42], [0.3, -0.42], [0.92, -0.1], [1.14, 0.62]],
    tread: [-1.12, 1.16, 0.62, 0.38], turret: [0, -0.58], domeR: 0.4, barrelLen: 1.5, barrelW: 0.22, fin: true, antenna: true,
  },
};

export const FALLBACK_ART = ART.lince!;

export function paletteFor(vehicleId: string, themeId: string): Palette {
  const art = ART[vehicleId] ?? FALLBACK_ART;
  const themed = THEME_PALETTES[themeId];
  if (themed) return themed;
  return art.palette;
}

/* ---------- sprites de veículo (pré-renderizados) ---------- */

export const SPRITE_R = 24;
export const SPRITE_SS = 2;
export const SPRITE_W_UNITS = 3.3;
export const SPRITE_H_UNITS = 2.35;
export const SPRITE_LEFT = -1.65;
export const SPRITE_TOP = -1.25;
export const spriteCache = new Map<string, HTMLCanvasElement>();

export function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function buildVehicleSprite(vehicleId: string, themeId: string): HTMLCanvasElement {
  const key = `${vehicleId}|${themeId}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;
  const art = ART[vehicleId] ?? FALLBACK_ART;
  const pal = paletteFor(vehicleId, themeId);
  const r = SPRITE_R;
  const W = Math.ceil(SPRITE_W_UNITS * r * SPRITE_SS);
  const H = Math.ceil(SPRITE_H_UNITS * r * SPRITE_SS);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;
  const k = (W / SPRITE_W_UNITS) / r; // pixels por unidade de raio
  c.setTransform(k, 0, 0, k, -SPRITE_LEFT * r * k, -SPRITE_TOP * r * k);

  // Esteiras
  const [tx0, tx1, ty, th] = art.tread;
  c.fillStyle = pal.tread;
  rr(c, tx0 * r, ty * r, (tx1 - tx0) * r, th * r, th * r * 0.5);
  c.fill();
  c.strokeStyle = 'rgba(6,8,18,0.75)';
  c.lineWidth = r * 0.055;
  c.stroke();
  // Rolamentos e elos
  const rollers = 6;
  for (let i = 0; i < rollers; i++) {
    const px = (tx0 + 0.12 + (tx1 - tx0 - 0.24) * (i / (rollers - 1))) * r;
    const py = (ty + th * 0.52) * r;
    c.fillStyle = 'rgba(255,255,255,0.12)';
    c.beginPath();
    c.arc(px, py, th * r * 0.24, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(5,7,15,0.55)';
    c.beginPath();
    c.arc(px, py, th * r * 0.11, 0, Math.PI * 2);
    c.fill();
  }
  c.strokeStyle = 'rgba(0,0,0,0.35)';
  c.lineWidth = r * 0.035;
  for (let i = 0; i <= 10; i++) {
    const px = (tx0 + (tx1 - tx0) * (i / 10)) * r;
    c.beginPath();
    c.moveTo(px, ty * r + th * r * 0.08);
    c.lineTo(px, ty * r + th * r * 0.3);
    c.stroke();
  }

  // Casco
  c.beginPath();
  art.hull.forEach(([hx, hy], i) => {
    if (i === 0) c.moveTo(hx * r, hy * r);
    else c.lineTo(hx * r, hy * r);
  });
  c.closePath();
  const hg = c.createLinearGradient(0, -0.55 * r, 0, 0.66 * r);
  hg.addColorStop(0, pal.light);
  hg.addColorStop(0.42, pal.main);
  hg.addColorStop(1, pal.dark);
  c.fillStyle = hg;
  c.fill();
  c.lineWidth = r * 0.07;
  c.strokeStyle = 'rgba(6,9,20,0.72)';
  c.stroke();

  // Faixa de acento e painéis
  c.save();
  c.beginPath();
  art.hull.forEach(([hx, hy], i) => {
    if (i === 0) c.moveTo(hx * r, hy * r);
    else c.lineTo(hx * r, hy * r);
  });
  c.closePath();
  c.clip();
  c.fillStyle = 'rgba(255,255,255,0.16)';
  c.fillRect(-1.3 * r, -0.02 * r, 2.6 * r, 0.11 * r);
  c.fillStyle = 'rgba(0,0,0,0.18)';
  c.fillRect(-1.3 * r, 0.4 * r, 2.6 * r, 0.26 * r);
  c.strokeStyle = 'rgba(8,12,26,0.32)';
  c.lineWidth = r * 0.04;
  for (let i = -2; i <= 2; i++) {
    c.beginPath();
    c.moveTo(i * 0.36 * r + 0.1 * r, -0.55 * r);
    c.lineTo(i * 0.4 * r, 0.66 * r);
    c.stroke();
  }
  // Brilho superior
  c.fillStyle = 'rgba(255,255,255,0.2)';
  c.beginPath();
  c.ellipse(-0.35 * r, -0.26 * r, 0.55 * r, 0.09 * r, -0.1, 0, Math.PI * 2);
  c.fill();
  // Rebites
  c.fillStyle = 'rgba(255,255,255,0.32)';
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.arc((-0.8 + i * 0.4) * r, 0.3 * r, 0.035 * r, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();

  // Farol e lanterna
  c.fillStyle = 'rgba(255,244,190,0.92)';
  rr(c, 0.86 * r, -0.04 * r, 0.16 * r, 0.12 * r, 0.05 * r);
  c.fill();
  c.fillStyle = 'rgba(255,90,70,0.85)';
  rr(c, -1.02 * r, 0.18 * r, 0.1 * r, 0.1 * r, 0.04 * r);
  c.fill();

  // Aletas e antena
  if (art.fin) {
    c.fillStyle = pal.dark;
    c.beginPath();
    c.moveTo(-0.75 * r, -0.36 * r);
    c.lineTo(-1.0 * r, -0.82 * r);
    c.lineTo(-0.5 * r, -0.44 * r);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(6,9,20,0.7)';
    c.lineWidth = r * 0.05;
    c.stroke();
  }
  if (art.antenna) {
    c.strokeStyle = 'rgba(12,16,30,0.85)';
    c.lineWidth = r * 0.05;
    c.beginPath();
    c.moveTo(-0.55 * r, -0.4 * r);
    c.lineTo(-0.62 * r, -1.02 * r);
    c.stroke();
    c.fillStyle = '#ffd166';
    c.beginPath();
    c.arc(-0.62 * r, -1.04 * r, r * 0.08, 0, Math.PI * 2);
    c.fill();
  }

  // Cúpula da torre
  const [pux, puy] = art.turret;
  const domeR = art.domeR * r;
  const px = pux * r;
  const py = puy * r;
  c.beginPath();
  c.ellipse(px, py + domeR * 0.72, domeR * 1.15, domeR * 0.45, 0, 0, Math.PI * 2);
  c.fillStyle = 'rgba(6,9,20,0.35)';
  c.fill();
  c.beginPath();
  c.arc(px, py, domeR, 0, Math.PI * 2);
  const dg = c.createRadialGradient(px - domeR * 0.35, py - domeR * 0.4, domeR * 0.1, px, py, domeR);
  dg.addColorStop(0, pal.light);
  dg.addColorStop(0.55, pal.main);
  dg.addColorStop(1, pal.dark);
  c.fillStyle = dg;
  c.fill();
  c.lineWidth = r * 0.065;
  c.strokeStyle = 'rgba(6,9,20,0.72)';
  c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.42)';
  c.beginPath();
  c.ellipse(px - domeR * 0.32, py - domeR * 0.36, domeR * 0.28, domeR * 0.17, -0.5, 0, Math.PI * 2);
  c.fill();
  if (art.hatch) {
    c.strokeStyle = 'rgba(8,12,26,0.45)';
    c.lineWidth = r * 0.05;
    c.beginPath();
    c.arc(px, py, domeR * 0.56, 0.25, Math.PI - 0.25);
    c.stroke();
  }

  spriteCache.set(key, cv);
  return cv;
}

export function drawBarrel(
  ctx: CanvasRenderingContext2D,
  r: number,
  turretX: number,
  turretY: number,
  dir: 1 | -1,
  angleRad: number,
  len: number,
  width: number,
  pal: Palette,
  recoil = 0,
): void {
  const px = turretX * r * dir;
  const py = turretY * r;
  const dx = Math.cos(angleRad) * dir;
  const dy = -Math.sin(angleRad);
  const bl = (len - recoil) * r;
  const bw = width * r;
  const ex = px + dx * bl;
  const ey = py + dy * bl;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(6,9,20,0.7)';
  ctx.lineWidth = bw + r * 0.11;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  const bg = ctx.createLinearGradient(px, py, ex, ey);
  bg.addColorStop(0, pal.dark);
  bg.addColorStop(0.55, pal.main);
  bg.addColorStop(1, pal.light);
  ctx.strokeStyle = bg;
  ctx.lineWidth = bw;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  // Freio de boca
  ctx.strokeStyle = 'rgba(6,9,20,0.75)';
  ctx.lineWidth = bw * 1.5;
  ctx.beginPath();
  ctx.moveTo(px + dx * (bl - bw * 0.75), py + dy * (bl - bw * 0.75));
  ctx.lineTo(px + dx * (bl - bw * 0.2), py + dy * (bl - bw * 0.2));
  ctx.stroke();
  ctx.strokeStyle = pal.light;
  ctx.lineWidth = bw * 0.95;
  ctx.beginPath();
  ctx.moveTo(px + dx * (bl - bw * 0.75), py + dy * (bl - bw * 0.75));
  ctx.lineTo(px + dx * (bl - bw * 0.2), py + dy * (bl - bw * 0.2));
  ctx.stroke();
  ctx.restore();
}

/** Desenha o veículo escolhido no canvas de um cartão ou da vitrine, com o tema cosmético aplicado. */
export function renderVehicleThumb(canvas: HTMLCanvasElement, vehicleId: string, themeId: string, angleDeg = 22): void {
  const w = canvas.width;
  const h = canvas.height;
  const c = canvas.getContext('2d');
  if (!c || w === 0 || h === 0) return;
  c.clearRect(0, 0, w, h);
  const art = ART[vehicleId] ?? FALLBACK_ART;
  const pal = paletteFor(vehicleId, themeId);
  const sprite = buildVehicleSprite(vehicleId, themeId);
  const destW = w * 0.78;
  const unit = destW / SPRITE_W_UNITS;
  const destH = unit * SPRITE_H_UNITS;
  const left = (w - destW) / 2;
  const top = (h - destH) / 2 + h * 0.07;
  // Sombra
  c.fillStyle = 'rgba(0,0,0,0.32)';
  c.beginPath();
  c.ellipse(w / 2, top + destH * 0.76, destW * 0.36, destH * 0.09, 0, 0, Math.PI * 2);
  c.fill();
  c.drawImage(sprite, left, top, destW, destH);
  // O canhão é desenhado no mesmo sistema de coordenadas do sprite (origem = centro do veículo).
  const rad = (angleDeg * Math.PI) / 180;
  c.save();
  c.translate(left - SPRITE_LEFT * unit, top - SPRITE_TOP * unit);
  drawBarrel(c, unit, art.turret[0], art.turret[1], 1, rad, art.barrelLen, art.barrelW, pal);
  c.restore();
}

/* ---------- cenários por bioma ---------- */

export interface BiomeLook {
  sky: readonly (readonly [number, string])[];
  sunColor: string;
  sunGlow: string;
  sunX: number;
  sunY: number;
  sunR: number;
  ridges: readonly (readonly [number, number, number, string, string])[];
  stars: number;
  particles: 'embers' | 'snow' | 'dust' | 'sparks';
  floor: string;
  debris: readonly [number, number, number];
}

const BIOMES: Readonly<Record<string, BiomeLook>> = {
  vale: {
    sky: [[0, '#081226'], [0.34, '#16244d'], [0.56, '#4b2f63'], [0.7, '#b6525a'], [0.8, '#e98a55'], [1, '#2a1a33']],
    sunColor: '#ffd9a0', sunGlow: 'rgba(255,190,120,0.55)', sunX: 0.7, sunY: 0.63, sunR: 0.07,
    ridges: [[0.62, 0.09, 1.3, '#3a2b57', '#221a3c'], [0.71, 0.08, 4.7, '#261f45', '#15122a'], [0.81, 0.05, 8.2, '#141128', '#0b0a18']],
    stars: 120, particles: 'embers', floor: '#07060f', debris: [150, 102, 62],
  },
  deserto: {
    sky: [[0, '#0c2030'], [0.32, '#1d4b63'], [0.56, '#a9683a'], [0.72, '#f0a453'], [0.86, '#f7cf8a'], [1, '#3a2418']],
    sunColor: '#fff0c2', sunGlow: 'rgba(255,210,130,0.5)', sunX: 0.3, sunY: 0.58, sunR: 0.085,
    ridges: [[0.66, 0.1, 2.1, '#c98a52', '#7a4a2a'], [0.75, 0.085, 5.9, '#9c6238', '#5a3520'], [0.84, 0.06, 9.4, '#5c3a22', '#2c1a10']],
    stars: 40, particles: 'dust', floor: '#120c08', debris: [214, 172, 102],
  },
  geleira: {
    sky: [[0, '#050b1f'], [0.35, '#0c2142'], [0.6, '#1c4a6e'], [0.78, '#4c7fa3'], [0.9, '#a8d8ec'], [1, '#0c1727']],
    sunColor: '#e8f6ff', sunGlow: 'rgba(160,220,255,0.4)', sunX: 0.78, sunY: 0.3, sunR: 0.055,
    ridges: [[0.66, 0.1, 3.4, '#6d9fc2', '#33587c'], [0.75, 0.09, 6.2, '#3f6a8f', '#1c3856'], [0.84, 0.07, 9.9, '#1c3654', '#0a1828']],
    stars: 160, particles: 'snow', floor: '#060c16', debris: [190, 226, 244],
  },
  industria: {
    sky: [[0, '#0a0d1a'], [0.4, '#1b2338'], [0.66, '#3c3a52'], [0.8, '#7a4a44'], [0.9, '#c27a4a'], [1, '#191420']],
    sunColor: '#ffd9a8', sunGlow: 'rgba(255,170,100,0.35)', sunX: 0.2, sunY: 0.42, sunR: 0.05,
    ridges: [[0.64, 0.1, 1.9, '#33334a', '#1c1d2e'], [0.74, 0.09, 4.1, '#262739', '#141522'], [0.84, 0.07, 7.3, '#161724', '#0a0b13']],
    stars: 60, particles: 'sparks', floor: '#08080f', debris: [160, 166, 180],
  },
  canion: {
    sky: [[0, '#1a0b18'], [0.32, '#4a1830'], [0.56, '#9c2f33'], [0.72, '#e0603a'], [0.86, '#f6a15c'], [1, '#2a1210']],
    sunColor: '#ffe0a8', sunGlow: 'rgba(255,150,90,0.5)', sunX: 0.5, sunY: 0.66, sunR: 0.075,
    ridges: [[0.64, 0.1, 2.9, '#7c2a33', '#451720'], [0.74, 0.09, 6.6, '#521c28', '#2b0f16'], [0.84, 0.07, 9.1, '#2a0f16', '#120709']],
    stars: 80, particles: 'embers', floor: '#0c0507', debris: [186, 86, 58],
  },
};

export function biomeLook(biome: string): BiomeLook {
  return BIOMES[biome] ?? BIOMES.vale!;
}

export function hash2(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}
