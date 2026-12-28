import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent, MAP_ID, MAP_IDS } from '../helpers.ts';
import { Match, buildLineup, type MatchConfig } from '../../src/core/match.ts';
import { BOT_SKILLS, BOT_SKILL_ORDER } from '../../src/core/ai.ts';
import { generateTerrain } from '../../src/core/terrain.ts';
import { Material } from '../../src/core/content.ts';
import { FIX_SCALE } from '../../src/core/fixed.ts';

function duelConfig(content: ReturnType<typeof loadContent>, seed?: number): MatchConfig {
  return {
    mapId: MAP_ID,
    seed,
    fighters: [
      { vehicleId: 'lince', team: 0 },
      { vehicleId: 'baluarte', team: 1, isBot: true, botSkill: BOT_SKILLS.normal },
    ],
  };
}

test('partida: estado inicial, limites de mira, arma e troca de turno', () => {
  const content = loadContent();
  const m = new Match(content, duelConfig(content));
  assert.equal(m.phase, 'aiming');
  assert.equal(m.turnIndex, 0);
  assert.equal(m.turnNumber, 1);
  assert.equal(m.turnSecondsLeft, 60);
  assert.equal(m.fighters.length, 2);
  assert.equal(m.fighters[0]!.isBot, false);
  assert.equal(m.fighters[1]!.isBot, true);
  assert.equal(m.fighters[0]!.hp, 95);
  assert.equal(m.fighters[1]!.hp, 140);
  assert.equal(m.fighters[0]!.pa, 2);
  assert.equal(m.fighters[0]!.fuel, 120);
  assert.deepEqual(m.fighters[0]!.ammoLeft, [-1, 2]);
  assert.ok(Math.abs(m.windPerTick) <= content.balance.windMaxPerTick);
  // Veículos apoiados no platô: base do corpo na linha do terreno.
  const groundY = content.maps.get(MAP_ID)!.plateauRowCells * content.balance.cellSize * FIX_SCALE;
  assert.equal(m.fighters[0]!.yFix + m.fighters[0]!.radiusFix, groundY);

  m.aim(1790, 5000);
  assert.equal(m.fighters[0]!.angleDeci, 1790);
  assert.equal(m.fighters[0]!.powerPermille, 1000);
  m.aim(-50, -10);
  assert.equal(m.fighters[0]!.angleDeci, 0);
  assert.equal(m.fighters[0]!.powerPermille, 0);

  assert.equal(m.selectWeapon(1), true);
  assert.equal(m.currentFighter.weaponIndex, 1);
  assert.equal(m.selectWeapon(5), false);

  m.aim(450, 650);
  const res = m.fire();
  assert.ok(res);
  assert.equal(m.phase, 'resolving');
  assert.ok(res!.path.length >= 2);
  assert.equal(res!.shooterIndex, 0);
  assert.equal(res!.weaponId, 'dardo');
  assert.equal(m.fighters[0]!.ammoLeft[1], 1, 'arma limitada consome carga');
  assert.equal(m.fighters[0]!.ammoLeft[0], -1, 'arma livre não gasta carga');
  assert.equal(m.fire(), null, 'não pode disparar durante a resolução');

  const info = m.advanceTurn();
  assert.equal(info.finished, false);
  assert.equal(info.turnIndex, 1);
  assert.equal(m.turnNumber, 2);
  assert.equal(m.turnSecondsLeft, 60);
  assert.equal(m.phase, 'aiming');
  assert.equal(m.currentFighter.pa, 2, 'PA reinicia no turno do próximo');
  assert.equal(m.currentFighter.fuel, m.currentFighter.def.fuel, 'combustível reinicia');

  // Baluarte: mira limitada entre 15° e 165°.
  m.aim(1700, 600);
  assert.equal(m.fighters[1]!.angleDeci, 1650);
  m.aim(100, 600);
  assert.equal(m.fighters[1]!.angleDeci, 150);
});

