import './style.css';
import {
  ESSENCES,
  ESSENCE_MAP,
  SPELL_FORMS,
  SPELL_FORM_MAP,
  SPELL_SEALS,
  SPELL_SEAL_MAP,
  VERTICAL_SLICE_ESSENCES,
  canPairEssences,
  getExceptionPair,
  getExceptionPartner,
  loadRunSave,
  type CraftedSpell,
  type EssenceId,
} from './game/data';
import { HexwrathEngine, type FloatingTextEvent, type HudSnapshot, type RewardOption } from './game/engine';

const root = document.getElementById('game-root')!;
const floatLayer = document.getElementById('float-layer')!;
const titleScreen = document.getElementById('title-screen')!;
const gameoverScreen = document.getElementById('gameover-screen')!;
const rewardModal = document.getElementById('reward-modal')!;
const rewardCards = document.getElementById('reward-cards')!;
const hud = document.getElementById('hud')!;
const craftModal = document.getElementById('craft-modal')!;

const btnPlay = document.getElementById('btn-play')!;
const btnResume = document.getElementById('btn-resume')!;
const btnRetry = document.getElementById('btn-retry')!;
const btnOpenCraft = document.getElementById('btn-open-craft')!;
const btnCloseCraft = document.getElementById('btn-close-craft')!;
const btnBreakWheel = document.getElementById('btn-break-wheel')!;

const hpText = document.getElementById('hp-text')!;
const hpFill = document.getElementById('hp-fill')!;
const stageText = document.getElementById('stage-text')!;
const enemyCount = document.getElementById('enemy-count')!;
const bannerText = document.getElementById('banner-text')!;
const damageFlash = document.getElementById('damage-flash')!;
const hitMarker = document.getElementById('hit-marker')!;
const gameoverStats = document.getElementById('gameover-stats')!;

const leftHandBtn = document.getElementById('btn-cast-left') as HTMLButtonElement;
const rightHandBtn = document.getElementById('btn-cast-right') as HTMLButtonElement;
const defenseBtn = document.getElementById('btn-defense') as HTMLButtonElement;
const grabBtn = document.getElementById('btn-grab') as HTMLButtonElement;
const grabLabel = document.getElementById('grab-label')!;
const leftHandName = document.getElementById('left-hand-name')!;
const leftHandMeta = document.getElementById('left-hand-meta')!;
const rightHandName = document.getElementById('right-hand-name')!;
const rightHandMeta = document.getElementById('right-hand-meta')!;

const craftStatus = document.getElementById('craft-status')!;
const wheelSvg = document.getElementById('essence-wheel-svg')!;
const tabLeft = document.getElementById('tab-left')!;
const tabRight = document.getElementById('tab-right')!;
const essencePicker = document.getElementById('essence-picker')!;
const formPicker = document.getElementById('form-picker')!;
const sealPicker = document.getElementById('seal-picker')!;

let editingHand: 'left' | 'right' = 'right';
let gameStarted = false;
let lastRewardRef: RewardOption[] | null = null;

function spawnFloatText(evt: FloatingTextEvent): void {
  const el = document.createElement('div');
  el.className = evt.big ? 'float-num big' : 'float-num';
  el.textContent = evt.text;
  el.style.left = `${evt.x}px`;
  el.style.top = `${evt.y}px`;
  el.style.color = evt.color;
  floatLayer.appendChild(el);
  window.setTimeout(() => el.remove(), 750);
}

function renderRewards(choices: RewardOption[] | null): void {
  if (choices === lastRewardRef) return;
  lastRewardRef = choices;
  if (!choices) {
    rewardModal.classList.add('hidden');
    return;
  }
  rewardCards.innerHTML = '';
  for (const r of choices) {
    const card = document.createElement('button');
    card.className = 'reward-card';
    card.style.borderColor = r.accent;
    const t = document.createElement('strong');
    t.textContent = r.title;
    t.style.color = r.accent;
    const d = document.createElement('span');
    d.textContent = r.desc;
    card.append(t, d);
    card.addEventListener('click', () => {
      engine.pickReward(r.id);
    });
    rewardCards.appendChild(card);
  }
  rewardModal.classList.remove('hidden');
}

