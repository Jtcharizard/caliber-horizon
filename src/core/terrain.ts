import type { BalanceDef, MapDef } from './content.ts';
import { Material } from './content.ts';
import { FIX_SCALE, clampInt, sinDeci } from './fixed.ts';

export { Material };

/** Percentual do raio da explosão que destrói cada material. 0 = indestrutível. */
export const MATERIAL_BLAST_FACTOR: readonly number[] = [0, 100, 125, 80, 45, 60, 0];

/** Maior fator da tabela, usado para limitar a área varrida. */
const MAX_BLAST_FACTOR = 125;

export interface DirtyRect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Grade de células do terreno. É a colisão oficial da partida. */
export class Terrain {
  readonly widthCells: number;
  readonly heightCells: number;
  readonly cellSize: number;
  readonly cells: Uint8Array;

  private dirty = false;
  private dirtyX0 = 0;
  private dirtyY0 = 0;
  private dirtyX1 = -1;
  private dirtyY1 = -1;

  constructor(widthCells: number, heightCells: number, cellSize: number) {
    this.widthCells = widthCells;
    this.heightCells = heightCells;
    this.cellSize = cellSize;
    this.cells = new Uint8Array(widthCells * heightCells);
  }

  /** Material da célula. Fora da grade: vazio acima e nas laterais, rocha dura abaixo do fundo. */
  materialAt(cx: number, cy: number): number {
    if (cx < 0 || cx >= this.widthCells || cy < 0) return Material.Empty;
    if (cy >= this.heightCells) return Material.HardRock;
    return this.cells[cy * this.widthCells + cx]!;
  }

  isSolid(cx: number, cy: number): boolean {
    return this.materialAt(cx, cy) !== Material.Empty;
  }

  /** Aplica uma explosão: remove as células destrutíveis dentro do raio efetivo de cada material. */
  explode(xFix: number, yFix: number, radiusUnits: number): number {
    const cellFix = this.cellSize * FIX_SCALE;
    const rFix = radiusUnits * FIX_SCALE;
    const reachMax = Math.floor((rFix * MAX_BLAST_FACTOR) / 100);
    const x0 = Math.max(0, Math.floor((xFix - reachMax) / cellFix));
    const x1 = Math.min(this.widthCells - 1, Math.floor((xFix + reachMax) / cellFix));
    const y0 = Math.max(0, Math.floor((yFix - reachMax) / cellFix));
    const y1 = Math.min(this.heightCells - 1, Math.floor((yFix + reachMax) / cellFix));
    let removed = 0;
    for (let cy = y0; cy <= y1; cy++) {
      const cyFix = cy * cellFix + (cellFix >> 1);
      const dy = cyFix - yFix;
      for (let cx = x0; cx <= x1; cx++) {
        const idx = cy * this.widthCells + cx;
        const m = this.cells[idx]!;
        if (m === Material.Empty) continue;
        const factor = MATERIAL_BLAST_FACTOR[m]!;
        if (factor <= 0) continue;
        const cxFix = cx * cellFix + (cellFix >> 1);
        const dx = cxFix - xFix;
        const reach = Math.floor((rFix * factor) / 100);
        if (dx * dx + dy * dy <= reach * reach) {
          this.cells[idx] = Material.Empty;
          removed++;
          this.markDirty(cx, cy);
        }
      }
    }
    return removed;
  }

  markDirty(cx: number, cy: number): void {
    if (!this.dirty) {
      this.dirty = true;
      this.dirtyX0 = cx;
      this.dirtyY0 = cy;
      this.dirtyX1 = cx;
      this.dirtyY1 = cy;
      return;
    }
    if (cx < this.dirtyX0) this.dirtyX0 = cx;
    if (cy < this.dirtyY0) this.dirtyY0 = cy;
    if (cx > this.dirtyX1) this.dirtyX1 = cx;
    if (cy > this.dirtyY1) this.dirtyY1 = cy;
  }

