import type { GameContent, MapDef, VehicleDef, WeaponDef } from './content.ts';
import { FIX_SCALE, clampInt } from './fixed.ts';
import { Rng } from './rng.ts';
import { generateTerrain, surfaceRowAt, surfaceRowFrom, Terrain } from './terrain.ts';
import {
  simulateShot,
  type BallisticEnv,
  type BallisticTarget,
  type ImpactKind,
} from './ballistics.ts';
import {
  BOT_SKILL_STANDARD,
  chooseBotAction,
  type AiTarget,
  type AiWeapon,
  type BotAction,
  type BotSkill,
} from './ai.ts';

export interface FighterState {
  readonly index: number;
  readonly vehicleId: string;
  readonly name: string;
  readonly team: number;
  readonly def: VehicleDef;
  readonly weapons: readonly [WeaponDef, WeaponDef];
  readonly isBot: boolean;
  xFix: number;
  yFix: number;
  readonly radiusFix: number;
  readonly maxHp: number;
  hp: number;
  alive: boolean;
  angleDeci: number;
  powerPermille: number;
  /** Arma selecionada nesta tentativa de turno: 0 = livre, 1 = limitada. */
  weaponIndex: number;
  /** Cargas restantes por arma; -1 = uso livre. */
  ammoLeft: number[];
  /** Combustível restante neste turno, em unidades de distância. */
  fuel: number;
  /** Pontos de ação restantes neste turno. */
  pa: number;
  /** Estatísticas da partida. */
  shots: number;
  damageDealt: number;
  kills: number;
}

export type MatchPhase = 'aiming' | 'resolving' | 'finished';

export interface ShotHitInfo {
  readonly index: number;
  readonly vehicleId: string;
  readonly damage: number;
  readonly hpAfter: number;
  readonly destroyed: boolean;
}

export interface FallInfo {
  readonly index: number;
  readonly fromYFix: number;
  readonly toYFix: number;
  readonly fallUnits: number;
  readonly damage: number;
  readonly hpAfter: number;
  readonly destroyed: boolean;
}

export interface ShotResolution {
  readonly shooterIndex: number;
  readonly weaponId: string;
  readonly weaponIndex: number;
  /** Trajetória em ponto fixo [x0, y0, x1, y1, ...], um par por passo. */
  readonly path: number[];
  readonly impactKind: ImpactKind;
  readonly impactXFix: number;
  readonly impactYFix: number;
  readonly hits: ShotHitInfo[];
  /** Queda de veículos sem apoio depois da explosão. */
  readonly falls: FallInfo[];
  /** Raio da cratera em unidades de mundo, ou 0 se não houve explosão. */
  readonly craterRadiusUnits: number;
  /** Índice do vencedor; -1 em empate; null se a partida continua. */
  readonly winnerIndex: number | null;
  /** Equipe vencedora; -1 em empate; null se a partida continua. */
  readonly winnerTeam: number | null;
  readonly draw: boolean;
}

export interface AdvanceTurnInfo {
  readonly finished: boolean;
  readonly winnerIndex: number | null;
  readonly winnerTeam: number | null;
  readonly draw: boolean;
  readonly turnIndex: number;
}

export interface MoveResult {
  readonly movedUnits: number;
  readonly xFix: number;
  readonly yFix: number;
  readonly fuelLeft: number;
  readonly paLeft: number;
}

export interface FighterConfig {
  readonly vehicleId: string;
  readonly team: number;
  readonly isBot?: boolean;
  readonly botSkill?: BotSkill;
}

export interface MatchConfig {
  readonly mapId: string;
  readonly fighters: readonly FighterConfig[];
  readonly seed?: number;
}

/* ---------- montagem de partidas ---------- */

export interface LineupEntry {
  readonly vehicleId: string;
  readonly team: number;
  readonly isBot: boolean;
}

export type GameMode = 'duel' | 'teams' | 'ffa';

export interface LineupOptions {
  readonly playerVehicleId: string;
  readonly mode: GameMode;
  /** Tamanho de cada equipe nos modos de equipe (2, 3 ou 4). */
  readonly teamSize?: number;
  /** Total de participantes no todos contra todos (2 a 8). */
  readonly ffaCount?: number;
  readonly botSkill: BotSkill;
}

