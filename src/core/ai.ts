import type { Rng } from './rng.ts';
import type { WeaponDef } from './content.ts';
import { FIX_SCALE, clampInt } from './fixed.ts';
import {
  simulateShot,
  type BallisticEnv,
  type BallisticShooter,
  type BallisticTarget,
} from './ballistics.ts';
import type { Terrain } from './terrain.ts';

/** Ruído aplicado à melhor mira encontrada. Quanto maior, menos preciso o bot. */
export interface BotSkill {
  readonly id: string;
  readonly label: string;
  readonly angleNoiseDeci: number;
  readonly powerNoisePermille: number;
  /** Passo da busca em ângulo (décimos de grau) e em potência (permilagem). */
  readonly coarseAngleDeci: number;
  readonly coarsePowerPermille: number;
  /** Passo do refino fino ao redor da melhor mira; 0 desliga o refino. */
  readonly fineAngleDeci: number;
  readonly finePowerPermille: number;
}

export const BOT_SKILLS: Readonly<Record<string, BotSkill>> = {
  facil: {
    id: 'facil', label: 'Fácil', angleNoiseDeci: 80, powerNoisePermille: 150,
    coarseAngleDeci: 150, coarsePowerPermille: 150, fineAngleDeci: 0, finePowerPermille: 0,
  },
  normal: {
    id: 'normal', label: 'Normal', angleNoiseDeci: 30, powerNoisePermille: 60,
    coarseAngleDeci: 50, coarsePowerPermille: 50, fineAngleDeci: 25, finePowerPermille: 25,
  },
  dificil: {
    id: 'dificil', label: 'Difícil', angleNoiseDeci: 16, powerNoisePermille: 32,
    coarseAngleDeci: 50, coarsePowerPermille: 50, fineAngleDeci: 15, finePowerPermille: 15,
  },
  especialista: {
    id: 'especialista', label: 'Especialista', angleNoiseDeci: 7, powerNoisePermille: 16,
    coarseAngleDeci: 50, coarsePowerPermille: 50, fineAngleDeci: 10, finePowerPermille: 10,
  },
};

export const BOT_SKILL_STANDARD: BotSkill = BOT_SKILLS.normal!;
export const BOT_SKILL_ORDER: readonly string[] = ['facil', 'normal', 'dificil', 'especialista'];

export interface BotAim {
  readonly angleDeci: number;
  readonly powerPermille: number;
}

export interface BotAction extends BotAim {
  readonly weaponIndex: number;
}

export interface AiTarget extends BallisticTarget {
  readonly hostile: boolean;
  readonly hp: number;
}

export interface AiWeapon {
  readonly def: WeaponDef;
  /** Cargas restantes; -1 = uso livre. */
  readonly ammoLeft: number;
  readonly index: number;
}

interface Candidate {
  angleDeci: number;
  powerPermille: number;
  score: number;
  found: boolean;
}

/** Pontua uma trajetória simulada. Dano em inimigos vale muito; dano em aliados e em si é penalizado. */
function scoreShot(
  sim: ReturnType<typeof simulateShot>,
  weapon: WeaponDef,
  shooter: BallisticShooter,
  targets: readonly AiTarget[],
): { score: number; enemyDamage: number } {
  if (sim.impactKind !== 'terrain' && sim.impactKind !== 'vehicle') return { score: -100000, enemyDamage: 0 };
  let enemyDamage = 0;
  let friendlyDamage = 0;
  let kills = 0;
  for (const hit of sim.hits) {
    const tg = targets.find((t) => t.index === hit.index);
    if (hit.index === shooter.index) {
      friendlyDamage += hit.damage;
      continue;
    }
    if (tg && tg.hostile) {
      enemyDamage += hit.damage;
      if (hit.damage >= tg.hp) kills++;
    } else {
      friendlyDamage += hit.damage;
    }
  }
  let nearest = Infinity;
  for (const tg of targets) {
    if (!tg.hostile) continue;
    const dx = tg.xFix - sim.impactXFix;
    const dy = tg.yFix - sim.impactYFix;
    const d = Math.max(0, Math.sqrt(dx * dx + dy * dy) / FIX_SCALE - (tg.radiusFix + weapon.blastRadius * FIX_SCALE) / FIX_SCALE);
    if (d < nearest) nearest = d;
  }
  const proximity = nearest === Infinity ? 0 : Math.max(0, 180 - nearest) * 4;
  let score = enemyDamage * 1000 + kills * 50000 + proximity - friendlyDamage * 2500;
  // Economia de munição: não gastar carga limitada em tiro fraco.
  if (weapon.ammo >= 0 && enemyDamage < 14 && kills === 0) score -= 70000;
  // A segunda arma é limitada: preferir a primária quando o ganho é pequeno.
  if (weapon.ammo >= 0 && kills === 0) score -= 7000;
  return { score, enemyDamage };
}