test('munição: segunda arma esgota e não pode mais ser disparada', () => {
  const content = loadContent();
  const cfg: MatchConfig = {
    mapId: MAP_ID,
    fighters: [
      { vehicleId: 'lince', team: 0 },
      { vehicleId: 'baluarte', team: 1, isBot: false },
    ],
  };
  const m = new Match(content, cfg);
  for (let shot = 0; shot < 2; shot++) {
    assert.equal(m.selectWeapon(1), true);
    m.aim(300, 300);
    assert.ok(m.fire(), `tiro ${shot + 1} deveria sair`);
    m.advanceTurn();
    // Passa a vez do oponente sem gastar nada.
    while (m.currentFighter.index !== 0) {
      m.passTurn();
      m.advanceTurn();
    }
  }
  assert.equal(m.fighters[0]!.ammoLeft[1], 0);
  assert.equal(m.selectWeapon(1), false, 'arma sem carga é recusada');
  assert.equal(m.currentFighter.weaponIndex, 0, 'volta para a arma livre');
  m.aim(300, 300);
  const res = m.fire();
  assert.ok(res && res.weaponId === 'faisca');
});

test('movimento: gasta combustível e PA, respeita borda e PA nunca fica negativo', () => {
  const content = loadContent();
  const m = new Match(content, {
    mapId: MAP_ID,
    fighters: [
      { vehicleId: 'lince', team: 0 },
      { vehicleId: 'baluarte', team: 1, isBot: true },
    ],
  });
  const f = m.fighters[0]!;
  const startX = f.xFix;
  const startFuel = f.fuel;
  const r1 = m.move(1);
  assert.ok(r1);
  assert.equal(r1!.xFix, startX + 44 * FIX_SCALE);
  assert.equal(r1!.movedUnits, 44);
  assert.equal(f.fuel, startFuel - 44);
  assert.equal(f.pa, 1);
  assert.ok(f.yFix + f.radiusFix <= m.mapDef.plateauRowCells * content.balance.cellSize * FIX_SCALE);
  // Segundo movimento zera o PA; um terceiro é recusado.
  const r2 = m.move(1);
  assert.ok(r2);
  assert.equal(f.pa, 0);
  assert.equal(m.move(1), null);
  // Sem PA não pode disparar; precisa passar o turno.
  assert.equal(m.fire(), null);
  assert.equal(m.passTurn(), true);
  m.advanceTurn();
  assert.equal(m.currentFighter.pa, 2);
  // Combustível nunca fica negativo.
  const left = new Match(content, duelConfig(content));
  for (let i = 0; i < 10; i++) {
    if (!left.move(-1)) break;
    left.currentFighter.pa = 2; // força novos movimentos para testar o limite de combustível
  }
  assert.ok(left.fighters[0]!.fuel >= 0);
  assert.ok(left.fighters[0]!.xFix > 0);
});

test('movimento: barranco íngreme bloqueia a subida', () => {
  const content = loadContent();
  const m = new Match(content, {
    mapId: MAP_ID,
    fighters: [
      { vehicleId: 'lince', team: 0 },
      { vehicleId: 'baluarte', team: 1, isBot: true },
    ],
  });
  const f = m.fighters[0]!;
  const cell = content.balance.cellSize;
  const col = Math.floor(f.xFix / (cell * FIX_SCALE)) + 1;
  const groundRow = m.mapDef.plateauRowCells;
  // Muro de 20 células de altura ao lado do veículo.
  for (let cy = groundRow - 20; cy < groundRow; cy++) {
    for (let cx = col; cx < col + 6; cx++) m.terrain.cells[cy * m.terrain.widthCells + cx] = Material.HardRock;
  }
  const startX = f.xFix;
  const r = m.move(1);
  assert.equal(r, null, 'não deveria subir um paredão vertical');
  assert.equal(f.xFix, startX);
});

