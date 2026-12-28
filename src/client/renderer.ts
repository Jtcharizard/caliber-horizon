import type { BalanceDef, MapDef } from '../core/content.ts';
import { Material, type Terrain } from '../core/terrain.ts';
import {
  ART, FALLBACK_ART, SPRITE_H_UNITS, SPRITE_LEFT, SPRITE_TOP, SPRITE_W_UNITS,
  biomeLook, buildVehicleSprite, clamp255, drawBarrel, hash2, paletteFor, rr,
  type BiomeLook,
} from './art.ts';

export { biomeLook, renderVehicleThumb } from './art.ts';
export type { BiomeLook, Palette } from './art.ts';

export interface VisualFighter {
  x: number;
  y: number;
  radius: number;
  angleDeg: number;
  alive: boolean;
  isBot: boolean;
  isPlayer: boolean;
  team: number;
  vehicleId: string;
  /** 1 olha para a direita, -1 para a esquerda. */
  dir: 1 | -1;
  active: boolean;
  aiming: boolean;
  themeId: string;
}

export interface VisualState {
  fighters: VisualFighter[];
  turnIndex: number;
  showMinimap: boolean;
}

export interface TrailPoint {
  x: number;
  y: number;
}

export interface ShotAnim {
  xs: number[];
  ys: number[];
  index: number;
  x: number;
  y: number;
  trail: TrailPoint[];
}

export interface ExplosionAnim {
  x: number;
  y: number;
  radius: number;
  age: number;
  seed: number;
  debris?: readonly [number, number, number];
}

export interface Floater {
  x: number;
  y: number;
  text: string;
  age: number;
  color: string;
}