const engine = new HexwrathEngine(
  root,
  (snap: HudSnapshot) => {
    hpText.textContent = `${snap.hp} / ${snap.maxHp}`;
    hpFill.style.width = `${Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100))}%`;
    stageText.textContent =
      snap.loopCount > 0
        ? `DÖNGÜ ${snap.loopCount} · F${snap.floor} R${snap.room}`
        : `FLOOR ${snap.floor} · ROOM ${snap.room}`;
    enemyCount.textContent = `${snap.enemiesAlive} DÜŞMAN`;
    bannerText.textContent = snap.bannerText;
    damageFlash.style.opacity = String(snap.damageFlash * 0.8);
    hitMarker.style.opacity = String(snap.hitMarker);

    leftHandName.textContent = SPELL_FORM_MAP[snap.leftHand.form].shortTr;
    leftHandMeta.textContent = `${ESSENCE_MAP[snap.leftHand.essence].nameTr} · ${SPELL_SEAL_MAP[snap.leftHand.seal].shortTr}`;
    leftHandBtn.style.borderColor = ESSENCE_MAP[snap.leftHand.essence].color;
    (leftHandBtn.querySelector('.cd-overlay') as HTMLElement).style.height = `${Math.min(100, snap.leftCooldownRatio * 100)}%`;

    rightHandName.textContent = SPELL_FORM_MAP[snap.rightHand.form].shortTr;
    rightHandMeta.textContent = `${ESSENCE_MAP[snap.rightHand.essence].nameTr} · ${SPELL_SEAL_MAP[snap.rightHand.seal].shortTr}`;
    rightHandBtn.style.borderColor = ESSENCE_MAP[snap.rightHand.essence].color;
    (rightHandBtn.querySelector('.cd-overlay') as HTMLElement).style.height = `${Math.min(100, snap.rightCooldownRatio * 100)}%`;

    (defenseBtn.querySelector('.cd-overlay') as HTMLElement).style.height = `${Math.min(100, snap.defenseCooldownRatio * 100)}%`;
    defenseBtn.classList.toggle('blocking', snap.blocking);

    grabBtn.classList.toggle('hidden', !snap.canGrab && !snap.isHolding);
    grabLabel.textContent = snap.isHolding ? 'FIRLAT' : 'KAP';

    renderRewards(snap.rewardChoices);

    if (snap.gameOver && gameoverScreen.classList.contains('hidden')) {
      gameoverStats.textContent = `Floor ${snap.floor} · Room ${snap.room} · ${snap.kills} düşman devrildi.`;
      gameoverScreen.classList.remove('hidden');
    }
  },
  spawnFloatText
);

if (loadRunSave()) {
  btnResume.classList.remove('hidden');
}

btnPlay.addEventListener('click', () => {
  titleScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  gameStarted = true;
  engine.startNewRun();
});

btnResume.addEventListener('click', () => {
  titleScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  gameStarted = true;
  engine.resumeRun();
});

btnRetry.addEventListener('click', () => {
  gameoverScreen.classList.add('hidden');
  engine.startNewRun();
});

function openCraft(): void {
  if (!gameStarted || !rewardModal.classList.contains('hidden')) return;
  engine.setPaused(true);
  craftModal.classList.remove('hidden');
  renderCraftUI();
}

function closeCraft(): void {
  craftModal.classList.add('hidden');
  engine.setPaused(false);
}

btnOpenCraft.addEventListener('click', openCraft);
btnCloseCraft.addEventListener('click', closeCraft);

tabLeft.addEventListener('click', () => {
  editingHand = 'left';
  renderCraftUI();
});

tabRight.addEventListener('click', () => {
  editingHand = 'right';
  renderCraftUI();
});

btnBreakWheel.addEventListener('click', () => {
  engine.toggleBreakWheel();
  renderCraftUI();
});

