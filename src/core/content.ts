/** Tipos e validação dos arquivos de conteúdo (veículos, armas, mapas e balanceamento). */

export type MaterialName = 'dirt' | 'sand' | 'ice' | 'metal' | 'concrete' | 'hardrock';

/** Materiais da grade de terreno. */
export const Material = {
  Empty: 0,
  Dirt: 1,
  Sand: 2,
  Ice: 3,
  Metal: 4,
  Concrete: 5,
  HardRock: 6,
} as const;

export type MaterialId = (typeof Material)[keyof typeof Material];

export const MATERIAL_BY_NAME: Readonly<Record<MaterialName, MaterialId>> = {
  dirt: Material.Dirt,
  sand: Material.Sand,
  ice: Material.Ice,
  metal: Material.Metal,
  concrete: Material.Concrete,
  hardrock: Material.HardRock,
};

export interface VehicleDef {
  readonly id: string;
  readonly name: string;
  readonly className: string;
  readonly maxHp: number;
  readonly radius: number;
  readonly angleMinDeci: number;
  readonly angleMaxDeci: number;
  /** Primeira arma (uso livre) e segunda arma (cargas limitadas). */
  readonly weaponIds: readonly [string, string];
  /** Combustível por turno, em unidades de distância. */
  readonly fuel: number;
  /** Altura máxima que o veículo sobe por passo de movimento, em unidades. */
  readonly climb: number;
  readonly description: string;
}

export interface WeaponDef {
  readonly id: string;
  readonly name: string;
  readonly damage: number;
  readonly blastRadius: number;
  /** Cargas por partida; -1 significa uso livre. */
  readonly ammo: number;
  readonly description: string;
}

export interface BalanceDef {
  readonly ticksPerSecond: number;
  readonly cellSize: number;
  readonly gravityPerTick: number;
  readonly windMaxPerTick: number;
  readonly maxPowerVelocityPerTick: number;
  readonly maxShotTicks: number;
  readonly turnSeconds: number;
  readonly paPerTurn: number;
  readonly moveCostPa: number;
  readonly fireCostPa: number;
  readonly moveUnits: number;
  readonly moveStepUnits: number;
  readonly fallSafeUnits: number;
  readonly fallDamagePerUnit: number;
  readonly economy: EconomyDef;
}

export interface EconomyDef {
  readonly winCredits: number;
  readonly loseCredits: number;
  readonly drawCredits: number;
  readonly creditPerDamage: number;
  readonly winXp: number;
  readonly loseXp: number;
  readonly xpPerLevel: number;
}

export interface PlatformDef {
  readonly x0Cell: number;
  readonly x1Cell: number;
  readonly rowCell: number;
  readonly heightCells: number;
  readonly material: MaterialId;
}

export interface MapDef {
  readonly id: string;
  readonly name: string;
  readonly biome: string;
  readonly widthCells: number;
  readonly heightCells: number;
  readonly seed: number;
  readonly baseRowCells: number;
  readonly hillAmp1Cells: number;
  readonly hillAmp2Cells: number;
  readonly plateauRowCells: number;
  readonly plateauHalfWidthCells: number;
  readonly plateauSlopeCells: number;
  /** Posições de nascimento, em células. Índices 0..3 à esquerda, 4..7 à direita. */
  readonly spawnsXCells: readonly number[];
  readonly topsoilCells: number;
  readonly topsoilMaterial: MaterialId;
  readonly sandDepthCells: number;
  readonly subMaterial: MaterialId;
  readonly rockBottomCells: number;
  /** Percentual aplicado ao vento máximo do mapa. */
  readonly windPercent: number;
  readonly platforms: readonly PlatformDef[];
}

export interface GameContent {
  readonly balance: BalanceDef;
  readonly vehicles: ReadonlyMap<string, VehicleDef>;
  readonly weapons: ReadonlyMap<string, WeaponDef>;
  readonly maps: ReadonlyMap<string, MapDef>;
}