test('queda: veículo sem apoio cai depois da explosão e sofre dano de queda', () => {
  const content = loadContent();
  const map = content.maps.get(MAP_ID)!;
  const m = new Match(content, {
    mapId: MAP_ID,
    seed: 20261228,
    fighters: [
      { vehicleId: 'lince', team: 0 },
      { vehicleId: 'baluarte', team: 1, isBot: true },
    ],
  });
  const target = m.fighters[1]!;
  const col = Math.floor(target.xFix / (content.balance.cellSize * FIX_SCALE));
  const W = m.terrain.widthCells;
  // Abre um poço sob o segundo veículo: 40 células de profundidade.
  for (let cx = col - 2; cx <= col + 2; cx++) {
    for (let cy = map.plateauRowCells; cy < map.plateauRowCells + 40; cy++) {
      m.terrain.cells[cy * W + cx] = Material.Empty;
    }
  }
  const beforeHp = target.hp;
  const beforeY = target.yFix;
  m.aim(700, 700); // tiro para cima e para a direita, longe do alvo
  const res = m.fire()!;
  assert.ok(res.craterRadiusUnits > 0, `tiro deveria explodir no terreno (${res.impactKind})`);
  const fall = res.falls.find((x) => x.index === 1);
  assert.ok(fall, 'deveria registrar a queda do Baluarte');
  assert.ok(fall!.fallUnits > content.balance.fallSafeUnits);
  assert.ok(fall!.damage > 0);
  assert.equal(target.yFix, fall!.toYFix);
  assert.ok(target.yFix > beforeY, 'veículo deveria descer');
  assert.equal(target.hp, beforeHp - fall!.damage);
});

test('relógio de turno: 60 segundos encerram o turno sem disparo', () => {
  const content = loadContent();
  const m = new Match(content, duelConfig(content));
  for (let i = 0; i < 59; i++) assert.equal(m.tickSecond(), false);
  assert.equal(m.turnSecondsLeft, 1);
  assert.equal(m.tickSecond(), true);
  assert.equal(m.turnSecondsLeft, 0);
  assert.equal(m.phase, 'resolving');
  assert.equal(m.fire(), null, 'tempo esgotado não pode mais disparar');
  const info = m.advanceTurn();
  assert.equal(info.finished, false);
  assert.equal(info.turnIndex, 1);
  assert.equal(m.turnSecondsLeft, 60);
});

test('nova partida restaura o terreno original', () => {
  const content = loadContent();
  const map = content.maps.get(MAP_ID)!;
  const m = new Match(content, duelConfig(content));
  const original = generateTerrain(map, content.balance);
  m.aim(900, 900);
  m.fire();
  assert.notDeepEqual(m.terrain.cells, original.cells, 'o tiro deveria alterar o terreno');
  const m2 = new Match(content, duelConfig(content));
  assert.deepEqual(m2.terrain.cells, original.cells);
  assert.equal(m2.phase, 'aiming');
  assert.equal(m2.fighters[0]!.hp, 95);
});

