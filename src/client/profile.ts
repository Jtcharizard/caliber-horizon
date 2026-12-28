import type { GameContent } from '../core/content.ts';

/** Perfil local do jogador: progressão só cosmética, guardada no aparelho. */
export interface Profile {
  version: number;
  credits: number;
  xp: number;
  level: number;
  battles: number;
  wins: number;
  draws: number;
  damage: number;
  owned: string[];
  equipped: string;
  sound: boolean;
}

export interface BattleRewardInput {
  readonly won: boolean;
  readonly draw: boolean;
  readonly damage: number;
}

export interface BattleReward {
  readonly credits: number;
  readonly xp: number;
  readonly levelBefore: number;
  readonly levelAfter: number;
  readonly leveledUp: boolean;
}

const STORAGE_KEY = 'caliber-horizon-profile-v1';

function defaultProfile(): Profile {
  return {
    version: 1,
    credits: 0,
    xp: 0,
    level: 1,
    battles: 0,
    wins: 0,
    draws: 0,
    damage: 0,
    owned: ['padrao'],
    equipped: 'padrao',
    sound: true,
  };
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadProfile(): Profile {
  const base = defaultProfile();
  const store = storage();
  if (!store) return base;
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return base;
    const data = JSON.parse(raw) as Partial<Profile>;
    if (typeof data !== 'object' || data === null) return base;
    const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);
    return {
      version: 1,
      credits: num(data.credits, 0),
      xp: num(data.xp, 0),
      level: Math.max(1, num(data.level, 1)),
      battles: num(data.battles, 0),
      wins: num(data.wins, 0),
      draws: num(data.draws, 0),
      damage: num(data.damage, 0),
      owned: Array.isArray(data.owned) ? data.owned.filter((x): x is string => typeof x === 'string') : base.owned,
      equipped: typeof data.equipped === 'string' ? data.equipped : 'padrao',
      sound: data.sound !== false,
    };
  } catch {
    return base;
  }
}

export function saveProfile(profile: Profile): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Armazenamento cheio ou bloqueado: o jogo continua sem salvar.
  }
}

/** Aplica a recompensa de uma partida e devolve o que foi ganho. */
export function applyBattleReward(content: GameContent, profile: Profile, input: BattleRewardInput): BattleReward {
  const eco = content.balance.economy;
  const baseCredits = input.draw ? eco.drawCredits : input.won ? eco.winCredits : eco.loseCredits;
  const credits = baseCredits + Math.max(0, Math.floor(input.damage)) * eco.creditPerDamage;
  const xp = (input.draw ? Math.round((eco.winXp + eco.loseXp) / 2) : input.won ? eco.winXp : eco.loseXp);
  const levelBefore = profile.level;
  profile.credits += credits;
  profile.battles += 1;
  if (input.draw) profile.draws += 1;
  else if (input.won) profile.wins += 1;
  profile.damage += Math.max(0, Math.floor(input.damage));
  profile.xp += xp;
  while (profile.xp >= eco.xpPerLevel) {
    profile.xp -= eco.xpPerLevel;
    profile.level += 1;
  }
  return { credits, xp, levelBefore, levelAfter: profile.level, leveledUp: profile.level > levelBefore };
}

export function buyCosmetic(profile: Profile, itemId: string, cost: number): boolean {
  if (profile.owned.includes(itemId)) return false;
  if (profile.credits < cost) return false;
  profile.credits -= cost;
  profile.owned.push(itemId);
  return true;
}

export function equipCosmetic(profile: Profile, itemId: string): boolean {
  if (!profile.owned.includes(itemId)) return false;
  profile.equipped = itemId;
  return true;
}