/**
 * Monta a lista de participantes e o mapa de times.
 * O jogador é o índice 0 e fica no time 0. Duas equipes usam times 0 e 1; FFA dá um time por veículo.
 */
export function buildLineup(content: GameContent, options: LineupOptions): FighterConfig[] {
  const ids = [...content.vehicles.keys()];
  const pickBotVehicle = (n: number): string => ids[(n + 1) % ids.length]!;
  const bot = (vehicleId: string, team: number): FighterConfig => ({
    vehicleId, team, isBot: true, botSkill: options.botSkill,
  });
  if (options.mode === 'duel') {
    return [
      { vehicleId: options.playerVehicleId, team: 0, isBot: false },
      bot(options.playerVehicleId === 'baluarte' ? 'lince' : 'baluarte', 1),
    ];
  }
  if (options.mode === 'teams') {
    const size = clampInt(options.teamSize ?? 2, 2, 4);
    const out: FighterConfig[] = [{ vehicleId: options.playerVehicleId, team: 0, isBot: false }];
    for (let i = 1; i < size; i++) out.push(bot(pickBotVehicle(i), 0));
    for (let i = 0; i < size; i++) out.push(bot(pickBotVehicle(size + i), 1));
    return out;
  }
  const count = clampInt(options.ffaCount ?? 4, 2, 8);
  const out: FighterConfig[] = [{ vehicleId: options.playerVehicleId, team: 0, isBot: false }];
  for (let i = 1; i < count; i++) out.push(bot(pickBotVehicle(i), i));
  return out;
}

/** Escolhe as colunas de nascimento para cada participante, respeitando os lados do mapa. */
function assignSpawns(map: MapDef, fighters: readonly FighterConfig[]): number[] {
  const spawns = map.spawnsXCells;
  const half = spawns.length / 2;
  const teams = [...new Set(fighters.map((f) => f.team))].sort((a, b) => a - b);
  const result: number[] = new Array(fighters.length).fill(0);
  if (teams.length === 2) {
    for (const fi of [0, 1]) {
      const team = teams[fi]!;
      const members = fighters.map((f, i) => ({ f, i })).filter((m) => m.f.team === team);
      for (let k = 0; k < members.length; k++) {
        // Equipe 0 sai da esquerda para o centro; equipe 1 da direita para o centro.
        const slot = fi === 0 ? k : spawns.length - 1 - k;
        const clampedSlot = fi === 0 ? Math.min(slot, half - 1) : Math.max(slot, half);
        result[members[k]!.i] = spawns[clampedSlot]!;
      }
    }
    return result;
  }
  // Mais de duas equipes (todos contra todos): alterna lados, de fora para dentro.
  let left = 0;
  let right = spawns.length - 1;
  fighters.forEach((_, i) => {
    if (i % 2 === 0) result[i] = spawns[Math.min(left++, half - 1)]!;
    else result[i] = spawns[Math.max(right--, half)]!;
  });
  return result;
}

/**
 * Partida por turnos de 2 a 8 participantes. Fonte única das regras: mira, movimento, PA, combustível,
 * munição, disparo, dano, cratera, queda, vento, iniciativa e fim de partida.
 * O tempo de turno é controlado pelo chamador com tickSecond() (o servidor usará o mesmo relógio).
 */
export class Match {
  readonly seed: number;
  readonly mapDef: MapDef;
  readonly terrain: Terrain;
  readonly fighters: FighterState[];
  /** Ordem de iniciativa (índices dos participantes). */
  readonly order: number[];

  turnIndex = 0;
  turnNumber = 1;
  turnSecondsLeft: number;
  windPerTick: number;
  phase: MatchPhase = 'aiming';
  winnerIndex: number | null = null;
  winnerTeam: number | null = null;
  draw = false;

  private readonly content: GameContent;
  private readonly rng: Rng;
  private readonly botRng: Rng;
  private lastResolution: ShotResolution | null = null;