function fail(message: string): never {
  throw new Error(`Conteúdo inválido: ${message}`);
}

function asRecord(value: unknown, ctx: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`${ctx} deve ser um objeto`);
  }
  return value as Record<string, unknown>;
}

function asArray(value: unknown, ctx: string): unknown[] {
  if (!Array.isArray(value)) fail(`${ctx} deve ser uma lista`);
  return value;
}

function intField(obj: Record<string, unknown>, key: string, min: number, max: number, ctx: string): number {
  const v = obj[key];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    fail(`${ctx}.${key} deve ser um inteiro entre ${min} e ${max}`);
  }
  return v;
}

function strField(obj: Record<string, unknown>, key: string, ctx: string): string {
  const v = obj[key];
  if (typeof v !== 'string' || v.trim().length === 0) fail(`${ctx}.${key} deve ser um texto`);
  return v;
}

function materialField(obj: Record<string, unknown>, key: string, ctx: string, fallback: MaterialName): MaterialId {
  const raw = obj[key] === undefined ? fallback : obj[key];
  if (typeof raw !== 'string' || !(raw in MATERIAL_BY_NAME)) {
    fail(`${ctx}.${key} deve ser um material conhecido`);
  }
  return MATERIAL_BY_NAME[raw as MaterialName];
}

function parseBalance(raw: unknown): BalanceDef {
  const b = asRecord(raw, 'balance');
  const sim = asRecord(b.simulation, 'balance.simulation');
  const world = asRecord(b.world, 'balance.world');
  const turn = asRecord(b.turn, 'balance.turn');
  const move = asRecord(b.movement, 'balance.movement');
  const eco = asRecord(b.economy, 'balance.economy');
  return {
    ticksPerSecond: intField(sim, 'ticksPerSecond', 20, 120, 'balance.simulation'),
    cellSize: intField(world, 'cellSize', 1, 16, 'balance.world'),
    gravityPerTick: intField(world, 'gravityPerTick', 1, 1000, 'balance.world'),
    windMaxPerTick: intField(world, 'windMaxPerTick', 0, 1000, 'balance.world'),
    maxPowerVelocityPerTick: intField(world, 'maxPowerVelocityPerTick', 1, 1000, 'balance.world'),
    maxShotTicks: intField(world, 'maxShotTicks', 60, 6000, 'balance.world'),
    turnSeconds: intField(turn, 'seconds', 5, 600, 'balance.turn'),
    paPerTurn: intField(turn, 'paPerTurn', 1, 9, 'balance.turn'),
    moveCostPa: intField(turn, 'moveCostPa', 1, 9, 'balance.turn'),
    fireCostPa: intField(turn, 'fireCostPa', 1, 9, 'balance.turn'),
    moveUnits: intField(move, 'moveUnits', 4, 400, 'balance.movement'),
    moveStepUnits: intField(move, 'moveStepUnits', 1, 40, 'balance.movement'),
    fallSafeUnits: intField(move, 'fallSafeUnits', 0, 400, 'balance.movement'),
    fallDamagePerUnit: intField(move, 'fallDamagePerUnit', 0, 10, 'balance.movement'),
    economy: {
      winCredits: intField(eco, 'winCredits', 0, 100000, 'balance.economy'),
      loseCredits: intField(eco, 'loseCredits', 0, 100000, 'balance.economy'),
      drawCredits: intField(eco, 'drawCredits', 0, 100000, 'balance.economy'),
      creditPerDamage: intField(eco, 'creditPerDamage', 0, 1000, 'balance.economy'),
      winXp: intField(eco, 'winXp', 0, 100000, 'balance.economy'),
      loseXp: intField(eco, 'loseXp', 0, 100000, 'balance.economy'),
      xpPerLevel: intField(eco, 'xpPerLevel', 10, 1000000, 'balance.economy'),
    },
  };
}

