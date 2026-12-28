import balanceJson from '../../content/balance.json';
import vehiclesJson from '../../content/vehicles.json';
import weaponsJson from '../../content/weapons.json';
import cosmeticsJson from '../../content/cosmetics.json';
import map01 from '../../content/maps/medium-01.json';
import map02 from '../../content/maps/dunes-02.json';
import map03 from '../../content/maps/glacier-03.json';
import map04 from '../../content/maps/industry-04.json';
import map05 from '../../content/maps/canyon-05.json';
import { parseContent, type MapDef, type VehicleDef } from '../core/content.ts';
import { FIX_SCALE, clampInt } from '../core/fixed.ts';
import { Match, buildLineup, type FighterConfig, type GameMode, type ShotResolution } from '../core/match.ts';
import { BOT_SKILLS, BOT_SKILL_ORDER } from '../core/ai.ts';
import {
  Renderer,
  biomeLook,
  renderVehicleThumb,
  type ExplosionAnim,
  type Floater,
  type ShotAnim,
  type VisualFighter,
  type VisualState,
} from './renderer.ts';
import {
  applyBattleReward,
  buyCosmetic,
  equipCosmetic,
  loadProfile,
  saveProfile,
  type Profile,
} from './profile.ts';
import { playSfx, setSoundEnabled, unlockAudio } from './audio.ts';

const content = parseContent({
  balance: balanceJson,
  vehicles: vehiclesJson.vehicles,
  weapons: weaponsJson.weapons,
  maps: [map01, map02, map03, map04, map05],
});
const TICKS_PER_SECOND = content.balance.ticksPerSecond;
const TICK_DT = 1 / TICKS_PER_SECOND;
const BOT_DELAY_TICKS = 54;
const IMPACT_PAUSE_TICKS = 62;