  constructor(content: GameContent, config: MatchConfig) {
    const map = content.maps.get(config.mapId);
    if (!map) throw new Error(`Mapa desconhecido: ${config.mapId}`);
    if (config.fighters.length < 2 || config.fighters.length > 8) {
      throw new Error('A partida precisa de 2 a 8 participantes');
    }
    if (teamForcesInvalid(config.fighters)) throw new Error('Times inválidos: use duas equipes ou um time por participante');

    const balance = content.balance;
    this.content = content;
    this.mapDef = map;
    this.seed = config.seed ?? map.seed;
    this.rng = new Rng(this.seed);
    this.botRng = new Rng((this.seed ^ 0x5bd1e995) >>> 0);
    this.terrain = generateTerrain(map, balance);
    this.botSkills = new Map();
    config.fighters.forEach((cfg, i) => {
      if (cfg.isBot) this.botSkills!.set(i, cfg.botSkill ?? BOT_SKILL_STANDARD);
    });

    const spawnColumns = assignSpawns(map, config.fighters);
    const cellFix = balance.cellSize * FIX_SCALE;
    this.fighters = config.fighters.map((cfg, i) => {
      const def = content.vehicles.get(cfg.vehicleId);
      if (!def) throw new Error(`Veículo desconhecido: ${cfg.vehicleId}`);
      const w0 = content.weapons.get(def.weaponIds[0]);
      const w1 = content.weapons.get(def.weaponIds[1]);
      if (!w0 || !w1) throw new Error(`Arma desconhecida do veículo: ${def.id}`);
      const spawnXCell = spawnColumns[i]!;
      const groundRow = surfaceRowAt(this.terrain, spawnXCell);
      const radiusFix = def.radius * FIX_SCALE;
      const xFix = spawnXCell * cellFix + (cellFix >> 1);
      const yFix = groundRow * cellFix - radiusFix;
      return {
        index: i,
        vehicleId: def.id,
        name: def.name,
        team: cfg.team,
        def,
        weapons: [w0, w1] as const,
        isBot: cfg.isBot ?? false,
        xFix,
        yFix,
        radiusFix,
        maxHp: def.maxHp,
        hp: def.maxHp,
        alive: true,
        angleDeci: clampInt(450, def.angleMinDeci, def.angleMaxDeci),
        powerPermille: 600,
        weaponIndex: 0,
        ammoLeft: [w0.ammo, w1.ammo],
        fuel: def.fuel,
        pa: balance.paPerTurn,
        shots: 0,
        damageDealt: 0,
        kills: 0,
      };
    });

    // Iniciativa: ordem sorteada; o jogador (índice 0) começa para não abrir com o bot atirando.
    let order = this.fighters.map((f) => f.index);
    for (let i = order.length - 1; i > 0; i--) {
      const j = this.rng.nextInt(0, i);
      const tmp = order[i]!;
      order[i] = order[j]!;
      order[j] = tmp;
    }
    const zeroPos = order.indexOf(0);
    order = order.slice(zeroPos).concat(order.slice(0, zeroPos));
    this.order = order;
    this.turnIndex = order[0]!;

    this.turnSecondsLeft = balance.turnSeconds;
    this.windPerTick = this.rollWind();
    // Garante que todos nasçam apoiados (plataformas do mapa podem cobrir o platô).
    for (const f of this.fighters) this.dropToGround(f);
  }

  get currentFighter(): FighterState {
    return this.fighters[this.turnIndex]!;
  }

  /** Equipe do jogador (índice 0). */
  get playerTeam(): number {
    return this.fighters[0]!.team;
  }

  /** Muda a mira do veículo da vez. Valores fora dos limites são ajustados aos limites. */
  aim(angleDeci: number, powerPermille: number): void {
    if (this.phase !== 'aiming') return;
    const f = this.currentFighter;
    if (!f.alive) return;
    f.angleDeci = clampInt(Math.round(angleDeci), f.def.angleMinDeci, f.def.angleMaxDeci);
    f.powerPermille = clampInt(Math.round(powerPermille), 0, 1000);
  }

  /** Seleciona a arma do veículo da vez. Arma sem carga ou índice inválido é recusada. */
  selectWeapon(index: number): boolean {
    if (this.phase !== 'aiming') return false;
    const f = this.currentFighter;
    if (!f.alive || (index !== 0 && index !== 1)) return false;
    if (f.ammoLeft[index] === 0) return false;
    f.weaponIndex = index;
    return true;
  }