function renderCraftUI(): void {
  const save = engine.getSaveSnapshot();
  const activeSpell: CraftedSpell = editingHand === 'left' ? save.leftHand : save.rightHand;
  const otherSpell: CraftedSpell = editingHand === 'left' ? save.rightHand : save.leftHand;

  tabLeft.classList.toggle('active', editingHand === 'left');
  tabRight.classList.toggle('active', editingHand === 'right');

  const exc = getExceptionPair(save.leftHand.essence, save.rightHand.essence);
  if (save.wheelBroken) {
    craftStatus.textContent = '⚠ LANET: DAİRE KIRILDI — Tüm 6 aktif Öz serbest!';
  } else if (exc) {
    craftStatus.textContent = `⚡ İSTİSNA: ${ESSENCE_MAP[save.leftHand.essence].nameTr} ↔ ${ESSENCE_MAP[save.rightHand.essence].nameTr} (${exc.nameTr})`;
  } else {
    craftStatus.textContent = `Sol: ${ESSENCE_MAP[save.leftHand.essence].nameTr} · Sağ: ${ESSENCE_MAP[save.rightHand.essence].nameTr}`;
  }
  btnBreakWheel.textContent = save.wheelBroken ? 'MÜHÜRLE' : 'DAİREYİ KIR';

  const cx = 130;
  const cy = 130;
  const r = 98;
  const svgParts: string[] = [];

  svgParts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(212,184,140,0.22)" stroke-width="2" />`);

  const partnerInfo = getExceptionPartner(activeSpell.essence);
  if (partnerInfo) {
    const aIdx = ESSENCE_MAP[activeSpell.essence].index;
    const bIdx = ESSENCE_MAP[partnerInfo.partner].index;
    const angA = (aIdx / 12) * Math.PI * 2 - Math.PI / 2;
    const angB = (bIdx / 12) * Math.PI * 2 - Math.PI / 2;
    svgParts.push(
      `<line x1="${cx + Math.cos(angA) * r}" y1="${cy + Math.sin(angA) * r}" x2="${cx + Math.cos(angB) * r}" y2="${cy + Math.sin(angB) * r}" stroke="#ff6429" stroke-width="2.2" stroke-dasharray="5 4" opacity="0.9" />`
    );
  }

  for (const ess of ESSENCES) {
    const ang = (ess.index / 12) * Math.PI * 2 - Math.PI / 2;
    const nx = cx + Math.cos(ang) * r;
    const ny = cy + Math.sin(ang) * r;
    const allowed = canPairEssences(ess.id, otherSpell.essence, save.wheelBroken);
    const isActive = ess.id === activeSpell.essence;
    const isExc = getExceptionPair(ess.id, otherSpell.essence) !== null;

    const stroke = isActive ? '#ffd97d' : isExc ? '#ff6429' : allowed && ess.verticalSlice ? ess.color : '#3a3446';
    const fill = isActive ? ess.color : ess.verticalSlice && allowed ? 'rgba(22,19,30,0.96)' : 'rgba(14,12,20,0.72)';
    const textFill = isActive ? '#0b0a10' : ess.verticalSlice && allowed ? '#ece7f2' : '#655c75';
    const nodeR = isActive ? 20 : ess.verticalSlice ? 17 : 12;

    svgParts.push(`<circle cx="${nx}" cy="${ny}" r="${nodeR}" fill="${fill}" stroke="${stroke}" stroke-width="${isActive ? 3 : 1.6}" />`);
    svgParts.push(
      `<text x="${nx}" y="${ny + 3.5}" text-anchor="middle" font-size="${ess.verticalSlice ? 8.5 : 6.8}" font-weight="700" fill="${textFill}">${ess.nameTr.slice(0, 4)}</text>`
    );
  }
  svgParts.push(`<text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="10" fill="#ffd97d" font-weight="800">12'Lİ ÖZ</text>`);
  svgParts.push(`<text x="${cx}" y="${cy + 10}" text-anchor="middle" font-size="9" fill="#9e95ad">${save.wheelBroken ? 'KIRIK' : 'DAİRESİ'}</text>`);
  wheelSvg.innerHTML = svgParts.join('');

  essencePicker.innerHTML = '';
  for (const essId of VERTICAL_SLICE_ESSENCES) {
    const ess = ESSENCE_MAP[essId];
    const allowed = canPairEssences(essId, otherSpell.essence, save.wheelBroken);
    const isExc = getExceptionPair(essId, otherSpell.essence) !== null;
    const btn = document.createElement('button');
    btn.className = `chip ${activeSpell.essence === essId ? 'selected' : ''} ${!allowed ? 'locked' : ''} ${isExc ? 'exception' : ''}`;
    btn.textContent = isExc ? `${ess.nameTr} ⚡` : ess.nameTr;
    btn.style.borderColor = activeSpell.essence === essId ? '#ffd97d' : ess.color;
    btn.addEventListener('click', () => {
      const res = engine.tryEquipSpell(editingHand, { ...activeSpell, essence: essId as EssenceId });
      if (!res.ok && res.reason) {
        craftStatus.textContent = `✕ ${res.reason}`;
      }
      renderCraftUI();
    });
    essencePicker.appendChild(btn);
  }

  formPicker.innerHTML = '';
  for (const form of SPELL_FORMS) {
    const btn = document.createElement('button');
    btn.className = `chip ${activeSpell.form === form.id ? 'selected' : ''}`;
    btn.textContent = form.nameTr;
    btn.addEventListener('click', () => {
      engine.tryEquipSpell(editingHand, { ...activeSpell, form: form.id });
      renderCraftUI();
    });
    formPicker.appendChild(btn);
  }

  sealPicker.innerHTML = '';
  for (const seal of SPELL_SEALS) {
    const btn = document.createElement('button');
    btn.className = `chip ${activeSpell.seal === seal.id ? 'selected' : ''}`;
    btn.textContent = seal.nameTr;
    btn.addEventListener('click', () => {
      engine.tryEquipSpell(editingHand, { ...activeSpell, seal: seal.id });
      renderCraftUI();
    });
    sealPicker.appendChild(btn);
  }
}