interface CosmeticItem {
  readonly id: string;
  readonly name: string;
  readonly cost: number;
  readonly description: string;
}
const COSMETICS: readonly CosmeticItem[] = cosmeticsJson.items;
const MODE_LABELS: Readonly<Record<GameMode, string>> = {
  duel: 'Duelo 1v1',
  teams: 'Equipes',
  ffa: 'Todos contra todos',
};

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento ausente: ${id}`);
  return el as T;
}

const canvas = byId<HTMLCanvasElement>('stage');
const menuEl = byId('menu');
const hudEl = byId('hud');
const cardsEl = byId('cards');
const modeOpts = byId('modeOpts');
const diffOpts = byId('diffOpts');
const mapOpts = byId('mapOpts');
const heroArt = byId<HTMLCanvasElement>('heroArt');
const btnPlay = byId<HTMLButtonElement>('btnPlay');
const menuNote = byId('menuNote');
const pLevel = byId('pLevel');
const pStats = byId('pStats');
const pXp = byId('pXp');
const pCredits = byId('pCredits');
const btnGarage = byId<HTMLButtonElement>('btnGarage');
const btnSound = byId<HTMLButtonElement>('btnSound');

const rosterLeft = byId('rosterLeft');
const rosterRight = byId('rosterRight');
const initiativeEl = byId('initiative');
const timerText = byId('timerText');
const turnText = byId('turnText');
const windArrow = byId('windArrow');
const windText = byId('windText');
const toastEl = byId('toast');
const angleRange = byId<HTMLInputElement>('angleRange');
const angleVal = byId('angleVal');
const angleMinus = byId<HTMLButtonElement>('angleMinus');
const anglePlus = byId<HTMLButtonElement>('anglePlus');
const powerRange = byId<HTMLInputElement>('powerRange');
const powerVal = byId('powerVal');
const powerMinus = byId<HTMLButtonElement>('powerMinus');
const powerPlus = byId<HTMLButtonElement>('powerPlus');
const weaponBar = byId('weaponBar');
const moveLeft = byId<HTMLButtonElement>('moveLeft');
const moveRight = byId<HTMLButtonElement>('moveRight');
const btnPass = byId<HTMLButtonElement>('btnPass');
const fuelText = byId('fuelText');
const paText = byId('paText');
const btnFire = byId<HTMLButtonElement>('btnFire');
const btnQuit = byId<HTMLButtonElement>('btnQuit');

const overlayEl = byId('overlay');
const overlayTitle = byId('overlayTitle');
const overlaySub = byId('overlaySub');
const overlayRewards = byId('overlayRewards');
const btnRematch = byId<HTMLButtonElement>('btnRematch');
const btnMenu = byId<HTMLButtonElement>('btnMenu');

const garageEl = byId('garage');
const garageCredits = byId('garageCredits');
const garageList = byId('garageList');
const garagePreview = byId<HTMLCanvasElement>('garagePreview');
const garageName = byId('garageName');
const garageDesc = byId('garageDesc');
const garageMsg = byId('garageMsg');
const btnGarageClose = byId<HTMLButtonElement>('btnGarageClose');

console.log('Caliber Horizon: script carregado');

const profile: Profile = loadProfile();
if (!profile.owned.includes('padrao')) profile.owned.push('padrao');
if (!profile.owned.includes(profile.equipped)) profile.equipped = 'padrao';

let screen: 'menu' | 'battle' = 'menu';
let selectedVehicle = 'lince';
let mode: GameMode = 'duel';
let teamSize = 2;
let ffaCount = 4;
let skillId = 'normal';
let mapId: string = content.maps.values().next().value!.id;
let garageTheme = profile.equipped;

let match: Match | null = null;
let renderer: Renderer | null = null;
let battleSetup: { mapId: string; fighters: FighterConfig[] } | null = null;
let lastMap: MapDef | null = null;
let shot: ShotAnim | null = null;
let explosions: ExplosionAnim[] = [];
let floaters: Floater[] = [];
let pending: ShotResolution | null = null;
let postImpactTicks = -1;
let botTicks = 0;
let timerAcc = 0;
let toastTicks = 0;
let explosionSeed = 1;
let lastTimerShown = -1;
let lastWindShown = NaN;
let lastTime = 0;
let acc = 0;

const controlElements: HTMLButtonElement[] = [
  angleMinus, anglePlus, powerMinus, powerPlus, moveLeft, moveRight, btnPass, btnFire,
];

/* ---------- utilidades ---------- */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function cosmeticName(id: string): string {
  return COSMETICS.find((c) => c.id === id)?.name ?? id;
}

function updateProfileChip(): void {
  const perLevel = content.balance.economy.xpPerLevel;
  pLevel.textContent = `Nível ${profile.level}`;
  pStats.textContent = `${profile.wins} vitórias · ${profile.battles} batalhas`;
  pXp.style.width = `${Math.max(0, Math.min(100, (profile.xp / perLevel) * 100))}%`;
  pCredits.textContent = String(profile.credits);
  btnSound.textContent = profile.sound ? 'SOM: ON' : 'SOM: OFF';
  setSoundEnabled(profile.sound);
}

function optionButton(label: string, active: boolean, onClick: () => void, sub?: string): HTMLButtonElement {
  const b = el('button', 'opt' + (active ? ' active' : ''));
  b.type = 'button';
  b.appendChild(el('span', 'opt-label', label));
  if (sub) b.appendChild(el('span', 'opt-sub', sub));
  b.addEventListener('click', () => {
    unlockAudio();
    playSfx('select');
    onClick();
  });
  return b;
}

function drawHero(): void {
  renderVehicleThumb(heroArt, selectedVehicle, profile.equipped, 22);
}

/* ---------- menu ---------- */

function buildMenu(): void {
  updateProfileChip();

  // Modos
  modeOpts.innerHTML = '';
  modeOpts.appendChild(optionButton('Duelo 1v1', mode === 'duel' && teamSize !== 0, () => { mode = 'duel'; buildMenu(); }, 'Você contra 1 bot'));
  for (const size of [2, 3, 4]) {
    modeOpts.appendChild(optionButton(
      `Equipes ${size}v${size}`,
      mode === 'teams' && teamSize === size,
      () => { mode = 'teams'; teamSize = size; buildMenu(); },
      `Time com ${size} veículos`,
    ));
  }
  modeOpts.appendChild(optionButton('Todos contra todos', mode === 'ffa', () => { mode = 'ffa'; buildMenu(); }, 'Cada um por si'));
  if (mode === 'ffa') {
    const counts = el('div', 'opts counts');
    for (let n = 2; n <= 8; n++) {
      const b = el('button', 'opt small' + (ffaCount === n ? ' active' : ''), String(n));
      b.type = 'button';
      b.addEventListener('click', () => {
        ffaCount = n;
        playSfx('select');
        buildMenu();
      });
      counts.appendChild(b);
    }
    modeOpts.appendChild(counts);
  }

  // Dificuldade
  diffOpts.innerHTML = '';
  for (const id of BOT_SKILL_ORDER) {
    const skill = BOT_SKILLS[id]!;
    diffOpts.appendChild(optionButton(skill.label, skillId === id, () => { skillId = id; buildMenu(); }));
  }

  // Mapas
  mapOpts.innerHTML = '';
  for (const map of content.maps.values()) {
    mapOpts.appendChild(optionButton(map.name, mapId === map.id, () => {
      mapId = map.id;
      buildMenu();
    }, `${map.widthCells * content.balance.cellSize} × ${map.heightCells * content.balance.cellSize} · vento ${map.windPercent}%`));
  }

  // Veículos
  cardsEl.innerHTML = '';
  for (const def of content.vehicles.values()) {
    const card = el('button', 'card' + (def.id === selectedVehicle ? ' selected' : ''));
    card.type = 'button';
    const cv = el('canvas', 'card-art');
    cv.width = 300;
    cv.height = 150;
    card.appendChild(cv);
    renderVehicleThumb(cv, def.id, profile.equipped, 22);
    card.appendChild(el('div', 'card-name', def.name));
    const weaponNames = def.weaponIds
      .map((wid, i) => {
        const w = content.weapons.get(wid);
        if (!w) return '';
        return `${w.name}${w.ammo < 0 ? '' : ` ×${w.ammo}`}`;
      })
      .join(' · ');
    card.appendChild(el('div', 'card-cls', `${def.className} · Vida ${def.maxHp}`));
    card.appendChild(el('div', 'card-stats', `Comb. ${def.fuel} · PA ${content.balance.paPerTurn} · Mira ${def.angleMinDeci / 10}°–${def.angleMaxDeci / 10}°`));
    card.appendChild(el('div', 'card-weapons', weaponNames));
    card.addEventListener('click', () => {
      unlockAudio();
      playSfx('click');
      selectedVehicle = def.id;
      buildMenu();
    });
    cardsEl.appendChild(card);
  }

  const lineup = mode === 'duel'
    ? '2 veículos'
    : mode === 'teams' ? `${teamSize * 2} veículos em 2 equipes` : `${ffaCount} veículos`;
  menuNote.textContent = `${MODE_LABELS[mode]} · ${lineup} · ${content.maps.get(mapId)?.name ?? ''} · bots ${BOT_SKILLS[skillId]!.label}. Ajuste ângulo e potência, use o vento, mova com combustível e escolha entre a arma livre e a arma limitada.`;
  drawHero();
}

function showMenu(): void {
  garageEl.classList.add('hidden');
  menuEl.classList.remove('hidden');
  buildMenu();
}

/* ---------- partida ---------- */

function makeSetup(): { mapId: string; fighters: FighterConfig[] } {
  const fighters = buildLineup(content, {
    playerVehicleId: selectedVehicle,
    mode,
    teamSize,
    ffaCount,
    botSkill: BOT_SKILLS[skillId] ?? BOT_SKILLS.normal!,
  });
  return { mapId, fighters };
}

function startBattle(setup: { mapId: string; fighters: FighterConfig[] }): void {
  battleSetup = setup;
  const map = content.maps.get(setup.mapId);
  if (!map) throw new Error(`Mapa ausente: ${setup.mapId}`);
  lastMap = map;
  match = new Match(content, {
    mapId: setup.mapId,
    fighters: setup.fighters,
    seed: (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0,
  });
  if (!renderer) renderer = new Renderer(canvas, content.balance);
  renderer.setScene(match.terrain, map);
  renderer.resize();
  shot = null;
  explosions = [];
  floaters = [];
  pending = null;
  postImpactTicks = -1;
  botTicks = 0;
  timerAcc = 0;
  toastTicks = 0;
  toastEl.classList.remove('show');
  screen = 'battle';
  menuEl.classList.add('hidden');
  garageEl.classList.add('hidden');
  overlayEl.classList.add('hidden');
  hudEl.classList.remove('hidden');
  lastTimerShown = -1;
  lastWindShown = NaN;
  refreshHudStatic();
  syncAll();
  const f = match.currentFighter;
  toast(f.index === 0 ? `Turno 1 · sua vez` : `Turno 1 · vez de ${f.name}`, 150);
}

function updateHpBar(fill: HTMLElement, hp: number, max: number): void {
  const pct = Math.max(0, Math.min(100, (hp / max) * 100));
  fill.style.width = `${pct}%`;
  fill.classList.toggle('low', pct <= 30);
}

function rosterUnit(m: Match, index: number): HTMLElement {
  const f = m.fighters[index]!;
  const unit = el('div', 'unit' + (m.turnIndex === f.index && m.phase !== 'finished' ? ' active' : '') + (f.alive ? '' : ' dead') + (f.index === 0 ? ' me' : ''));
  unit.appendChild(el('span', 'udot', f.index === 0 ? '◆' : '●'));
  unit.appendChild(el('span', 'uname', f.index === 0 ? `${f.name} (você)` : f.name));
  const bar = el('span', 'ubar');
  const fill = el('i', '');
  fill.style.width = `${Math.max(0, Math.min(100, (f.hp / f.maxHp) * 100))}%`;
  bar.appendChild(fill);
  unit.appendChild(bar);
  unit.appendChild(el('span', 'uhp', f.alive ? String(f.hp) : '✕'));
  return unit;
}

function refreshHudStatic(): void {
  if (!match) return;
  rosterLeft.innerHTML = '';
  rosterRight.innerHTML = '';
  const cur = match.currentFighter;
  // Esquerda: você e aliados. Direita: todos os oponentes.
  for (const f of match.fighters) {
    if (f.team === match.playerTeam) rosterLeft.appendChild(rosterUnit(match, f.index));
    else rosterRight.appendChild(rosterUnit(match, f.index));
  }
  turnText.textContent = cur.alive
    ? `Turno ${match.turnNumber} · ${cur.index === 0 ? 'sua vez' : cur.name}`
    : `Turno ${match.turnNumber}`;
  initiativeEl.innerHTML = '';
  for (const idx of match.order) {
    const f = match.fighters[idx]!;
    const chip = el('span', 'chip' + (idx === match.turnIndex ? ' active' : '') + (f.alive ? '' : ' dead') + (f.index === 0 ? ' me' : ''), f.name.slice(0, 6));
    chip.title = f.name;
    initiativeEl.appendChild(chip);
  }
  lastTimerShown = -1;
  lastWindShown = NaN;
}

function refreshHudDynamic(): void {
  if (!match) return;
  if (match.turnSecondsLeft !== lastTimerShown) {
    lastTimerShown = match.turnSecondsLeft;
    timerText.textContent = String(match.turnSecondsLeft);
    timerText.classList.toggle('low', match.turnSecondsLeft <= 10);
  }
  if (match.windPerTick !== lastWindShown) {
    lastWindShown = match.windPerTick;
    const w = match.windPerTick;
    if (w === 0) {
      windText.textContent = 'Vento calmo';
      windArrow.style.transform = 'rotate(0deg)';
      windArrow.style.opacity = '0.25';
    } else {
      windText.textContent = `Vento ${Math.abs(w)}`;
      windArrow.style.transform = w > 0 ? 'rotate(0deg)' : 'rotate(180deg)';
      windArrow.style.opacity = '1';
    }
  }
}

function toast(message: string, ticks: number): void {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  toastTicks = ticks;
}

/* ---------- controles ---------- */

function playerFighter(): Match['fighters'][number] | null {
  return match ? match.fighters[0]! : null;
}

function isPlayerTurn(): boolean {
  return !!match && match.phase === 'aiming' && match.currentFighter.index === 0 && match.currentFighter.alive;
}

function canControl(): boolean {
  return isPlayerTurn() && !shot && postImpactTicks < 0;
}

function updateControlsAvailability(): void {
  if (!match) return;
  const m = match;
  const on = canControl();
  const f = m.currentFighter;
  const canMove = on && f.pa >= content.balance.moveCostPa && f.fuel > 0;
  angleRange.disabled = !on;
  powerRange.disabled = !on;
  angleMinus.disabled = !on;
  anglePlus.disabled = !on;
  powerMinus.disabled = !on;
  powerPlus.disabled = !on;
  moveLeft.disabled = !canMove;
  moveRight.disabled = !canMove;
  btnPass.disabled = !on;
  const weapon = f.weapons[f.weaponIndex]!;
  btnFire.disabled = !on || f.pa < content.balance.fireCostPa || f.ammoLeft[f.weaponIndex] === 0;
  btnFire.textContent = weapon.ammo >= 0 && playerFighter()?.index === f.index
    ? `DISPARAR (${f.ammoLeft[f.weaponIndex]})`
    : 'DISPARAR';
  void controlElements;
}

function syncControls(): void {
  if (!match) return;
  const f = match.currentFighter;
  angleRange.min = String(f.def.angleMinDeci / 10);
  angleRange.max = String(f.def.angleMaxDeci / 10);
  angleRange.value = String(f.angleDeci / 10);
  angleVal.textContent = `${(f.angleDeci / 10).toFixed(1)}°`;
  powerRange.value = String(f.powerPermille / 10);
  powerVal.textContent = `${(f.powerPermille / 10).toFixed(1)}%`;
  fuelText.textContent = `Comb. ${Math.round(f.fuel)}`;
  paText.textContent = `PA ${f.pa}`;

  weaponBar.innerHTML = '';
  f.weapons.forEach((w, i) => {
    const ammo = f.ammoLeft[i]!;
    const b = el('button', 'weapon' + (f.weaponIndex === i ? ' active' : '') + (ammo === 0 ? ' empty' : ''));
    b.type = 'button';
    b.appendChild(el('span', 'weapon-name', w.name));
    b.appendChild(el('span', 'weapon-ammo', ammo < 0 ? '∞' : `×${ammo}`));
    b.disabled = !(isPlayerTurn() && canControl() && ammo !== 0);
    b.addEventListener('click', () => {
      if (!match || !canControl()) return;
      if (match.selectWeapon(i)) {
        playSfx('click');
        syncControls();
        updateControlsAvailability();
      }
    });
    weaponBar.appendChild(b);
  });
}

function syncAll(): void {
  syncControls();
  updateControlsAvailability();
}

function pushAim(): void {
  if (!match || !canControl()) return;
  const f = match.currentFighter;
  const angleDeci = Math.round(parseFloat(angleRange.value) * 10);
  const powerPermille = Math.round(parseFloat(powerRange.value) * 10);
  match.aim(angleDeci, powerPermille);
  angleVal.textContent = `${(f.angleDeci / 10).toFixed(1)}°`;
  powerVal.textContent = `${(f.powerPermille / 10).toFixed(1)}%`;
}

function nudgeAngle(deltaDeg: number): void {
  if (!canControl()) return;
  const min = parseFloat(angleRange.min);
  const max = parseFloat(angleRange.max);
  const v = clampInt(Math.round(parseFloat(angleRange.value) + deltaDeg), Math.round(min), Math.round(max));
  angleRange.value = String(v);
  pushAim();
}

function nudgePower(deltaPct: number): void {
  if (!canControl()) return;
  const v = Math.max(0, Math.min(100, parseFloat(powerRange.value) + deltaPct));
  powerRange.value = String(v);
  pushAim();
}

function playerFire(): void {
  if (!match || !canControl()) return;
  const res = match.fire();
  if (res) {
    playSfx('fire');
    beginShot(res);
  }
}

function playerMove(dir: -1 | 1): void {
  if (!match || !canControl()) return;
  const f = match.currentFighter;
  const res = match.move(dir);
  if (res) {
    playSfx('move');
    toast(`Moveu ${res.movedUnits} unidades · Comb. ${Math.round(res.fuelLeft)} · PA ${res.paLeft}`, 70);
    refreshHudStatic();
    syncAll();
    void f;
  } else {
    toast('Caminho bloqueado ou sem combustível/PA', 70);
  }
}

function playerPass(): void {
  if (!match || !canControl()) return;
  if (match.passTurn()) {
    playSfx('click');
    toast('Vez passada', 40);
    finishResolution();
  }
}

/* ---------- fluxo do disparo ---------- */

function beginShot(res: ShotResolution): void {
  pending = res;
  postImpactTicks = -1;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i + 1 < res.path.length; i += 2) {
    xs.push(res.path[i]! / FIX_SCALE);
    ys.push(res.path[i + 1]! / FIX_SCALE);
  }
  if (xs.length === 0) {
    onImpact(res);
    return;
  }
  shot = { xs, ys, index: 0, x: xs[0]!, y: ys[0]!, trail: [{ x: xs[0]!, y: ys[0]! }] };
  if (res.impactKind === 'out') toast('Fora do mapa!', 70);
  syncAll();
}

function addFloater(x: number, y: number, text: string, color: string): void {
  floaters.push({ x, y, text, age: 0, color });
  if (floaters.length > 14) floaters.shift();
}

function onImpact(res: ShotResolution | null): void {
  if (!match) return;
  const debris = lastMap ? biomeLook(lastMap.biome).debris : undefined;
  if (res) {
    if (res.craterRadiusUnits > 0) {
      explosions.push({
        x: res.impactXFix / FIX_SCALE,
        y: res.impactYFix / FIX_SCALE,
        radius: res.craterRadiusUnits,
        age: 0,
        seed: explosionSeed++,
        debris,
      });
      playSfx('explosion', Math.min(1, res.craterRadiusUnits / 100));
      const parts: string[] = [];
      for (const h of res.hits) {
        const f = match.fighters[h.index]!;
        addFloater(f.xFix / FIX_SCALE, f.yFix / FIX_SCALE - f.radiusFix / FIX_SCALE, `-${h.damage}`, h.index === 0 ? '#ff7a6b' : '#ffd166');
        if (h.destroyed) addFloater(f.xFix / FIX_SCALE, f.yFix / FIX_SCALE - f.radiusFix / FIX_SCALE - 30, 'DESTRUÍDO', '#ff6b5b');
        parts.push(h.destroyed ? `${f.name} -${h.damage} (destruído)` : `${f.name} -${h.damage}`);
      }
      for (const fall of res.falls) {
        const f = match.fighters[fall.index]!;
        addFloater(f.xFix / FIX_SCALE, f.yFix / FIX_SCALE - f.radiusFix / FIX_SCALE, `-${fall.damage} queda`, '#ffb86b');
        parts.push(`${f.name} caiu -${fall.damage}`);
        if (fall.destroyed) parts.push(`${f.name} destruído na queda`);
      }
      if (res.hits.length > 0 || res.falls.length > 0) {
        playSfx('hit');
        toast(parts.join(' · '), 90);
      } else {
        toast('Errou!', 70);
      }
      postImpactTicks = IMPACT_PAUSE_TICKS;
    } else {
      if (res.impactKind !== 'out') toast('Errou!', 60);
      postImpactTicks = 18;
    }
  } else {
    postImpactTicks = 18;
  }
  refreshHudStatic();
  syncAll();
}

function finishResolution(): void {
  if (!match) return;
  shot = null;
  pending = null;
  postImpactTicks = -1;
  botTicks = 0;
  timerAcc = 0;
  const info = match.advanceTurn();
  refreshHudStatic();
  if (info.finished) {
    showResult();
    return;
  }
  syncAll();
  const f = match.currentFighter;
  toast(f.index === 0 ? `Turno ${match.turnNumber} · sua vez` : `Turno ${match.turnNumber} · vez de ${f.name}`, 120);
}

function showResult(): void {
  if (!match) return;
  const me = match.fighters[0]!;
  const won = !match.draw && match.winnerTeam === match.playerTeam;
  const title = match.draw ? 'EMPATE' : won ? 'VITÓRIA' : 'DERROTA';
  overlayTitle.textContent = title;
  overlayTitle.className = match.draw ? '' : won ? 'win' : 'lose';
  const mapName = lastMap?.name ?? '';
  overlaySub.textContent = `${MODE_LABELS[mode]} · ${mapName} · ${match.turnNumber} turnos · dano causado: ${me.damageDealt} · abates: ${me.kills}`;

  const reward = applyBattleReward(content, profile, { won, draw: match.draw, damage: me.damageDealt });
  saveProfile(profile);
  updateProfileChip();
  overlayRewards.innerHTML = '';
  overlayRewards.appendChild(el('span', 'reward', `+${reward.credits} créditos ◆`));
  overlayRewards.appendChild(el('span', 'reward', `+${reward.xp} XP`));
  if (reward.leveledUp) overlayRewards.appendChild(el('span', 'reward levelup', `Subiu para o nível ${reward.levelAfter}!`));
  playSfx(match.draw ? 'click' : won ? 'win' : 'lose');
  overlayEl.classList.remove('hidden');
  syncAll();
}

/* ---------- laço fixo ---------- */

function tick(): void {
  if (!match) return;
  if (toastTicks > 0) {
    toastTicks--;
    if (toastTicks === 0) toastEl.classList.remove('show');
  }
  if (shot) {
    if (shot.index < shot.xs.length - 1) {
      shot.index++;
      shot.x = shot.xs[shot.index]!;
      shot.y = shot.ys[shot.index]!;
      shot.trail.push({ x: shot.x, y: shot.y });
      if (shot.trail.length > 22) shot.trail.shift();
    } else {
      const res = pending;
      shot = null;
      onImpact(res);
    }
    return;
  }
  if (postImpactTicks > 0) {
    postImpactTicks--;
    if (postImpactTicks === 0) finishResolution();
    return;
  }
  if (match.phase !== 'aiming') return;

  timerAcc++;
  if (timerAcc >= TICKS_PER_SECOND) {
    timerAcc = 0;
    if (match.tickSecond()) {
      toast('Tempo esgotado!', 56);
      pending = null;
      postImpactTicks = 36;
      syncAll();
      return;
    }
  }

  if (match.currentFighter.isBot) {
    botTicks++;
    if (botTicks >= BOT_DELAY_TICKS) {
      botTicks = 0;
      const action = match.botAction();
      if (action) {
        match.selectWeapon(action.weaponIndex);
        match.aim(action.angleDeci, action.powerPermille);
        syncControls();
        const res = match.fire();
        if (res) {
          playSfx('fire');
          beginShot(res);
        }
      }
    }
  }
}

function visualState(): VisualState {
  const m = match!;
  const fighters: VisualFighter[] = m.fighters.map((f) => ({
    x: f.xFix / FIX_SCALE,
    y: f.yFix / FIX_SCALE,
    radius: f.radiusFix / FIX_SCALE,
    angleDeg: f.angleDeci / 10,
    alive: f.alive,
    isBot: f.isBot,
    isPlayer: f.index === 0,
    team: f.team,
    vehicleId: f.vehicleId,
    dir: f.team === m.playerTeam ? 1 : -1,
    active: m.phase === 'aiming' && m.turnIndex === f.index,
    aiming: m.phase === 'aiming' && m.turnIndex === f.index && f.index === 0,
    themeId: f.index === 0 ? profile.equipped : 'padrao',
  }));
  return { fighters, turnIndex: m.turnIndex, showMinimap: hudEl.classList.contains('hidden') === false };
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dtRaw = lastTime === 0 ? 0 : (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(0.1, Math.max(0, dtRaw));
  if (screen !== 'battle' || !match || !renderer) return;

  acc += dt;
  let steps = 0;
  while (acc >= TICK_DT && steps < 6) {
    acc -= TICK_DT;
    steps++;
    tick();
  }
  if (steps === 6) acc = 0;

  if (explosions.length > 0) {
    for (const e of explosions) e.age += dt;
    explosions = explosions.filter((e) => e.age < 1.2);
  }
  if (floaters.length > 0) {
    for (const f of floaters) f.age += dt;
    floaters = floaters.filter((f) => f.age < 1.15);
  }
  refreshHudDynamic();
  renderer.render(visualState(), shot, explosions, floaters, dt);
}

/* ---------- garagem ---------- */

function renderGarage(): void {
  garageCredits.textContent = String(profile.credits);
  renderVehicleThumb(garagePreview, selectedVehicle, garageTheme, 22);
  const item = COSMETICS.find((c) => c.id === garageTheme) ?? COSMETICS[0]!;
  garageName.textContent = item.name;
  garageDesc.textContent = `Prévia no ${content.vehicles.get(selectedVehicle)?.name ?? ''}. ${item.description}`;
  garageList.innerHTML = '';
  for (const c of COSMETICS) {
    const owned = profile.owned.includes(c.id);
    const equipped = profile.equipped === c.id;
    const b = el('button', 'garage-item' + (garageTheme === c.id ? ' active' : '') + (equipped ? ' equipped' : ''));
    b.type = 'button';
    b.appendChild(el('span', 'gi-name', c.name));
    b.appendChild(el('span', 'gi-state', equipped ? 'EQUIPADO' : owned ? 'EQUIPAR' : `◆ ${c.cost}`));
    b.addEventListener('click', () => {
      unlockAudio();
      garageTheme = c.id;
      if (owned) {
        if (equipCosmetic(profile, c.id)) {
          saveProfile(profile);
          playSfx('select');
          garageMsg.textContent = `${c.name} equipado.`;
        }
      } else {
        if (buyCosmetic(profile, c.id, c.cost)) {
          equipCosmetic(profile, c.id);
          saveProfile(profile);
          playSfx('buy');
          garageMsg.textContent = `${c.name} comprado e equipado!`;
        } else {
          playSfx('click');
          garageMsg.textContent = `Créditos insuficientes: faltam ${c.cost - profile.credits} ◆. Ganhe créditos jogando partidas.`;
        }
      }
      updateProfileChip();
      renderGarage();
      if (screen === 'menu') buildMenu();
    });
    garageList.appendChild(b);
  }
}

function openGarage(): void {
  garageTheme = profile.equipped;
  garageMsg.textContent = '';
  renderGarage();
  garageEl.classList.remove('hidden');
}

/* ---------- eventos ---------- */

btnPlay.addEventListener('click', () => {
  unlockAudio();
  playSfx('click');
  startBattle(makeSetup());
});

btnRematch.addEventListener('click', () => {
  if (!battleSetup) return;
  unlockAudio();
  playSfx('click');
  startBattle(battleSetup);
});

function leaveBattle(): void {
  screen = 'menu';
  match = null;
  battleSetup = null;
  shot = null;
  overlayEl.classList.add('hidden');
  hudEl.classList.add('hidden');
  toastEl.classList.remove('show');
  playSfx('click');
  showMenu();
}

btnMenu.addEventListener('click', leaveBattle);
btnQuit.addEventListener('click', leaveBattle);

btnFire.addEventListener('click', playerFire);
angleRange.addEventListener('input', pushAim);
powerRange.addEventListener('input', pushAim);
angleMinus.addEventListener('click', () => nudgeAngle(-1));
anglePlus.addEventListener('click', () => nudgeAngle(1));
powerMinus.addEventListener('click', () => nudgePower(-2));
powerPlus.addEventListener('click', () => nudgePower(2));
moveLeft.addEventListener('click', () => playerMove(-1));
moveRight.addEventListener('click', () => playerMove(1));
btnPass.addEventListener('click', playerPass);

btnGarage.addEventListener('click', () => {
  unlockAudio();
  playSfx('click');
  openGarage();
});
btnGarageClose.addEventListener('click', () => {
  playSfx('click');
  garageEl.classList.add('hidden');
  buildMenu();
});
btnSound.addEventListener('click', () => {
  unlockAudio();
  profile.sound = !profile.sound;
  saveProfile(profile);
  updateProfileChip();
  if (profile.sound) playSfx('select');
});

document.addEventListener('pointerdown', () => unlockAudio(), { once: false });

document.addEventListener('keydown', (e) => {
  if (screen !== 'battle') return;
  if (e.code === 'ArrowLeft') { nudgeAngle(-1); e.preventDefault(); }
  else if (e.code === 'ArrowRight') { nudgeAngle(1); e.preventDefault(); }
  else if (e.code === 'ArrowUp') { nudgePower(2); e.preventDefault(); }
  else if (e.code === 'ArrowDown') { nudgePower(-2); e.preventDefault(); }
  else if (e.code === 'KeyA') { playerMove(-1); e.preventDefault(); }
  else if (e.code === 'KeyD') { playerMove(1); e.preventDefault(); }
  else if (e.code === 'Space') { playerFire(); e.preventDefault(); }
  else if (e.code === 'KeyP') { playerPass(); e.preventDefault(); }
});

window.addEventListener('resize', () => renderer?.resize());
window.addEventListener('orientationchange', () => {
  setTimeout(() => renderer?.resize(), 120);
});

updateProfileChip();
buildMenu();
requestAnimationFrame(frame);