/** Desenha a cena: fundo do bioma, terreno, veículos, projétil, explosões, textos e minimapa. Só visual. */
export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly terrainCanvas: HTMLCanvasElement;
  private readonly tctx: CanvasRenderingContext2D;
  private terrainImage: ImageData;
  private readonly bg: HTMLCanvasElement;
  private readonly minimap: HTMLCanvasElement;
  private map: MapDef | null = null;
  private worldW = 2400;
  private worldH = 1350;
  private look: BiomeLook = biomeLook('vale');
  private terrain: Terrain | null = null;
  private minimapDirty = true;
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;
  private scale = 1;
  private offX = 0;
  private offY = 0;
  private time = 0;
  private camX = 0;
  private camY = 0;
  private camReady = false;

  constructor(canvas: HTMLCanvasElement, balance: BalanceDef) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.terrainCanvas = document.createElement('canvas');
    this.tctx = this.terrainCanvas.getContext('2d')!;
    this.terrainImage = this.tctx.createImageData(1, 1);
    this.bg = document.createElement('canvas');
    this.minimap = document.createElement('canvas');
    this.minimap.width = 200;
    this.minimap.height = Math.round((200 * balance.cellSize * 675) / (balance.cellSize * 1200));
    this.resize();
  }

  setScene(terrain: Terrain, map: MapDef): void {
    this.terrain = terrain;
    this.map = map;
    this.look = biomeLook(map.biome);
    this.worldW = map.widthCells * (terrain.cellSize);
    this.worldH = map.heightCells * (terrain.cellSize);
    if (this.terrainCanvas.width !== map.widthCells || this.terrainCanvas.height !== map.heightCells) {
      this.terrainCanvas.width = map.widthCells;
      this.terrainCanvas.height = map.heightCells;
      this.terrainImage = this.tctx.createImageData(map.widthCells, map.heightCells);
    } else {
      this.terrainImage.data.fill(0);
      this.tctx.clearRect(0, 0, map.widthCells, map.heightCells);
    }
    this.minimap.height = Math.max(1, Math.round((200 * map.heightCells) / map.widthCells));
    this.camReady = false;
    this.computeView();
    this.buildBackground();
    this.minimapDirty = true;
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth || 1;
    const h = this.canvas.clientHeight || window.innerHeight || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === this.cssW && h === this.cssH && dpr === this.dpr) return;
    this.cssW = w;
    this.cssH = h;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.computeView();
    this.buildBackground();
  }

  private computeView(): void {
    this.scale = Math.max(this.cssW / this.worldW, this.cssH / this.worldH);
    this.offX = (this.cssW - this.worldW * this.scale) / 2;
    this.offY = (this.cssH - this.worldH * this.scale) / 2;
  }

  render(
    state: VisualState,
    shot: ShotAnim | null,
    explosions: readonly ExplosionAnim[],
    floaters: readonly Floater[],
    dt: number,
  ): void {
    this.time += dt;
    const ctx = this.ctx;
    const dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(this.bg, 0, 0, this.cssW, this.cssH);
    if (!this.terrain || !this.map) return;

    let shakeX = 0;
    let shakeY = 0;
    for (const e of explosions) {
      if (e.age < 0.36) {
        const k = 1 - e.age / 0.36;
        shakeX += Math.sin(e.seed * 12.9898 + e.age * 80) * 10 * k;
        shakeY += Math.cos(e.seed * 78.233 + e.age * 72) * 8 * k;
      }
    }

    // Câmera com zoom: segue o veículo da vez, o projétil em voo ou a explosão recente.
    const baseScale = Math.max(this.cssW / this.worldW, this.cssH / this.worldH);
    const scale = baseScale * 1.6;
    const viewW = this.cssW / scale;
    const viewH = this.cssH / scale;
    let tx = this.worldW / 2;
    let ty = this.worldH / 2;
    const focus = state.fighters.find((f) => f.active && f.alive) ?? state.fighters.find((f) => f.alive);
    if (shot) {
      tx = shot.x;
      ty = shot.y - 40;
    } else {
      const explo = explosions.find((e) => e.age < 0.7);
      if (explo) {
        tx = explo.x;
        ty = explo.y - 40;
      } else if (focus) {
        tx = focus.x;
        ty = focus.y - 140;
      }
    }
    tx = viewW >= this.worldW ? this.worldW / 2 : Math.max(viewW / 2, Math.min(this.worldW - viewW / 2, tx));
    ty = viewH >= this.worldH ? this.worldH / 2 : Math.max(viewH / 2, Math.min(this.worldH - viewH / 2, ty));
    if (!this.camReady) {
      this.camX = tx;
      this.camY = ty;
      this.camReady = true;
    } else {
      const k = 1 - Math.exp(-Math.min(0.1, dt) * 3.4);
      this.camX += (tx - this.camX) * k;
      this.camY += (ty - this.camY) * k;
    }
    this.scale = scale;
    this.offX = this.cssW / 2 - this.camX * scale;
    this.offY = this.cssH / 2 - this.camY * scale;

    const s = dpr * this.scale;
    ctx.setTransform(s, 0, 0, s, dpr * (this.offX + shakeX), dpr * (this.offY + shakeY));
    ctx.imageSmoothingEnabled = true;
    this.paintTerrain();
    ctx.drawImage(this.terrainCanvas, 0, 0, this.worldW, this.worldH);

    for (const f of state.fighters) {
      if (f.alive) this.drawVehicle(f);
      else this.drawWreck(f);
    }
    for (const f of state.fighters) {
      if (f.alive && f.active) this.drawMarker(f);
    }
    for (const f of state.fighters) {
      if (f.alive && f.active && f.aiming) this.drawAimGuide(f);
    }
    if (shot) this.drawShot(shot);
    for (const e of explosions) this.drawExplosion(e);
    for (const fl of floaters) this.drawFloater(fl);

    // Camada de tela: partículas do clima e minimapa.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawAmbient();
    if (state.showMinimap) this.drawMinimap(state);
  }

  /* ---------- cenário ---------- */

  private buildBackground(): void {
    const w = this.cssW;
    const h = this.cssH;
    const dpr = this.dpr;
    const look = this.look;
    this.bg.width = Math.max(1, Math.round(w * dpr));
    this.bg.height = Math.max(1, Math.round(h * dpr));
    const g = this.bg.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    const sky = g.createLinearGradient(0, 0, 0, h);
    for (const [pos, color] of look.sky) sky.addColorStop(pos, color);
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    // Aurora boreal da geleira
    if (this.map?.biome === 'geleira') {
      for (let band = 0; band < 4; band++) {
        const y0 = h * (0.1 + band * 0.075);
        const grd = g.createLinearGradient(0, y0, 0, y0 + h * 0.2);
        const col = band % 2 === 0 ? 'rgba(80,255,190,' : 'rgba(150,110,255,';
        grd.addColorStop(0, 'rgba(0,0,0,0)');
        grd.addColorStop(0.45, col + '0.20)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(0, y0);
        for (let x = 0; x <= w + 10; x += 10) {
          const t = x / w;
          g.lineTo(x, y0 + Math.sin(t * 7 + band * 1.7) * h * 0.04 + Math.sin(t * 17 + band) * h * 0.015);
        }
        g.lineTo(w, y0 + h * 0.24);
        for (let x = w; x >= 0; x -= 10) {
          const t = x / w;
          g.lineTo(x, y0 + h * 0.24 + Math.sin(t * 9 + band * 2.2) * h * 0.03);
        }
        g.closePath();
        g.fill();
      }
    }

    // Estrelas
    for (let i = 0; i < look.stars; i++) {
      const sx = ((hash2(i, 7) % 1000) / 1000) * w;
      const sy = ((hash2(i, 13) % 1000) / 1000) * h * 0.52;
      const a = 0.18 + ((hash2(i, 29) % 100) / 100) * 0.6;
      g.fillStyle = `rgba(255,246,226,${a.toFixed(3)})`;
      g.beginPath();
      g.arc(sx, sy, hash2(i, 41) % 4 === 0 ? 1.5 : 0.75, 0, Math.PI * 2);
      g.fill();
    }

    // Sol ou lua com brilho
    const sunX = w * look.sunX;
    const sunY = h * look.sunY;
    const sunR = h * look.sunR;
    const glow = g.createRadialGradient(sunX, sunY, sunR * 0.2, sunX, sunY, sunR * 6.5);
    glow.addColorStop(0, look.sunGlow);
    glow.addColorStop(0.45, look.sunGlow.replace(/[\d.]+\)$/, '0.14)'));
    glow.addColorStop(1, 'rgba(240,130,90,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);
    g.fillStyle = look.sunColor;
    g.beginPath();
    g.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    g.fill();

    // Silhueta de indústria: prédios, chaminés e janelas acesas
    if (this.map?.biome === 'industria') {
      const base = h * 0.8;
      for (let i = 0; i < 14; i++) {
        const bw = w * (0.025 + (hash2(i, 55) % 40) / 1000);
        const bh = h * (0.06 + (hash2(i, 61) % 90) / 1000);
        const bx = (i / 14) * w + ((hash2(i, 67) % 20) / 1000) * w;
        g.fillStyle = i % 2 === 0 ? '#1b2033' : '#141828';
        g.fillRect(bx, base - bh, bw, bh + h * 0.1);
        for (let wy = 0; wy < 4; wy++) {
          for (let wx = 0; wx < 2; wx++) {
            if (hash2(i * 10 + wy, wx + 71) % 3 === 0) {
              g.fillStyle = 'rgba(255,206,120,0.55)';
              g.fillRect(bx + bw * (0.22 + wx * 0.42), base - bh + bh * (0.18 + wy * 0.2), bw * 0.16, bh * 0.09);
            }
          }
        }
      }
      // Chaminés com fumaça
      for (let i = 0; i < 3; i++) {
        const cx = w * (0.16 + i * 0.3);
        const ch = h * 0.22;
        g.fillStyle = '#121624';
        g.fillRect(cx, base - ch, w * 0.012, ch);
        for (let p = 0; p < 4; p++) {
          g.fillStyle = `rgba(180,180,200,${0.13 - p * 0.03})`;
          g.beginPath();
          g.arc(cx + w * 0.006 + p * w * 0.012, base - ch - p * h * 0.03, h * (0.018 + p * 0.012), 0, Math.PI * 2);
          g.fill();
        }
      }
    }

    // Cordilheiras em camadas
    const ridge = (baseY: number, amp: number, seed: number, colorTop: string, colorBottom: string): void => {
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w + 8; x += 8) {
        const t = x / w;
        const y = baseY * h - (Math.sin(t * 6.0 + seed) * 0.5 + Math.sin(t * 13.0 + seed * 2.3) * 0.28 + Math.sin(t * 29.0 + seed * 4.1) * 0.12) * amp * h;
        g.lineTo(x, y);
      }
      g.lineTo(w, h);
      g.closePath();
      const lg = g.createLinearGradient(0, baseY * h - amp * h, 0, h);
      lg.addColorStop(0, colorTop);
      lg.addColorStop(1, colorBottom);
      g.fillStyle = lg;
      g.fill();
    };
    for (const rg of look.ridges) ridge(rg[0], rg[1], rg[2], rg[3], rg[4]);

    // Mesas do cânion
    if (this.map?.biome === 'canion') {
      for (let i = 0; i < 4; i++) {
        const mx = w * (0.08 + i * 0.25);
        const mw = w * (0.1 + (hash2(i, 91) % 50) / 1000);
        const top = h * (0.6 + (hash2(i, 97) % 50) / 1000);
        g.fillStyle = i % 2 === 0 ? '#31121a' : '#240d14';
        g.beginPath();
        g.moveTo(mx, top);
        g.lineTo(mx + mw, top);
        g.lineTo(mx + mw + w * 0.03, h * 0.86);
        g.lineTo(mx - w * 0.03, h * 0.86);
        g.closePath();
        g.fill();
      }
    }

    // Fundo escuro abaixo do horizonte: buracos no terreno mostram profundidade, não céu.
    const ug = g.createLinearGradient(0, h * 0.6, 0, h);
    ug.addColorStop(0, 'rgba(10,9,22,0)');
    ug.addColorStop(0.3, 'rgba(10,9,22,0.92)');
    ug.addColorStop(1, look.floor);
    g.fillStyle = ug;
    g.fillRect(0, h * 0.58, w, h * 0.42);
  }

  /** Atualiza na textura só as células alteradas desde o último quadro. */
  private paintTerrain(): void {
    const terrain = this.terrain!;
    const rect = terrain.drainDirty();
    if (!rect) return;
    this.minimapDirty = true;
    const W = terrain.widthCells;
    const H = terrain.heightCells;
    const x0 = Math.max(0, rect.x0 - 1);
    const y0 = Math.max(0, rect.y0 - 1);
    const x1 = Math.min(W - 1, rect.x1 + 1);
    const y1 = Math.min(H - 1, rect.y1 + 1);
    // Escrita byte a byte no Uint8ClampedArray: em WebView antigo (Chrome 66) a visão Uint32Array
    // sobre ImageData.data perde escritas, e o terreno saía cinza.
    const data = this.terrainImage.data;
    for (let cy = y0; cy <= y1; cy++) {
      const band = (Math.floor(cy / 11) % 2) === 0 ? 0 : -7;
      for (let cx = x0; cx <= x1; cx++) {
        const idx = cy * W + cx;
        const off = idx * 4;
        const m = terrain.cells[idx]!;
        if (m === Material.Empty) {
          data[off] = 0;
          data[off + 1] = 0;
          data[off + 2] = 0;
          data[off + 3] = 0;
          continue;
        }
        let r = 0;
        let g = 0;
        let b = 0;
        if (m === Material.Dirt) { r = 132 + band; g = 86 + band; b = 52 + band * 0.7; }
        else if (m === Material.Sand) { r = 204 + band; g = 166 + band; b = 96 + band * 0.7; }
        else if (m === Material.Ice) { r = 150 + band; g = 208 + band; b = 232 + band * 0.5; }
        else if (m === Material.Metal) { r = 122 + band; g = 132 + band; b = 148 + band; }
        else if (m === Material.Concrete) { r = 152 + band; g = 152 + band; b = 160 + band; }
        else { r = 54; g = 58; b = 74; }
        const noise = ((hash2(cx, cy) % 7) - 3) * 2.2;
        r += noise; g += noise; b += noise;
        const above = terrain.materialAt(cx, cy - 1);
        if (above === Material.Empty) {
          // Borda exposta: mais clara, como se pegasse a luz do sol.
          if (m === Material.Dirt) { r += 50; g += 38; b += 18; }
          else if (m === Material.Sand) { r += 30; g += 28; b += 16; }
          else if (m === Material.Ice) { r += 40; g += 30; b += 18; }
          else { r += 36; g += 36; b += 42; }
        } else if (terrain.materialAt(cx, cy + 1) === Material.Empty) {
          r -= 26; g -= 24; b -= 20;
        }
        if (m === Material.Ice) {
          const hsh = hash2(cx + 7, cy + 3) % 23;
          if (hsh === 0) { r = 236; g = 248; b = 255; }
          else if (hsh === 1) { r += 22; g += 22; b += 14; }
        } else if (m === Material.HardRock) {
          const hsh = hash2(cx + 5, cy + 9) % 17;
          if (hsh === 0) { r += 26; g += 26; b += 34; }
        }
        data[off] = clamp255(r);
        data[off + 1] = clamp255(g);
        data[off + 2] = clamp255(b);
        data[off + 3] = 255;
      }
    }
    this.tctx.putImageData(this.terrainImage, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }

  private drawAmbient(): void {
    const kind = this.look.particles;
    const w = this.cssW;
    const h = this.cssH;
    const t = this.time;
    const ctx = this.ctx;
    const count = 34;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const hs = hash2(i, kind === 'snow' ? 201 : kind === 'dust' ? 211 : 221);
      const hx = (hash2(i, hs % 100) % 1000) / 1000;
      const hy = (hash2(i, (hs >> 8) % 100) % 1000) / 1000;
      const speed = 0.35 + ((hs % 100) / 100) * 0.6;
      let x = hx * w;
      let y = hy * h;
      let size = 1.4;
      let color = 'rgba(255,190,120,0.5)';
      if (kind === 'snow') {
        y = (hy * h + t * 34 * speed) % (h + 10) - 5;
        x = (hx * w + Math.sin(t * 0.7 + i) * 14 + t * 12) % w;
        if (x < 0) x += w;
        size = 1.3 + ((hs >> 5) % 3) * 0.5;
        color = 'rgba(235,246,255,0.72)';
      } else if (kind === 'embers') {
        y = h - ((hy * h + t * 30 * speed) % (h + 10));
        x = (hx * w + Math.sin(t * 1.2 + i * 2.1) * 18) % w;
        if (x < 0) x += w;
        size = 1.2 + ((hs >> 5) % 3) * 0.4;
        color = `rgba(255,${150 + (i % 5) * 12},90,${0.3 + 0.35 * Math.sin(t * 3 + i)})`;
      } else if (kind === 'dust') {
        x = (hx * w + t * 46 * speed) % (w + 20) - 10;
        y = hy * h * 0.92;
        size = 1.2;
        color = 'rgba(255,226,180,0.22)';
      } else {
        y = (hy * h + t * 52 * speed) % (h + 10) - 5;
        x = (hx * w + Math.sin(t * 2 + i) * 8 + t * 20) % w;
        if (x < 0) x += w;
        size = 1.3;
        color = `rgba(255,${190 + (i % 4) * 14},120,${0.35 + 0.3 * Math.sin(t * 6 + i)})`;
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawMinimap(state: VisualState): void {
    const mm = this.minimap;
    const w = this.cssW;
    const mw = 158;
    const mh = Math.round((mw * mm.height) / mm.width);
    const x = w - mw - 12;
    const y = 104;
    if (this.minimapDirty) {
      this.minimapDirty = false;
      const c = mm.getContext('2d')!;
      c.fillStyle = '#0a0f22';
      c.fillRect(0, 0, mm.width, mm.height);
      c.drawImage(this.terrainCanvas, 0, 0, mm.width, mm.height);
    }
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.9;
    rr(ctx, x - 3, y - 3, mw + 6, mh + 6, 8);
    ctx.fillStyle = 'rgba(8,12,26,0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
    rr(ctx, x, y, mw, mh, 5);
    ctx.clip();
    ctx.drawImage(mm, x, y, mw, mh);
    const sx = mw / this.worldW;
    const sy = mh / this.worldH;
    for (const f of state.fighters) {
      if (!f.alive) continue;
      const fx = x + f.x * sx;
      const fy = y + f.y * sy;
      ctx.fillStyle = f.isPlayer ? '#7dffb0' : '#ff7a6b';
      ctx.strokeStyle = 'rgba(6,9,20,0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(fx, fy, f.active ? 4.4 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (f.active) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(fx, fy, 6.4 + Math.sin(this.time * 5) * 1.2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* ---------- veículos ---------- */

  private drawMarker(f: VisualFighter): void {
    const ctx = this.ctx;
    const bob = Math.sin(this.time * 4.2) * 3.5;
    const my = f.y - f.radius * 1.95 + bob;
    ctx.save();
    ctx.fillStyle = f.aiming ? '#ffd166' : '#ff9a6b';
    ctx.strokeStyle = 'rgba(8,12,26,0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(f.x, my + 15);
    ctx.lineTo(f.x - 11, my - 2);
    ctx.lineTo(f.x + 11, my - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawVehicle(f: VisualFighter): void {
    const ctx = this.ctx;
    const r = f.radius;
    const art = ART[f.vehicleId] ?? FALLBACK_ART;
    const pal = paletteFor(f.vehicleId, f.themeId);
    const sprite = buildVehicleSprite(f.vehicleId, f.themeId);

    ctx.save();
    ctx.translate(f.x, f.y);
    // Sombra
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.98, r * 1.3, r * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    // Brilho do veículo ativo
    if (f.active) {
      const pulse = 0.22 + 0.1 * Math.sin(this.time * 4.4);
      const gg = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 2.4);
      gg.addColorStop(0, f.aiming ? `rgba(255,209,102,${pulse.toFixed(3)})` : `rgba(255,150,107,${pulse.toFixed(3)})`);
      gg.addColorStop(1, 'rgba(255,209,102,0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    if (f.dir < 0) ctx.scale(-1, 1);
    ctx.drawImage(sprite, SPRITE_LEFT * r, SPRITE_TOP * r, SPRITE_W_UNITS * r, SPRITE_H_UNITS * r);
    ctx.restore();

    const ang = (f.angleDeg * Math.PI) / 180;
    drawBarrel(ctx, r, art.turret[0], art.turret[1], f.dir, ang, art.barrelLen, art.barrelW, pal);
    ctx.restore();
  }

  private drawWreck(f: VisualFighter): void {
    const ctx = this.ctx;
    const r = f.radius;
    const art = ART[f.vehicleId] ?? FALLBACK_ART;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.96, r * 1.25, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    // Casco queimado, inclinado
    ctx.save();
    ctx.rotate(-0.12 + Math.sin(f.x * 0.01) * 0.05);
    ctx.beginPath();
    art.hull.forEach(([hx, hy], i) => {
      const px = hx * r * f.dir;
      const py = (hy + 0.1) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = '#2a2c38';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.06);
    ctx.strokeStyle = 'rgba(8,10,18,0.8)';
    ctx.stroke();
    // Brasas e ferida aberta
    ctx.fillStyle = 'rgba(255,120,50,0.55)';
    ctx.beginPath();
    ctx.arc(-0.15 * r * f.dir, 0.18 * r, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Fumaça subindo do destroço
    for (let i = 0; i < 4; i++) {
      const ph = (this.time * 0.55 + i * 0.25) % 1;
      const sy = -r * 0.3 - ph * r * 2.5;
      const sx = Math.sin(i * 2.1 + this.time * 1.3 + ph * 3) * r * 0.35;
      ctx.fillStyle = `rgba(72,66,86,${(0.32 * (1 - ph)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r * (0.22 + ph * 0.42), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawAimGuide(f: VisualFighter): void {
    const ctx = this.ctx;
    const r = f.radius;
    const art = ART[f.vehicleId] ?? FALLBACK_ART;
    const ang = (f.angleDeg * Math.PI) / 180;
    const dx = Math.cos(ang) * f.dir;
    const dy = -Math.sin(ang);
    const px0 = f.x + art.turret[0] * r * f.dir;
    const py0 = f.y + art.turret[1] * r;
    const sx = px0 + dx * r * art.barrelLen;
    const sy = py0 + dy * r * art.barrelLen;
    const ex = px0 + dx * r * (art.barrelLen + 2.6);
    const ey = py0 + dy * r * (art.barrelLen + 2.6);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,214,102,0.55)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.setLineDash([10, 12]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);
    const nx = -dy;
    const ny = dx;
    ctx.fillStyle = 'rgba(255,214,102,0.8)';
    ctx.beginPath();
    ctx.moveTo(ex + dx * 14, ey + dy * 14);
    ctx.lineTo(ex + nx * 8, ey + ny * 8);
    ctx.lineTo(ex - nx * 8, ey - ny * 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ---------- projétil, explosão e textos ---------- */

  private drawShot(shot: ShotAnim): void {
    const ctx = this.ctx;
    const tr = shot.trail;
    for (let i = 0; i < tr.length; i++) {
      const p = tr[i]!;
      const k = (i + 1) / tr.length;
      ctx.fillStyle = `rgba(255,${Math.round(150 + 80 * k)},${Math.round(60 + 80 * k)},${(0.3 * k).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2 + 5.5 * k, 0, Math.PI * 2);
      ctx.fill();
    }
    const g = ctx.createRadialGradient(shot.x, shot.y, 0, shot.x, shot.y, 19);
    g.addColorStop(0, 'rgba(255,255,240,1)');
    g.addColorStop(0.35, 'rgba(255,210,110,0.95)');
    g.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(shot.x, shot.y, 19, 0, Math.PI * 2);
    ctx.fill();
    // Núcleo com rastro luminoso curto
    if (tr.length >= 2) {
      const prev = tr[tr.length - 2]!;
      const lg = ctx.createLinearGradient(prev.x, prev.y, shot.x, shot.y);
      lg.addColorStop(0, 'rgba(255,170,80,0)');
      lg.addColorStop(1, 'rgba(255,240,190,0.85)');
      ctx.strokeStyle = lg;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(shot.x, shot.y);
      ctx.stroke();
    }
  }

  private drawExplosion(e: ExplosionAnim): void {
    const ctx = this.ctx;
    const t = e.age;
    const life = 1.15;
    if (t >= life) return;
    const debris = e.debris ?? this.look.debris;

    // Clarão inicial
    const fp = Math.min(1, t / 0.26);
    const fr = e.radius * (0.35 + 0.9 * (1 - (1 - fp) * (1 - fp)));
    const fa = 1 - fp;
    if (fa > 0) {
      const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, fr);
      g.addColorStop(0, `rgba(255,255,236,${(0.98 * fa).toFixed(3)})`);
      g.addColorStop(0.35, `rgba(255,200,100,${(0.85 * fa).toFixed(3)})`);
      g.addColorStop(0.7, `rgba(255,120,45,${(0.5 * fa).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(e.x, e.y, fr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Anéis de choque
    for (let ring = 0; ring < 2; ring++) {
      const rp = Math.min(1, t / (0.42 + ring * 0.2));
      if (rp < 1) {
        ctx.strokeStyle = `rgba(255,${220 - ring * 40},${170 - ring * 50},${(0.5 * (1 - rp)).toFixed(3)})`;
        ctx.lineWidth = 5 * (1 - rp) + 1;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius * (0.45 + (1.0 + ring * 0.5) * rp), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Faíscas e brasas
    for (let i = 0; i < 30; i++) {
      const k = 1 - t / life;
      if (k <= 0) continue;
      const a = ((hash2(e.seed, i) % 3600) / 3600) * Math.PI * 2;
      const speed = e.radius * (0.9 + 1.8 * ((hash2(e.seed + 11, i) % 100) / 100));
      const px = e.x + Math.cos(a) * speed * t;
      const py = e.y + Math.sin(a) * speed * t + 0.5 * 150 * t * t;
      const color = i % 3 === 0
        ? `rgba(255,244,204,${(0.9 * k).toFixed(3)})`
        : i % 3 === 1
          ? `rgba(255,170,70,${(0.85 * k).toFixed(3)})`
          : `rgba(226,100,45,${(0.75 * k).toFixed(3)})`;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 3 + 6 * k, 0, Math.PI * 2);
      ctx.fill();
    }

    // Detritos do terreno (cor do bioma)
    for (let i = 0; i < 12; i++) {
      const k = 1 - t / life;
      if (k <= 0) continue;
      const a = -Math.PI * (0.12 + 0.76 * ((hash2(e.seed + 51, i) % 100) / 100));
      const speed = e.radius * (1.2 + 1.4 * ((hash2(e.seed + 59, i) % 100) / 100));
      const px = e.x + Math.cos(a) * speed * t;
      const py = e.y + Math.sin(a) * speed * t + 0.5 * 260 * t * t;
      const sz = 3 + ((hash2(e.seed + 61, i) % 4));
      ctx.fillStyle = `rgba(${debris[0]},${debris[1]},${debris[2]},${(0.9 * k).toFixed(3)})`;
      ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
    }

    // Fumaça
    for (let i = 0; i < 12; i++) {
      const k = Math.max(0, 1 - t / life);
      const a = ((hash2(e.seed + 23, i) % 1000) / 1000) * Math.PI * 2;
      const d = e.radius * (0.15 + 0.6 * ((hash2(e.seed + 37, i) % 100) / 100));
      const px = e.x + Math.cos(a) * d + Math.sin(i + t * 2) * 8;
      const py = e.y + Math.sin(a) * d * 0.6 - 44 * t;
      ctx.fillStyle = `rgba(58,52,72,${(0.36 * k).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, e.radius * (0.2 + 0.28 * (1 - k)), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawFloater(fl: Floater): void {
    const k = Math.min(1, fl.age / 1.15);
    if (k >= 1) return;
    const ctx = this.ctx;
    const size = Math.max(20, Math.round(16 / this.scale));
    ctx.save();
    ctx.globalAlpha = 1 - k * k;
    ctx.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = Math.max(3, size * 0.14);
    ctx.strokeStyle = 'rgba(8,10,22,0.85)';
    const y = fl.y - 18 - 46 * k;
    ctx.strokeText(fl.text, fl.x, y);
    ctx.fillStyle = fl.color;
    ctx.fillText(fl.text, fl.x, y);
    ctx.restore();
  }
}