function searchWeapon(
  terrain: Terrain,
  env: BallisticEnv,
  weapon: WeaponDef,
  shooter: BallisticShooter,
  targets: readonly AiTarget[],
  angleMinDeci: number,
  angleMaxDeci: number,
  coarseAngle: number,
  coarsePower: number,
): Candidate {
  const best: Candidate = { angleDeci: angleMinDeci, powerPermille: 500, score: -Infinity, found: false };
  for (let angleDeci = angleMinDeci; angleDeci <= angleMaxDeci; angleDeci += coarseAngle) {
    for (let powerPermille = 50; powerPermille <= 1000; powerPermille += coarsePower) {
      const sim = simulateShot({
        terrain, env, weapon, shooter, targets, angleDeci, powerPermille, recordPath: false,
      });
      const { score } = scoreShot(sim, weapon, shooter, targets);
      if (score > best.score) {
        best.score = score;
        best.angleDeci = angleDeci;
        best.powerPermille = powerPermille;
        best.found = true;
      }
    }
  }
  return best;
}

/**
 * Escolhe arma, ângulo e potência do bot testando candidatos na mesma simulação da partida.
 * Só considera ações legais: armas com carga e mira dentro dos limites do veículo.
 */
export function chooseBotAction(
  terrain: Terrain,
  env: BallisticEnv,
  weapons: readonly AiWeapon[],
  shooter: BallisticShooter,
  targets: readonly AiTarget[],
  angleMinDeci: number,
  angleMaxDeci: number,
  rng: Rng,
  skill: BotSkill,
): BotAction | null {
  const usable = weapons.filter((w) => w.ammoLeft !== 0);
  if (usable.length === 0) return null;

  let bestWeapon = usable[0]!;
  let best = { angleDeci: angleMinDeci, powerPermille: 500, score: -Infinity, found: false } as Candidate;

  for (const w of usable) {
    const cand = searchWeapon(
      terrain, env, w.def, shooter, targets, angleMinDeci, angleMaxDeci,
      skill.coarseAngleDeci, skill.coarsePowerPermille,
    );
    if (cand.score > best.score) {
      best = cand;
      bestWeapon = w;
    }
  }

  // Refino fino ao redor da melhor mira, só com a arma escolhida.
  if (skill.fineAngleDeci > 0 || skill.finePowerPermille > 0) {
    const a0 = Math.max(angleMinDeci, best.angleDeci - skill.coarseAngleDeci);
    const a1 = Math.min(angleMaxDeci, best.angleDeci + skill.coarseAngleDeci);
    const p0 = Math.max(50, best.powerPermille - skill.coarsePowerPermille);
    const p1 = Math.min(1000, best.powerPermille + skill.coarsePowerPermille);
    const sa = Math.max(1, skill.fineAngleDeci || skill.coarseAngleDeci);
    const sp = Math.max(1, skill.finePowerPermille || skill.coarsePowerPermille);
    for (let angleDeci = a0; angleDeci <= a1; angleDeci += sa) {
      for (let powerPermille = p0; powerPermille <= p1; powerPermille += sp) {
        const sim = simulateShot({
          terrain, env, weapon: bestWeapon.def, shooter, targets, angleDeci, powerPermille, recordPath: false,
        });
        const { score } = scoreShot(sim, bestWeapon.def, shooter, targets);
        if (score > best.score) {
          best.score = score;
          best.angleDeci = angleDeci;
          best.powerPermille = powerPermille;
        }
      }
    }
  }

  const angleDeci = clampInt(
    best.angleDeci + rng.nextInt(-skill.angleNoiseDeci, skill.angleNoiseDeci),
    angleMinDeci,
    angleMaxDeci,
  );
  const powerPermille = clampInt(
    best.powerPermille + rng.nextInt(-skill.powerNoisePermille, skill.powerNoisePermille),
    50,
    1000,
  );
  return { weaponIndex: bestWeapon.index, angleDeci, powerPermille };
}

/** Mira simples com a primeira arma disponível (compatibilidade e testes). */
export function chooseBotAim(
  terrain: Terrain,
  env: BallisticEnv,
  weapon: WeaponDef,
  shooter: BallisticShooter,
  targets: readonly BallisticTarget[],
  angleMinDeci: number,
  angleMaxDeci: number,
  rng: Rng,
  skill: BotSkill,
): BotAim {
  const aiTargets: AiTarget[] = targets.map((t) => ({
    ...t,
    hostile: t.index !== shooter.index,
    hp: 1000,
  }));
  const action = chooseBotAction(
    terrain, env, [{ def: weapon, ammoLeft: -1, index: 0 }], shooter, aiTargets,
    angleMinDeci, angleMaxDeci, rng, skill,
  );
  return { angleDeci: action ? action.angleDeci : angleMinDeci, powerPermille: action ? action.powerPermille : 500 };
}