  /**
   * Move o veículo da vez uma ação para a esquerda (-1) ou direita (+1).
   * Gasta combustível pela distância e um custo fixo de PA. Para em terreno íngreme, no combustível
   * ou na borda do mapa. Retorna null se a ação não for possível.
   */
  move(direction: -1 | 1): MoveResult | null {
    if (this.phase !== 'aiming') return null;
    const f = this.currentFighter;
    const bal = this.content.balance;
    if (!f.alive || f.pa < bal.moveCostPa || f.fuel <= 0) return null;
    const cellFix = bal.cellSize * FIX_SCALE;
    const stepFix = bal.moveStepUnits * FIX_SCALE;
    const worldWFix = this.mapDef.widthCells * cellFix;
    const maxDistFix = Math.min(bal.moveUnits, f.fuel) * FIX_SCALE;
    const climbFix = f.def.climb * FIX_SCALE;
    // A busca começa um pouco acima do solo: um barranco mais alto que `climb` aparece como parede.
    const climbRows = Math.ceil(f.def.climb / bal.cellSize) + 1;
    const minX = f.radiusFix;
    const maxX = worldWFix - f.radiusFix;
    let movedFix = 0;
    let x = f.xFix;
    let y = f.yFix;
    while (movedFix + stepFix <= maxDistFix) {
      const nx = x + direction * stepFix;
      if (nx < minX || nx > maxX) break;
      const col = Math.floor(nx / cellFix);
      const row = surfaceRowFrom(this.terrain, col, Math.floor((y + f.radiusFix) / cellFix) - climbRows);
      if (row >= this.terrain.heightCells) break;
      const ny = row * cellFix - f.radiusFix;
      // Subir demais em um passo curto = parede ou barranco: bloqueia.
      if (ny < y - climbFix) break;
      x = nx;
      y = ny;
      movedFix += stepFix;
    }
    if (movedFix <= 0) return null;
    const movedUnits = Math.floor(movedFix / FIX_SCALE);
    f.xFix = x;
    f.yFix = y;
    f.fuel = Math.max(0, f.fuel - movedUnits);
    f.pa = Math.max(0, f.pa - bal.moveCostPa);
    return { movedUnits, xFix: x, yFix: y, fuelLeft: f.fuel, paLeft: f.pa };
  }

  /** Resolve o disparo do veículo da vez por inteiro: voo, impacto, cratera, dano, queda e vencedor. */
  fire(): ShotResolution | null {
    if (this.phase !== 'aiming') return null;
    const shooter = this.currentFighter;
    const bal = this.content.balance;
    if (!shooter.alive || shooter.pa < bal.fireCostPa) return null;
    const weapon = shooter.weapons[shooter.weaponIndex]!;
    if (shooter.ammoLeft[shooter.weaponIndex] === 0) return null;

    shooter.pa = Math.max(0, shooter.pa - bal.fireCostPa);
    if (shooter.ammoLeft[shooter.weaponIndex]! >= 0) {
      shooter.ammoLeft[shooter.weaponIndex] = shooter.ammoLeft[shooter.weaponIndex]! - 1;
    }
    shooter.shots += 1;

    const targets: BallisticTarget[] = this.fighters
      .filter((f) => f.alive)
      .map((f) => ({ index: f.index, xFix: f.xFix, yFix: f.yFix, radiusFix: f.radiusFix }));

    const sim = simulateShot({
      terrain: this.terrain,
      env: this.env(),
      weapon,
      shooter: {
        index: shooter.index,
        xFix: shooter.xFix,
        yFix: shooter.yFix,
        radiusFix: shooter.radiusFix,
      },
      targets,
      angleDeci: shooter.angleDeci,
      powerPermille: shooter.powerPermille,
      recordPath: true,
    });

    let craterRadiusUnits = 0;
    if (sim.crater) {
      this.terrain.explode(sim.impactXFix, sim.impactYFix, weapon.blastRadius);
      craterRadiusUnits = weapon.blastRadius;
    }

    const hits: ShotHitInfo[] = [];
    for (const raw of sim.hits) {
      const f = this.fighters[raw.index];
      if (!f || !f.alive) continue;
      f.hp = Math.max(0, f.hp - raw.damage);
      if (f.index !== shooter.index) shooter.damageDealt += raw.damage;
      const destroyed = f.hp === 0;
      if (destroyed) {
        f.alive = false;
        if (f.index !== shooter.index) shooter.kills += 1;
      }
      hits.push({ index: f.index, vehicleId: f.vehicleId, damage: raw.damage, hpAfter: f.hp, destroyed });
    }

    // Veículos sem apoio depois da explosão caem e podem sofrer dano de queda.
    const falls = craterRadiusUnits > 0 ? this.settleFighters() : [];
    for (const fall of falls) {
      if (fall.index === shooter.index) continue;
      const victim = this.fighters[fall.index]!;
      // A queda é dano ambiental; conta para o atirador que abriu a cratera.
      if (!victim.alive && fall.destroyed) shooter.kills += 1;
    }

    this.updateWinner();

    const resolution: ShotResolution = {
      shooterIndex: shooter.index,
      weaponId: weapon.id,
      weaponIndex: shooter.weaponIndex,
      path: sim.path,
      impactKind: sim.impactKind,
      impactXFix: sim.impactXFix,
      impactYFix: sim.impactYFix,
      hits,
      falls,
      craterRadiusUnits,
      winnerIndex: this.winnerIndex,
      winnerTeam: this.winnerTeam,
      draw: this.draw,
    };
    this.lastResolution = resolution;
    this.phase = 'resolving';
    return resolution;
  }