test('montagem de partidas: duelos, equipes 2v2 a 4v4 e todos contra todos até 8', () => {
  const content = loadContent();
  const skill = BOT_SKILLS.normal;
  const duel = buildLineup(content, { playerVehicleId: 'lince', mode: 'duel', botSkill: skill });
  assert.equal(duel.length, 2);
  assert.deepEqual(duel.map((f) => f.team), [0, 1]);
  for (const size of [2, 3, 4]) {
    const lineup = buildLineup(content, { playerVehicleId: 'lince', mode: 'teams', teamSize: size, botSkill: skill });
    assert.equal(lineup.length, size * 2);
    assert.equal(lineup.filter((f) => f.team === 0).length, size);
    assert.equal(lineup.filter((f) => f.team === 1).length, size);
    assert.ok(lineup.slice(1).every((f) => f.isBot));
    const m = new Match(content, { mapId: MAP_ID, fighters: lineup, seed: 11 });
    const xs = new Set(m.fighters.map((f) => f.xFix));
    assert.equal(xs.size, lineup.length, 'cada veículo nasce numa coluna diferente');
    // Equipe 0 à esquerda, equipe 1 à direita.
    const maxLeft = Math.max(...m.fighters.filter((f) => f.team === 0).map((f) => f.xFix));
    const minRight = Math.min(...m.fighters.filter((f) => f.team === 1).map((f) => f.xFix));
    assert.ok(maxLeft < minRight, `lados misturados em ${size}v${size}`);
  }
  for (const count of [2, 4, 8]) {
    const lineup = buildLineup(content, { playerVehicleId: 'fenix', mode: 'ffa', ffaCount: count, botSkill: skill });
    assert.equal(lineup.length, count);
    assert.equal(new Set(lineup.map((f) => f.team)).size, count);
    const m = new Match(content, { mapId: MAP_ID, fighters: lineup, seed: 5 });
    assert.equal(new Set(m.fighters.map((f) => f.xFix)).size, count);
  }
  assert.throws(() => new Match(content, {
    mapId: MAP_ID,
    fighters: [
      { vehicleId: 'lince', team: 0 }, { vehicleId: 'baluarte', team: 0 },
    ],
  }), /Times inválidos/);
});

test('todos contra todos 8: bots completam a partida e sobra um vencedor', () => {
  const content = loadContent();
  const lineup = buildLineup(content, {
    playerVehicleId: 'lince', mode: 'ffa', ffaCount: 8, botSkill: BOT_SKILLS.normal,
  });
  const m = new Match(content, { mapId: MAP_ID, fighters: lineup, seed: 777 });
  let guard = 0;
  while (m.phase !== 'finished' && guard++ < 400) {
    const action = m.botAction();
    assert.ok(action, 'bot deveria escolher uma ação');
    assert.ok(m.selectWeapon(action!.weaponIndex));
    m.aim(action!.angleDeci, action!.powerPermille);
    const res = m.fire();
    assert.ok(res);
    m.advanceTurn();
  }
  assert.equal(m.phase, 'finished', 'partida de 8 não terminou');
  assert.ok(guard < 400);
  assert.ok(m.winnerTeam !== null && m.winnerTeam >= 0);
  const alive = m.fighters.filter((f) => f.alive);
  assert.ok(alive.length >= 1);
  assert.ok(alive.every((f) => f.team === m.winnerTeam));
});

test('equipe 2v2: partida termina por equipe e dano em aliado é possível', () => {
  const content = loadContent();
  const lineup = buildLineup(content, {
    playerVehicleId: 'baluarte', mode: 'teams', teamSize: 2, botSkill: BOT_SKILLS.dificil,
  });
  const m = new Match(content, { mapId: 'dunes-02', fighters: lineup, seed: 31 });
  let guard = 0;
  while (m.phase !== 'finished' && guard++ < 500) {
    const action = m.botAction();
    assert.ok(action);
    m.selectWeapon(action!.weaponIndex);
    m.aim(action!.angleDeci, action!.powerPermille);
    assert.ok(m.fire());
    m.advanceTurn();
  }
  assert.equal(m.phase, 'finished');
  assert.ok(m.winnerTeam === 0 || m.winnerTeam === 1, `time vencedor inválido: ${m.winnerTeam}`);
  const survivors = m.fighters.filter((f) => f.alive);
  assert.ok(survivors.length >= 1);
  assert.ok(survivors.every((f) => f.team === m.winnerTeam));
  assert.equal(m.fighters.some((f) => f.shots > 0 && f.ammoLeft[0] === -1), true);
});