function parseWeapons(raw: unknown): Map<string, WeaponDef> {
  const weapons = new Map<string, WeaponDef>();
  const list = asArray(raw, 'weapons');
  if (list.length === 0) fail('weapons está vazio');
  list.forEach((item, i) => {
    const ctx = `weapons[${i}]`;
    const o = asRecord(item, ctx);
    const ammoRaw = intField(o, 'ammo', -1, 99, ctx);
    if (ammoRaw === 0) fail(`${ctx}.ammo não pode ser 0`);
    const def: WeaponDef = {
      id: strField(o, 'id', ctx),
      name: strField(o, 'name', ctx),
      damage: intField(o, 'damage', 1, 1000, ctx),
      blastRadius: intField(o, 'blastRadius', 4, 600, ctx),
      ammo: ammoRaw,
      description: typeof o.description === 'string' ? o.description : '',
    };
    if (weapons.has(def.id)) fail(`arma duplicada: ${def.id}`);
    weapons.set(def.id, def);
  });
  return weapons;
}

function parseVehicles(raw: unknown, weapons: ReadonlyMap<string, WeaponDef>): Map<string, VehicleDef> {
  const vehicles = new Map<string, VehicleDef>();
  const list = asArray(raw, 'vehicles');
  if (list.length === 0) fail('vehicles está vazio');
  list.forEach((item, i) => {
    const ctx = `vehicles[${i}]`;
    const o = asRecord(item, ctx);
    const minDeg = intField(o, 'angleMinDeg', 0, 180, ctx);
    const maxDeg = intField(o, 'angleMaxDeg', 0, 180, ctx);
    if (maxDeg < minDeg) fail(`${ctx}: angleMaxDeg menor que angleMinDeg`);
    const weaponList = asArray(o.weapons, `${ctx}.weapons`);
    if (weaponList.length !== 2) fail(`${ctx}.weapons deve ter 2 armas`);
    const w0 = weaponList[0];
    const w1 = weaponList[1];
    if (typeof w0 !== 'string' || typeof w1 !== 'string') fail(`${ctx}.weapons deve conter textos`);
    if (w0 === w1) fail(`${ctx}.weapons não pode repetir a arma`);
    if (!weapons.has(w0)) fail(`${ctx}: arma desconhecida \"${w0}\"`);
    if (!weapons.has(w1)) fail(`${ctx}: arma desconhecida \"${w1}\"`);
    const def: VehicleDef = {
      id: strField(o, 'id', ctx),
      name: strField(o, 'name', ctx),
      className: strField(o, 'className', ctx),
      maxHp: intField(o, 'maxHp', 1, 100000, ctx),
      radius: intField(o, 'radius', 4, 200, ctx),
      angleMinDeci: minDeg * 10,
      angleMaxDeci: maxDeg * 10,
      weaponIds: [w0, w1],
      fuel: intField(o, 'fuel', 0, 2000, ctx),
      climb: intField(o, 'climb', 1, 200, ctx),
      description: typeof o.description === 'string' ? o.description : '',
    };
    if (vehicles.has(def.id)) fail(`veículo duplicado: ${def.id}`);
    vehicles.set(def.id, def);
  });
  return vehicles;
}

function parsePlatforms(raw: unknown, widthCells: number, heightCells: number, ctx: string): PlatformDef[] {
  if (raw === undefined) return [];
  const list = asArray(raw, `${ctx}.platforms`);
  return list.map((item, i) => {
    const c = `${ctx}.platforms[${i}]`;
    const o = asRecord(item, c);
    const x0 = intField(o, 'x0Cell', 0, widthCells - 1, c);
    const x1 = intField(o, 'x1Cell', 0, widthCells - 1, c);
    if (x1 < x0) fail(`${c}: x1Cell menor que x0Cell`);
    const row = intField(o, 'rowCell', 0, heightCells - 1, c);
    const height = intField(o, 'heightCells', 1, 400, c);
    if (row + height > heightCells) fail(`${c}: plataforma passa do fundo do mapa`);
    return { x0Cell: x0, x1Cell: x1, rowCell: row, heightCells: height, material: materialField(o, 'material', c, 'metal') };
  });
}