  /** Encerra o turno sem disparar (desistir do tiro ou ficar sem PA). */
  passTurn(): boolean {
    if (this.phase !== 'aiming') return false;
    if (!this.currentFighter.alive) return false;
    this.lastResolution = null;
    this.phase = 'resolving';
    return true;
  }

  /**
   * Passa para o próximo turno depois do resultado (disparo, desistência ou tempo esgotado).
   * Sorteia novo vento, reinicia o relógio, PA e combustível do próximo veículo.
   */
  advanceTurn(): AdvanceTurnInfo {
    if (this.phase !== 'resolving') throw new Error('advanceTurn chamado fora da fase de resolução');
    if (this.winnerIndex !== null) {
      this.phase = 'finished';
      return {
        finished: true,
        winnerIndex: this.winnerIndex,
        winnerTeam: this.winnerTeam,
        draw: this.draw,
        turnIndex: this.turnIndex,
      };
    }
    const next = this.nextAliveInOrder();
    if (next < 0) {
      this.winnerIndex = -1;
      this.winnerTeam = -1;
      this.draw = true;
      this.phase = 'finished';
      return { finished: true, winnerIndex: -1, winnerTeam: -1, draw: true, turnIndex: this.turnIndex };
    }
    this.lastResolution = null;
    this.turnIndex = next;
    this.turnNumber += 1;
    this.turnSecondsLeft = this.content.balance.turnSeconds;
    this.windPerTick = this.rollWind();
    const f = this.currentFighter;
    f.pa = this.content.balance.paPerTurn;
    f.fuel = f.def.fuel;
    f.weaponIndex = f.ammoLeft[0] === 0 ? 1 : 0;
    this.phase = 'aiming';
    return { finished: false, winnerIndex: null, winnerTeam: null, draw: false, turnIndex: this.turnIndex };
  }

  /** Relógio de turno: chame uma vez por segundo durante a mira. Retorna true se o tempo acabou. */
  tickSecond(): boolean {
    if (this.phase !== 'aiming') return false;
    this.turnSecondsLeft -= 1;
    if (this.turnSecondsLeft <= 0) {
      this.turnSecondsLeft = 0;
      this.lastResolution = null;
      this.phase = 'resolving';
      return true;
    }
    return false;
  }

  /** Ação sugerida pelo bot para o veículo da vez: arma, ângulo e potência. */
  botAction(): BotAction | null {
    if (this.phase !== 'aiming') return null;
    const shooter = this.currentFighter;
    if (!shooter.alive) return null;
    const targets: AiTarget[] = this.fighters
      .filter((f) => f.alive)
      .map((f) => ({
        index: f.index,
        xFix: f.xFix,
        yFix: f.yFix,
        radiusFix: f.radiusFix,
        hostile: f.team !== shooter.team,
        hp: f.hp,
      }));
    const weapons: AiWeapon[] = shooter.weapons.map((def, index) => ({
      def,
      ammoLeft: shooter.ammoLeft[index]!,
      index,
    }));
    const skill = shooter.isBot ? this.botSkillFor(shooter.index) : BOT_SKILL_STANDARD;
    return chooseBotAction(
      this.terrain,
      this.env(),
      weapons,
      { index: shooter.index, xFix: shooter.xFix, yFix: shooter.yFix, radiusFix: shooter.radiusFix },
      targets,
      shooter.def.angleMinDeci,
      shooter.def.angleMaxDeci,
      this.botRng,
      skill,
    );
  }

