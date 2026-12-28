import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent, MAP_ID, MAP_IDS } from '../helpers.ts';
import { parseContent, Material } from '../../src/core/content.ts';
import { FIX_SCALE, cosDeci, clampInt, sinDeci } from '../../src/core/fixed.ts';
import { Terrain, generateTerrain, surfaceRowAt } from '../../src/core/terrain.ts';
import { computeBlastHits, simulateShot } from '../../src/core/ballistics.ts';
import type { WeaponDef } from '../../src/core/content.ts';

test('conteúdo de lançamento: 12 veículos, 24 armas, 5 mapas', () => {
  const content = loadContent();
  assert.equal(content.vehicles.size, 12);
  assert.equal(content.weapons.size, 24);
  assert.equal(content.maps.size, 5);
  for (const id of MAP_IDS) assert.ok(content.maps.get(id), `mapa ausente: ${id}`);
  const used = new Set<string>();
  for (const v of content.vehicles.values()) {
    assert.equal(v.weaponIds.length, 2);
    for (const w of v.weaponIds) {
      assert.ok(content.weapons.has(w), `arma ausente: ${w}`);
      assert.ok(!used.has(w), `arma repetida entre veículos: ${w}`);
      used.add(w);
    }
    assert.ok(v.fuel > 0 && v.climb > 0, `veículo sem combustível/escalada: ${v.id}`);
  }
  assert.equal(used.size, 24, 'cada arma deve pertencer a um só veículo');
  assert.equal(content.weapons.get('faisca')!.ammo, -1);
  assert.equal(content.weapons.get('terremoto')!.ammo, 1);
  const lince = content.vehicles.get('lince')!;
  assert.equal(lince.angleMinDeci, 0);
  assert.equal(lince.angleMaxDeci, 1800);
  assert.equal(content.vehicles.get('baluarte')!.angleMinDeci, 150);
  assert.equal(content.maps.get('medium-01')!.widthCells * content.balance.cellSize, 2400);
  assert.equal(content.maps.get('medium-01')!.heightCells * content.balance.cellSize, 1350);
  assert.equal(content.balance.paPerTurn, 2);
});

test('conteúdo rejeita arma inexistente, limites invertidos e times inválidos', () => {
  const base = {
    balance: {
      simulation: { ticksPerSecond: 60 },
      world: { cellSize: 2, gravityPerTick: 90, windMaxPerTick: 6, maxPowerVelocityPerTick: 16, maxShotTicks: 1200 },
      turn: { seconds: 60, paPerTurn: 2, moveCostPa: 1, fireCostPa: 1 },
      movement: { moveUnits: 44, moveStepUnits: 4, fallSafeUnits: 50, fallDamagePerUnit: 1 },
      economy: { winCredits: 100, loseCredits: 40, drawCredits: 60, creditPerDamage: 1, winXp: 100, loseXp: 40, xpPerLevel: 250 },
    },
    weapons: [
      { id: 'w', name: 'W', damage: 10, blastRadius: 50, ammo: -1 },
      { id: 'w2', name: 'W2', damage: 20, blastRadius: 60, ammo: 2 },
    ],
    maps: [{
      id: 'm', name: 'M', widthCells: 100, heightCells: 100, seed: 1, baseRowCells: 70,
      hillAmp1Cells: 0, hillAmp2Cells: 0, plateauRowCells: 65, plateauHalfWidthCells: 10,
      plateauSlopeCells: 10, spawnsXCells: [10, 30, 70, 90], topsoilCells: 4, sandDepthCells: 10,
      rockBottomCells: 10, windPercent: 100,
    }],
  };
  const vehicle = {
    id: 'v', name: 'V', className: 'C', maxHp: 100, radius: 20, angleMinDeg: 10, angleMaxDeg: 170,
    weapons: ['w', 'w2'], fuel: 80, climb: 10,
  };
  assert.doesNotThrow(() => parseContent({ ...base, vehicles: [vehicle] }));
  assert.throws(() => parseContent({ ...base, vehicles: [{ ...vehicle, weapons: ['w', 'nao-existe'] }] }), /arma desconhecida/);
  assert.throws(() => parseContent({ ...base, vehicles: [{ ...vehicle, weapons: ['w'] }] }), /2 armas/);
  assert.throws(() => parseContent({ ...base, vehicles: [{ ...vehicle, angleMinDeg: 120, angleMaxDeg: 60 }] }), /angleMaxDeg/);
  assert.throws(() => parseContent({ ...base, vehicles: [vehicle], weapons: [{ id: 'w', name: 'W', damage: 10, blastRadius: 50, ammo: 0 }] }), /ammo/);
});