function parseMaps(raw: unknown): Map<string, MapDef> {
  const maps = new Map<string, MapDef>();
  const list = asArray(raw, 'maps');
  if (list.length === 0) fail('maps está vazio');
  list.forEach((item, i) => {
    const ctx = `maps[${i}]`;
    const o = asRecord(item, ctx);
    const widthCells = intField(o, 'widthCells', 64, 8192, ctx);
    const heightCells = intField(o, 'heightCells', 64, 8192, ctx);
    if (widthCells * heightCells > 16_000_000) fail(`${ctx}: mapa grande demais`);
    const spawnsRaw = asArray(o.spawnsXCells, `${ctx}.spawnsXCells`);
    if (spawnsRaw.length < 2 || spawnsRaw.length > 8 || spawnsRaw.length % 2 !== 0) {
      fail(`${ctx}.spawnsXCells deve ter de 2 a 8 posições, em número par`);
    }
    const seen = new Set<number>();
    const spawns: number[] = [];
    for (const s of spawnsRaw) {
      if (typeof s !== 'number' || !Number.isInteger(s) || s < 0 || s >= widthCells) {
        fail(`${ctx}.spawnsXCells inválido`);
      }
      if (seen.has(s)) fail(`${ctx}.spawnsXCells repetido`);
      seen.add(s);
      spawns.push(s);
    }
    const def: MapDef = {
      id: strField(o, 'id', ctx),
      name: strField(o, 'name', ctx),
      biome: typeof o.biome === 'string' && o.biome.length > 0 ? o.biome : 'vale',
      widthCells,
      heightCells,
      seed: intField(o, 'seed', 0, 0xffffffff, ctx),
      baseRowCells: intField(o, 'baseRowCells', 1, heightCells - 1, ctx),
      hillAmp1Cells: intField(o, 'hillAmp1Cells', 0, 400, ctx),
      hillAmp2Cells: intField(o, 'hillAmp2Cells', 0, 400, ctx),
      plateauRowCells: intField(o, 'plateauRowCells', 1, heightCells - 1, ctx),
      plateauHalfWidthCells: intField(o, 'plateauHalfWidthCells', 1, widthCells, ctx),
      plateauSlopeCells: intField(o, 'plateauSlopeCells', 1, widthCells, ctx),
      spawnsXCells: spawns,
      topsoilCells: intField(o, 'topsoilCells', 1, 400, ctx),
      topsoilMaterial: materialField(o, 'topsoilMaterial', ctx, 'dirt'),
      sandDepthCells: intField(o, 'sandDepthCells', 1, 2000, ctx),
      subMaterial: materialField(o, 'subMaterial', ctx, 'sand'),
      rockBottomCells: intField(o, 'rockBottomCells', 1, 400, ctx),
      windPercent: intField(o, 'windPercent', 0, 1000, ctx),
      platforms: parsePlatforms(o.platforms, widthCells, heightCells, ctx),
    };
    if (def.rockBottomCells + 20 >= heightCells) fail(`${ctx}: rockBottomCells grande demais`);
    if (maps.has(def.id)) fail(`mapa duplicado: ${def.id}`);
    maps.set(def.id, def);
  });
  return maps;
}

/** Valida e normaliza os dados de conteúdo. Lança Error com a explicação se algo estiver errado. */
export function parseContent(raw: {
  balance: unknown;
  vehicles: unknown;
  weapons: unknown;
  maps: unknown;
}): GameContent {
  const balance = parseBalance(raw.balance);
  const weapons = parseWeapons(raw.weapons);
  const vehicles = parseVehicles(raw.vehicles, weapons);
  const maps = parseMaps(raw.maps);
  return { balance, vehicles, weapons, maps };
}