  /** Última resolução produzida por fire(), enquanto a animação não termina. */
  get pendingResolution(): ShotResolution | null {
    return this.lastResolution;
  }

  private botSkillFor(index: number): BotSkill {
    const skills = this.botSkills;
    return skills?.get(index) ?? BOT_SKILL_STANDARD;
  }

  private readonly botSkills: Map<number, BotSkill> | null;

  private nextAliveInOrder(): number {
    const start = this.order.indexOf(this.turnIndex);
    for (let k = 1; k <= this.order.length; k++) {
      const idx = this.order[(start + k) % this.order.length]!;
      const f = this.fighters[idx]!;
      if (f.alive && idx !== this.turnIndex) return idx;
    }
    return -1;
  }

  /** Deriva cada veículo até o apoio mais próximo abaixo e aplica dano de queda. */
  private settleFighters(): FallInfo[] {
    const falls: FallInfo[] = [];
    const bal = this.content.balance;
    for (const f of this.fighters) {
      if (!f.alive) continue;
      const fromY = f.yFix;
      this.dropToGround(f);
      const fallFix = f.yFix - fromY;
      if (fallFix <= FIX_SCALE) continue;
      const fallUnits = Math.floor(fallFix / FIX_SCALE);
      const damage = fallUnits > bal.fallSafeUnits
        ? Math.floor((fallUnits - bal.fallSafeUnits) * bal.fallDamagePerUnit)
        : 0;
      if (damage > 0) {
        f.hp = Math.max(0, f.hp - damage);
        const destroyed = f.hp === 0;
        if (destroyed) f.alive = false;
        falls.push({ index: f.index, fromYFix: fromY, toYFix: f.yFix, fallUnits, damage, hpAfter: f.hp, destroyed });
      }
    }
    return falls;
  }

  /** Coloca o veículo sobre a primeira célula sólida abaixo da coluna atual. */
  private dropToGround(f: FighterState): void {
    const cellFix = this.content.balance.cellSize * FIX_SCALE;
    const col = clampInt(Math.floor(f.xFix / cellFix), 0, this.mapDef.widthCells - 1);
    const fromRow = Math.max(0, Math.floor((f.yFix + f.radiusFix) / cellFix));
    const row = surfaceRowFrom(this.terrain, col, fromRow);
    if (row < this.terrain.heightCells) {
      const newY = row * cellFix - f.radiusFix;
      if (newY > f.yFix) f.yFix = newY;
    }
  }

  private updateWinner(): void {
    const alive = this.fighters.filter((f) => f.alive);
    const aliveTeams = new Set(alive.map((f) => f.team));
    if (alive.length === 0) {
      this.winnerIndex = -1;
      this.winnerTeam = -1;
      this.draw = true;
    } else if (aliveTeams.size === 1) {
      const team = alive[0]!.team;
      this.winnerTeam = team;
      this.winnerIndex = alive[0]!.index;
      this.draw = false;
    } else {
      this.winnerIndex = null;
      this.winnerTeam = null;
      this.draw = false;
    }
  }

  private env(): BallisticEnv {
    const b = this.content.balance;
    return {
      cellSize: b.cellSize,
      gravityPerTick: b.gravityPerTick,
      windPerTick: this.windPerTick,
      maxPowerVelocityPerTick: b.maxPowerVelocityPerTick,
      maxShotTicks: b.maxShotTicks,
    };
  }

  private rollWind(): number {
    const max = Math.floor((this.content.balance.windMaxPerTick * this.mapDef.windPercent) / 100);
    return this.rng.nextInt(-max, max);
  }
}

/** Valida os times: duas equipes, ou um time distinto para cada participante (todos contra todos). */
function teamForcesInvalid(fighters: readonly FighterConfig[]): boolean {
  const teams = new Set(fighters.map((f) => f.team));
  if (teams.size === 1) return true;
  if (teams.size === 2) {
    const counts = new Map<number, number>();
    for (const f of fighters) counts.set(f.team, (counts.get(f.team) ?? 0) + 1);
    for (const c of counts.values()) if (c > 4) return true;
    return false;
  }
  return teams.size !== fighters.length;
}