test('tabela de seno e cosseno em ponto fixo', () => {
  assert.equal(sinDeci(0), 0);
  assert.equal(sinDeci(900), FIX_SCALE);
  assert.equal(sinDeci(1800), 0);
  assert.equal(sinDeci(300), 512);
  assert.equal(sinDeci(1500), 512);
  assert.equal(sinDeci(-900), -FIX_SCALE);
  assert.equal(cosDeci(0), FIX_SCALE);
  assert.equal(cosDeci(1800), -FIX_SCALE);
  assert.equal(clampInt(5, 0, 3), 3);
  assert.equal(clampInt(-1, 0, 3), 0);
});

test('terreno: 5 mapas determinísticos, platôs nas bases, rocha no fundo e materiais por bioma', () => {
  const content = loadContent();
  const balance = content.balance;
  for (const id of MAP_IDS) {
    const map = content.maps.get(id)!;
    const t1 = generateTerrain(map, balance);
    const t2 = generateTerrain(map, balance);
    assert.deepEqual(t1.cells, t2.cells, `mapa ${id} não determinístico`);
    if (map.platforms.length === 0) {
      for (const spawnX of map.spawnsXCells) {
        assert.equal(surfaceRowAt(t1, spawnX), map.plateauRowCells, `mapa ${id} coluna ${spawnX}`);
      }
    }
    for (let cx = 0; cx < t1.widthCells; cx += 97) {
      assert.equal(t1.materialAt(cx, t1.heightCells - 1), Material.HardRock);
    }
    for (let cx = 0; cx < t1.widthCells; cx += 53) {
      const row = surfaceRowAt(t1, cx);
      assert.equal(t1.materialAt(cx, row - 1), Material.Empty);
      assert.ok(t1.materialAt(cx, row) !== Material.Empty);
    }
    assert.equal(t1.materialAt(-1, 10), Material.Empty);
    assert.equal(t1.materialAt(t1.widthCells, 10), Material.Empty);
    assert.equal(t1.materialAt(10, -5), Material.Empty);
    assert.equal(t1.materialAt(10, t1.heightCells + 5), Material.HardRock);
  }
  // Biomas mudam o material de superfície e o vento.
  const vale = generateTerrain(content.maps.get('medium-01')!, balance);
  const gelo = generateTerrain(content.maps.get('glacier-03')!, balance);
  assert.equal(gelo.cells[surfaceRowAt(gelo, 600) * gelo.widthCells + 600], Material.Ice);
  assert.equal(vale.cells[surfaceRowAt(vale, 600) * vale.widthCells + 600], Material.Dirt);
  assert.ok(content.maps.get('glacier-03')!.windPercent > content.maps.get('medium-01')!.windPercent);

  // Plataformas do Complexo Ferro existem acima do solo.
  const ferro = generateTerrain(content.maps.get('industry-04')!, balance);
  assert.equal(ferro.materialAt(345, 428), Material.Metal);
  assert.equal(ferro.materialAt(490, 381), Material.Concrete);
  assert.equal(ferro.materialAt(345, 300), Material.Empty);
});

test('explosão abre cratera em terra/areia/gelo e não afeta rocha dura', () => {
  const content = loadContent();
  const map = content.maps.get(MAP_ID)!;
  const t = generateTerrain(map, content.balance);
  const S = FIX_SCALE;
  const cx = 600;
  const row = surfaceRowAt(t, cx);
  const cell = content.balance.cellSize;
  const xFix = (cx * cell + cell / 2) * S;
  const yFix = (row + 6) * cell * S;
  t.drainDirty();
  const before = t.materialAt(cx, row + 6);
  assert.notEqual(before, Material.Empty);
  const removed = t.explode(xFix, yFix, 74);
  assert.ok(removed > 1000, `cratera pequena: ${removed}`);
  assert.equal(t.materialAt(cx, row + 6), Material.Empty);
  const rect = t.drainDirty();
  assert.ok(rect && rect.x1 > rect.x0 && rect.y1 > rect.y0);
  assert.notEqual(t.materialAt(cx, row + 120), Material.Empty);

  // Rocha dura: explosão no fundo não remove nada.
  const rockY = (t.heightCells - 5) * cell * S;
  t.explode(xFix, rockY, 120);
  assert.equal(t.materialAt(cx, t.heightCells - 5), Material.HardRock);
});