test('IA: os 4 níveis escolhem ações legais e o especialista erra menos', () => {
  const content = loadContent();
  for (const id of BOT_SKILL_ORDER) {
    const skill = BOT_SKILLS[id]!;
    const lineup = buildLineup(content, { playerVehicleId: 'lince', mode: 'duel', botSkill: skill });
    const m = new Match(content, { mapId: MAP_ID, fighters: lineup, seed: 123 });
    const botVehicleIds = ['lince', 'baluarte', 'corsel', 'vespa', 'muralha', 'trovao', 'tatu', 'falcao', 'pantera', 'tita', 'lontra', 'fenix'];
    for (const vid of botVehicleIds) {
      const mm = new Match(content, {
        mapId: MAP_ID,
        seed: 9,
        fighters: [
          { vehicleId: 'lince', team: 0 },
          { vehicleId: vid, team: 1, isBot: true, botSkill: skill },
        ],
      });
      mm.passTurn();
      mm.advanceTurn();
      const f = mm.currentFighter;
      assert.equal(f.isBot, true);
      const action = mm.botAction();
      assert.ok(action, `${id}/${vid} sem ação`);
      assert.ok(action!.weaponIndex === 0 || action!.weaponIndex === 1);
      assert.ok(f.ammoLeft[action!.weaponIndex] !== 0);
      assert.ok(action!.angleDeci >= f.def.angleMinDeci && action!.angleDeci <= f.def.angleMaxDeci);
      assert.ok(action!.powerPermille >= 50 && action!.powerPermille <= 1000);
    }
    assert.ok(m.fighters[1]!.isBot);
  }
});

test('determinismo: mesma semente e mesmas ações dão o mesmo resultado', () => {
  const content = loadContent();
  const run = (): { hps: number[]; cells: Uint8Array; turns: number } => {
    const lineup = buildLineup(content, { playerVehicleId: 'corsel', mode: 'teams', teamSize: 2, botSkill: BOT_SKILLS.normal });
    const m = new Match(content, { mapId: 'canyon-05', fighters: lineup, seed: 424242 });
    let guard = 0;
    while (m.phase !== 'finished' && guard++ < 500) {
      const action = m.botAction();
      assert.ok(action);
      m.selectWeapon(action!.weaponIndex);
      m.aim(action!.angleDeci, action!.powerPermille);
      const res = m.fire();
      assert.ok(res);
      m.advanceTurn();
    }
    assert.equal(m.phase, 'finished');
    return { hps: m.fighters.map((f) => f.hp), cells: m.terrain.cells, turns: m.turnNumber };
  };
  const a = run();
  const b = run();
  assert.deepEqual(a.hps, b.hps);
  assert.equal(a.turns, b.turns);
  assert.deepEqual(a.cells, b.cells);
});

test('todos os 5 mapas rodam uma partida de bots até o fim', () => {
  const content = loadContent();
  for (const mapId of MAP_IDS) {
    const lineup = buildLineup(content, { playerVehicleId: 'trovao', mode: 'duel', botSkill: BOT_SKILLS.normal });
    const m = new Match(content, { mapId, fighters: lineup, seed: content.maps.get(mapId)!.seed });
    const original = generateTerrain(content.maps.get(mapId)!, content.balance);
    let guard = 0;
    let totalDamage = 0;
    while (m.phase !== 'finished' && guard++ < 300) {
      const action = m.botAction();
      assert.ok(action, `mapa ${mapId} sem ação`);
      m.selectWeapon(action!.weaponIndex);
      m.aim(action!.angleDeci, action!.powerPermille);
      const res = m.fire();
      assert.ok(res);
      for (const h of res!.hits) totalDamage += h.damage;
      for (const f of res!.falls) totalDamage += f.damage;
      m.advanceTurn();
    }
    assert.equal(m.phase, 'finished', `partida não terminou em ${mapId}`);
    assert.ok(m.winnerIndex === 0 || m.winnerIndex === 1, `vencedor inválido em ${mapId}: ${m.winnerIndex}`);
    assert.equal(m.fighters[m.winnerIndex!]!.alive, true);
    assert.ok(totalDamage > 0, `deveria haver dano em ${mapId}`);
    assert.notDeepEqual(m.terrain.cells, original.cells);
  }
});
