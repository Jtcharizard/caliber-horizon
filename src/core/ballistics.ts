import type { WeaponDef } from './content.ts';
import { FIX_SCALE, clampInt, cosDeci, mulDiv, sinDeci } from './fixed.ts';
import { Material, type Terrain } from './terrain.ts';

export interface BallisticEnv {
  readonly cellSize: number;
  readonly gravityPerTick: number;
  readonly windPerTick: number;
  readonly maxPowerVelocityPerTick: number;
  readonly maxShotTicks: number;
}

export interface BallisticShooter {
  readonly index: number;
  readonly xFix: number;
  readonly yFix: number;
  readonly radiusFix: number;
}

export interface BallisticTarget {
  readonly index: number;
  readonly xFix: number;
  readonly yFix: number;
  readonly radiusFix: number;
}

export type ImpactKind = 'terrain' | 'vehicle' | 'out' | 'timeout';

export interface RawHit {
  readonly index: number;
  readonly damage: number;
}

export interface ShotSimulation {
  /** Pontos da trajetória em ponto fixo, um par (x, y) por passo. O último ponto é o impacto. */
  readonly path: number[];
  readonly impactKind: ImpactKind;
  readonly impactXFix: number;
  readonly impactYFix: number;
  /** Índice do veículo atingido diretamente, ou -1. */
  readonly hitVehicleIndex: number;
  readonly hits: readonly RawHit[];
  /** Verdadeiro quando houve impacto e a explosão abre cratera. */
  readonly crater: boolean;
}

export interface ShotSimInput {
  readonly terrain: Terrain;
  readonly env: BallisticEnv;
  readonly weapon: WeaponDef;
  readonly shooter: BallisticShooter;
  /** Alvos vivos, incluindo o atirador (para permitir dano ao próprio veículo). */
  readonly targets: readonly BallisticTarget[];
  readonly angleDeci: number;
  readonly powerPermille: number;
  readonly recordPath: boolean;
}

/** O projétil só pode acertar o próprio atirador depois deste número de passos. */
const SELF_HIT_GRACE_TICKS = 30;

/**
 * Dano de uma explosão em cada alvo. Queda linear do centro até a borda do raio somado ao corpo do veículo.
 * Função pura, em inteiros: a mesma entrada dá a mesma saída no cliente e no servidor.
 */
export function computeBlastHits(
  weapon: WeaponDef,
  xFix: number,
  yFix: number,
  targets: readonly BallisticTarget[],
): RawHit[] {
  const out: RawHit[] = [];
  const rFix = weapon.blastRadius * FIX_SCALE;
  for (const tg of targets) {
    const dx = tg.xFix - xFix;
    const dy = tg.yFix - yFix;
    const dist = Math.floor(Math.sqrt(dx * dx + dy * dy));
    const edge = dist - tg.radiusFix;
    if (edge >= rFix) continue;
    const factor = edge <= 0 ? 1000 : 1000 - Math.floor((edge * 1000) / rFix);
    const damage = Math.floor((weapon.damage * factor + 500) / 1000);
    if (damage > 0) out.push({ index: tg.index, damage });
  }
  return out;
}

/** Simula o voo de um projétil até o impacto. Não altera o terreno nem os veículos. */
export function simulateShot(input: ShotSimInput): ShotSimulation {
  const { terrain, env, weapon, shooter, targets, recordPath } = input;
  const cellFix = env.cellSize * FIX_SCALE;
  const angleDeci = input.angleDeci;
  const power = clampInt(input.powerPermille, 0, 1000);

  const v0 = Math.round((power * env.maxPowerVelocityPerTick * FIX_SCALE) / 1000);
  let vx = mulDiv(v0, cosDeci(angleDeci), FIX_SCALE);
  let vy = -mulDiv(v0, sinDeci(angleDeci), FIX_SCALE);

  // Boca do cano: fora do corpo do veículo.
  const muzzleOffset = shooter.radiusFix + 2 * FIX_SCALE;
  let x = shooter.xFix + mulDiv(cosDeci(angleDeci), muzzleOffset, FIX_SCALE);
  let y = shooter.yFix - mulDiv(sinDeci(angleDeci), muzzleOffset, FIX_SCALE);

  const path: number[] = [];
  let kind: ImpactKind = 'timeout';
  let impactX = x;
  let impactY = y;
  let hitVehicle = -1;
  let finished = false;

  for (let t = 1; t <= env.maxShotTicks && !finished; t++) {
    vx += env.windPerTick;
    vy += env.gravityPerTick;
    const nx = x + vx;
    const ny = y + vy;
    const dx = nx - x;
    const dy = ny - y;

    // Amostragem ao longo do passo para não atravessar terreno fino em alta velocidade.
    const maxStep = Math.max(Math.abs(dx), Math.abs(dy));
    const samples = Math.max(1, Math.ceil(maxStep / (cellFix >> 1)));
    for (let s = 1; s <= samples; s++) {
      const px = x + Math.round((dx * s) / samples);
      const py = y + Math.round((dy * s) / samples);
      const cx = Math.floor(px / cellFix);
      const cy = Math.floor(py / cellFix);

      if (cx < 0 || cx >= terrain.widthCells || cy >= terrain.heightCells) {
        kind = 'out';
        impactX = px;
        impactY = py;
        finished = true;
        break;
      }
      if (cy >= 0 && terrain.materialAt(cx, cy) !== Material.Empty) {
        kind = 'terrain';
        impactX = px;
        impactY = py;
        finished = true;
        break;
      }
      for (const tg of targets) {
        if (tg.index === shooter.index && t < SELF_HIT_GRACE_TICKS) continue;
        const tx = px - tg.xFix;
        const ty = py - tg.yFix;
        if (tx * tx + ty * ty <= tg.radiusFix * tg.radiusFix) {
          kind = 'vehicle';
          impactX = px;
          impactY = py;
          hitVehicle = tg.index;
          finished = true;
          break;
        }
      }
      if (finished) break;
    }

    x = finished ? impactX : nx;
    y = finished ? impactY : ny;
    if (recordPath) path.push(x, y);
  }

  const crater = kind === 'terrain' || kind === 'vehicle';
  const hits = crater ? computeBlastHits(weapon, impactX, impactY, targets) : [];
  return {
    path,
    impactKind: kind,
    impactXFix: impactX,
    impactYFix: impactY,
    hitVehicleIndex: hitVehicle,
    hits,
    crater,
  };
}