test('explosão respeita materiais: metal e concreto resistem mais', () => {
  const t = new Terrain(200, 200, 2);
  for (let cx = 0; cx < 200; cx++) {
    for (let cy = 100; cy < 200; cy++) t.cells[cy * 200 + cx] = Material.Dirt;
  }
  for (let cx = 0; cx < 200; cx++) t.cells[150 * 200 + cx] = Material.Metal;
  const S = FIX_SCALE;
  const before = t.cells.reduce((a, b) => a + (b === Material.Metal ? 1 : 0), 0);
  t.explode(100 * 2 * S, 150 * 2 * S, 60);
  const after = t.cells.reduce((a, b) => a + (b === Material.Metal ? 1 : 0), 0);
  assert.ok(after <= before - 20 && after >= before - 40, `metal cortado fora do esperado: ${before - after}`);
  assert.equal(t.materialAt(100, 140), Material.Empty, 'terra acima do metal deveria sumir');
});

test('dano da explosão cai com a distância e zera fora do alcance', () => {
  const weapon: WeaponDef = { id: 'w', name: 'W', damage: 40, blastRadius: 80, ammo: -1, description: '' };
  const S = FIX_SCALE;
  const targets = [
    { index: 0, xFix: 1000 * S, yFix: 1000 * S, radiusFix: 20 * S },
    { index: 1, xFix: 1030 * S, yFix: 1000 * S, radiusFix: 20 * S },
  ];
  const center = computeBlastHits(weapon, 1050 * S, 1000 * S, targets);
  assert.equal(center.length, 2);
  const hit0 = center.find((h) => h.index === 0)!;
  const hit1 = center.find((h) => h.index === 1)!;
  assert.equal(hit0.damage, Math.floor((40 * (1000 - Math.floor((30 * 1000) / 80)) + 500) / 1000));
  assert.equal(hit1.damage, 40);
  assert.ok(hit0.damage < hit1.damage);
  assert.equal(computeBlastHits(weapon, 1300 * S, 1000 * S, targets).length, 0);
  assert.equal(computeBlastHits(weapon, 1000 * S, 1000 * S, targets).find((h) => h.index === 0)!.damage, 40);
});

test('voo livre: trajetória sobe, cai, termina no terreno e o vento altera o alcance', () => {
  const content = loadContent();
  const map = content.maps.get(MAP_ID)!;
  const terrain = new Terrain(map.widthCells, map.heightCells, content.balance.cellSize);
  for (let cx = 0; cx < terrain.widthCells; cx++) terrain.cells[(terrain.heightCells - 4) * terrain.widthCells + cx] = Material.HardRock;
  const S = FIX_SCALE;
  const weapon = { id: 'w', name: 'W', damage: 40, blastRadius: 80, ammo: -1, description: '' };
  const sim = simulateShot({
    terrain,
    env: {
      cellSize: 2, gravityPerTick: 90, windPerTick: 0,
      maxPowerVelocityPerTick: content.balance.maxPowerVelocityPerTick, maxShotTicks: 1200,
    },
    weapon,
    shooter: { index: 0, xFix: 100 * S, yFix: 100 * S, radiusFix: 20 * S },
    targets: [{ index: 0, xFix: 100 * S, yFix: 100 * S, radiusFix: 20 * S }, { index: 1, xFix: 600 * S, yFix: 100 * S, radiusFix: 20 * S }],
    angleDeci: 450,
    powerPermille: 500,
    recordPath: true,
  });
  assert.equal(sim.impactKind, 'terrain');
  assert.ok(sim.path.length >= 4);
  assert.equal(sim.path.length % 2, 0);
  const firstY = sim.path[1]!;
  const midY = sim.path[Math.floor(sim.path.length / 4) * 2 + 1]!;
  assert.ok(midY < firstY, 'deveria subir no começo');
  assert.ok(sim.crater);
  assert.equal(sim.impactYFix, sim.path[sim.path.length - 1]);
  const windSim = simulateShot({
    terrain,
    env: {
      cellSize: 2, gravityPerTick: 90, windPerTick: 6,
      maxPowerVelocityPerTick: content.balance.maxPowerVelocityPerTick, maxShotTicks: 1200,
    },
    weapon,
    shooter: { index: 0, xFix: 100 * S, yFix: 100 * S, radiusFix: 20 * S },
    targets: [{ index: 1, xFix: 600 * S, yFix: 100 * S, radiusFix: 20 * S }],
    angleDeci: 450,
    powerPermille: 500,
    recordPath: false,
  });
  assert.ok(windSim.impactXFix > sim.impactXFix, 'vento a favor deveria levar mais longe');
});