  markAllDirty(): void {
    this.dirty = true;
    this.dirtyX0 = 0;
    this.dirtyY0 = 0;
    this.dirtyX1 = this.widthCells - 1;
    this.dirtyY1 = this.heightCells - 1;
  }

  /** Retorna a área alterada desde a última chamada (para redesenhar só o que mudou). */
  drainDirty(): DirtyRect | null {
    if (!this.dirty) return null;
    const rect: DirtyRect = { x0: this.dirtyX0, y0: this.dirtyY0, x1: this.dirtyX1, y1: this.dirtyY1 };
    this.dirty = false;
    this.dirtyX1 = -1;
    this.dirtyY1 = -1;
    return rect;
  }
}

/** Gera o terreno original do mapa. Mesmo mapa e mesmos parâmetros = mesma grade. */
export function generateTerrain(map: MapDef, balance: BalanceDef): Terrain {
  const terrain = new Terrain(map.widthCells, map.heightCells, balance.cellSize);
  const W = map.widthCells;
  const H = map.heightCells;

  const surface = new Int32Array(W);
  for (let cx = 0; cx < W; cx++) {
    const phase = Math.floor((cx * 3600) / W);
    const hill1 = Math.round((map.hillAmp1Cells * sinDeci(phase + 300)) / FIX_SCALE);
    const phase2 = Math.floor((phase * 27) / 10) + 1400;
    const hill2 = Math.round((map.hillAmp2Cells * sinDeci(phase2 % 3600)) / FIX_SCALE);
    surface[cx] = map.baseRowCells - hill1 - hill2;
  }

  // Platôs planos onde os veículos nascem, com rampa suave até o relevo.
  for (const spawnX of map.spawnsXCells) {
    for (let cx = 0; cx < W; cx++) {
      const d = Math.abs(cx - spawnX);
      if (d <= map.plateauHalfWidthCells) {
        surface[cx] = map.plateauRowCells;
      } else if (d <= map.plateauHalfWidthCells + map.plateauSlopeCells) {
        const t = (d - map.plateauHalfWidthCells) / map.plateauSlopeCells;
        const smooth = t * t * (3 - 2 * t);
        surface[cx] = Math.round(map.plateauRowCells + (surface[cx]! - map.plateauRowCells) * smooth);
      }
    }
  }

  for (let cx = 0; cx < W; cx++) {
    const row = clampInt(surface[cx]!, 40, H - map.rockBottomCells - 10);
    for (let cy = row; cy < H; cy++) {
      const depth = cy - row;
      let m: number;
      if (cy >= H - map.rockBottomCells) m = Material.HardRock;
      else if (depth < map.topsoilCells) m = map.topsoilMaterial;
      else if (depth < map.topsoilCells + map.sandDepthCells) m = map.subMaterial;
      else m = map.topsoilMaterial;
      terrain.cells[cy * W + cx] = m;
    }
  }

  // Estruturas suspensas (pontes e plataformas) definidas no mapa.
  for (const p of map.platforms) {
    for (let cy = p.rowCell; cy < p.rowCell + p.heightCells && cy < H; cy++) {
      for (let cx = p.x0Cell; cx <= p.x1Cell && cx < W; cx++) {
        terrain.cells[cy * W + cx] = p.material;
      }
    }
  }

  terrain.markAllDirty();
  return terrain;
}

/** Linha da primeira célula sólida de uma coluna. */
export function surfaceRowAt(terrain: Terrain, cx: number): number {
  for (let cy = 0; cy < terrain.heightCells; cy++) {
    if (terrain.isSolid(cx, cy)) return cy;
  }
  return terrain.heightCells;
}

/** Linha da primeira célula sólida de uma coluna a partir de uma linha inicial. */
export function surfaceRowFrom(terrain: Terrain, cx: number, fromRow: number): number {
  for (let cy = Math.max(0, fromRow); cy < terrain.heightCells; cy++) {
    if (terrain.isSolid(cx, cy)) return cy;
  }
  return terrain.heightCells;
}