// ---------- Multi-touch Model 1 Mobile Controls ----------
const joyBase = document.getElementById('joystick-base')!;
const joyKnob = document.getElementById('joystick-knob')!;
let joyPointerId: number | null = null;
let joyCenter = { x: 0, y: 0 };

joyBase.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  joyPointerId = e.pointerId;
  joyBase.setPointerCapture(e.pointerId);
  const rect = joyBase.getBoundingClientRect();
  joyCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  updateJoystick(e.clientX, e.clientY);
});
joyBase.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyPointerId) return;
  updateJoystick(e.clientX, e.clientY);
});
const resetJoystick = (e: PointerEvent) => {
  if (e.pointerId !== joyPointerId) return;
  joyPointerId = null;
  joyKnob.style.transform = 'translate(-50%, -50%)';
  engine.setMoveInput(0, 0);
};
joyBase.addEventListener('pointerup', resetJoystick);
joyBase.addEventListener('pointercancel', resetJoystick);

function updateJoystick(clientX: number, clientY: number): void {
  const maxR = 34;
  let dx = clientX - joyCenter.x;
  let dy = clientY - joyCenter.y;
  const dist = Math.hypot(dx, dy);
  if (dist > maxR) {
    dx = (dx / dist) * maxR;
    dy = (dy / dist) * maxR;
  }
  joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  engine.setMoveInput(dx / maxR, -dy / maxR);
}

const lookZone = document.getElementById('look-zone')!;
let lookPointerId: number | null = null;
let lastLook = { x: 0, y: 0 };

lookZone.addEventListener('pointerdown', (e) => {
  if (lookPointerId !== null) return;
  lookPointerId = e.pointerId;
  lookZone.setPointerCapture(e.pointerId);
  lastLook = { x: e.clientX, y: e.clientY };
});
lookZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== lookPointerId) return;
  engine.addLookDelta(e.clientX - lastLook.x, e.clientY - lastLook.y);
  lastLook = { x: e.clientX, y: e.clientY };
});
const endLook = (e: PointerEvent) => {
  if (e.pointerId === lookPointerId) lookPointerId = null;
};
lookZone.addEventListener('pointerup', endLook);
lookZone.addEventListener('pointercancel', endLook);

function bindCastButton(btn: HTMLButtonElement, hand: 'left' | 'right'): void {
  let pid: number | null = null;
  let last = { x: 0, y: 0 };

  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    pid = e.pointerId;
    btn.setPointerCapture(e.pointerId);
    last = { x: e.clientX, y: e.clientY };
    engine.castHand(hand);
  });
  btn.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    engine.addLookDelta(e.clientX - last.x, e.clientY - last.y);
    last = { x: e.clientX, y: e.clientY };
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId === pid) pid = null;
  };
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointercancel', end);
}

bindCastButton(leftHandBtn, 'left');
bindCastButton(rightHandBtn, 'right');

defenseBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  engine.triggerDefenseDown();
});
defenseBtn.addEventListener('pointerup', () => engine.triggerDefenseUp());
defenseBtn.addEventListener('pointercancel', () => engine.triggerDefenseUp());

grabBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  engine.interactThrowable();
});

// Desktop fallback
const keys = new Set<string>();
function syncKeyboardMove(): void {
  let x = 0;
  let y = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
  engine.setMoveInput(x, y);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyC' || e.code === 'Tab') {
    e.preventDefault();
    if (craftModal.classList.contains('hidden')) openCraft();
    else closeCraft();
    return;
  }
  if (!gameStarted || !craftModal.classList.contains('hidden') || !rewardModal.classList.contains('hidden')) return;

  keys.add(e.code);
  syncKeyboardMove();

  if (e.code === 'KeyQ') engine.castHand('left');
  if (e.code === 'KeyE') engine.castHand('right');
  if (e.code === 'KeyF') engine.interactThrowable();
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'Space') && !e.repeat) {
    engine.triggerDefenseDown();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  syncKeyboardMove();
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'Space') {
    engine.triggerDefenseUp();
  }
});

void engine.init();
