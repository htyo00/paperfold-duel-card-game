// main.js — PAPERFOLD DUEL game state, campaign flow, input and screens.
// Origami card duel: read the rival's telegraphed intent, commit 1-3 cards
// into a combo, counter its suit on the wheel, and fold five rivals in a row.
import { SUITS, SEASONS, COUNTERED_BY, buildDeck, shuffleDeck, makeCard, makeRng } from './cards.js';
import { RIVALS, BOONS, defaultBoons } from './rivals.js';
import { COMBO_CHART, evaluateCombo, resolveClash } from './engine.js';
import { chooseRivalCombo, findBestHint } from './ai.js';
import { cardHtml, cardBackHtml, counterWheelHtml, lifeBarHtml, energyPipsHtml } from './render.js';
import * as sfx from './audio.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const BASE_ENERGY = 7;
const BASE_HAND = 7;
let fastMode = false;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, fastMode ? Math.min(ms, 25) : ms));

const state = {
  phase: 'title', // title | select | clash | boon | victory | defeat
  paused: false,
  rng: makeRng(Number(params.get('seed')) || 20261218),
  rivalIndex: 0, round: 1, seasonIdx: 0,
  playerHp: 40, playerMaxHp: 40, rivalHp: 30, rivalMaxHp: 30,
  playerWard: 0, energy: BASE_ENERGY,
  playerDeck: [], playerDiscard: [], playerHand: [],
  rivalDeck: [], rivalDiscard: [], rivalHand: [],
  intent: null, selected: new Set(), hinted: new Set(),
  boons: defaultBoons(), boonChoices: [],
  score: 0, clashesWon: 0, bestCombo: '—', log: [], hintsLeft: 3,
  lastClash: null, unlocked: 0,
};

function saveProgress() {
  try {
    localStorage.setItem('paperfold-duel', JSON.stringify({
      unlocked: state.unlocked, score: state.score, muted: sfx.isMuted(),
    }));
  } catch { /* storage may be unavailable; the game still plays */ }
}
function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem('paperfold-duel') || '{}');
    state.unlocked = Math.min(saved.unlocked || 0, RIVALS.length - 1);
    if (saved.muted) sfx.setMuted(true);
  } catch { /* fresh start */ }
}

function addLog(html) {
  state.log.unshift(html);
  state.log = state.log.slice(0, 9);
}

function drawCards(side, count) {
  const deckKey = side === 'player' ? 'playerDeck' : 'rivalDeck';
  const discardKey = side === 'player' ? 'playerDiscard' : 'rivalDiscard';
  const handKey = side === 'player' ? 'playerHand' : 'rivalHand';
  while (state[handKey].length < count) {
    if (state[deckKey].length === 0) {
      state[deckKey] = shuffleDeck(state[discardKey], state.rng);
      state[discardKey] = [];
      if (state[deckKey].length === 0) break;
    }
    state[handKey].push(state[deckKey].pop());
  }
}

function startCampaign(rivalIndex = 0) {
  state.rivalIndex = rivalIndex;
  state.boons = defaultBoons();
  state.playerMaxHp = 40;
  state.playerHp = 40;
  state.score = 0; state.clashesWon = 0; state.bestCombo = '—';
  startMatch();
}

function startMatch() {
  const rival = RIVALS[state.rivalIndex];
  state.rivalMaxHp = rival.hp;
  state.rivalHp = rival.hp;
  state.round = 1;
  state.hintsLeft = 3;
  state.playerDeck = buildDeck(state.rng);
  state.rivalDeck = buildDeck(state.rng);
  state.playerDiscard = []; state.rivalDiscard = [];
  state.playerHand = []; state.rivalHand = [];
  state.log = [`<b>${rival.name}</b> — “${rival.taunt}”`];
  startRound();
}

function startRound() {
  const rival = RIVALS[state.rivalIndex];
  state.phase = 'select';
  state.seasonIdx = (state.round - 1) % SEASONS.length;
  state.selected.clear(); state.hinted.clear();
  state.lastClash = null;
  state.energy = BASE_ENERGY + (state.boons.energy ? 1 : 0);
  state.playerWard = state.boons.ward ? 3 : 0;
  drawCards('player', BASE_HAND + (state.boons.draw ? 1 : 0));
  drawCards('rival', BASE_HAND);
  // The rival commits first and telegraphs power + threat suit.
  state.intent = chooseRivalCombo(state.rivalHand, rival.energy, {
    seasonSuit: SEASONS[state.seasonIdx].suit, skill: rival.skill, playerHand: state.playerHand,
  }, state.rng);
  const threat = SUITS[state.intent.suit];
  addLog(`Round ${state.round}: intent <b>${state.intent.power}</b> ${threat.shape}${threat.name} — counter with <b>${SUITS[COUNTERED_BY[state.intent.suit]].shape}${SUITS[COUNTERED_BY[state.intent.suit]].name}</b>.`);
  sfx.playDealSound();
  render();
}

function selectedCards() {
  return state.playerHand.filter((c) => state.selected.has(c.uid));
}
function selectedCost() {
  return selectedCards().reduce((sum, c) => sum + c.cost, 0);
}
function previewCombo() {
  const cards = selectedCards();
  if (!cards.length || !state.intent) return null;
  return evaluateCombo(cards, {
    seasonSuit: SEASONS[state.seasonIdx].suit, threatSuit: state.intent.suit, boons: state.boons,
  });
}

function toggleCard(uid) {
  if (state.phase !== 'select' || state.paused) return;
  const card = state.playerHand.find((c) => c.uid === uid);
  if (!card) return;
  if (state.selected.has(uid)) state.selected.delete(uid);
  else {
    if (state.selected.size >= 3) { addLog('Commit at most <b>3 cards</b> per clash.'); render(); return; }
    if (selectedCost() + card.cost > state.energy) { addLog(`Not enough <b>fold points ✦</b> for ${card.name}.`); render(); return; }
    state.selected.add(uid);
  }
  state.hinted.clear();
  sfx.playSelectSound();
  render();
}

function useHint() {
  if (state.phase !== 'select' || state.paused) return;
  if (state.hintsLeft <= 0) { addLog('No <b>hints</b> left this match — read the wheel!'); render(); return; }
  state.hintsLeft--;
  const { combo, report, searched } = findBestHint(state.playerHand, state.energy, state.intent, {
    seasonSuit: SEASONS[state.seasonIdx].suit, boons: state.boons, playerBoons: state.boons,
    playerWard: state.playerWard,
  });
  state.selected = new Set(combo.cards.map((c) => c.uid));
  state.hinted = new Set(combo.cards.map((c) => c.uid));
  addLog(`✦ Hint searched <b>${searched}</b> combos: <b>${combo.type}</b> — deals ${report.damageToRival}, takes ${report.damageToPlayer}.`);
  sfx.playBoonSound();
  render();
}

function undoSelection() {
  if (state.phase !== 'select') return;
  state.selected.clear(); state.hinted.clear();
  render();
}

function floatNumber(text, x, y, cls = '') {
  const el = document.createElement('div');
  el.className = `float-num ${cls}`;
  el.textContent = text;
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  $('float-layer').appendChild(el);
  setTimeout(() => el.remove(), fastMode ? 60 : 1300);
}

async function clash() {
  if (state.phase !== 'select' || state.paused) return;
  const cards = selectedCards();
  if (!cards.length) { addLog('Select <b>1–3 cards</b>, then CLASH!'); render(); return; }
  state.phase = 'clash';
  const report = resolveClash(cards, state.intent.cards, {
    seasonSuit: SEASONS[state.seasonIdx].suit,
    playerBoons: state.boons, playerWard: state.playerWard,
  });
  state.lastClash = report;
  sfx.playClashSound();
  render();
  await delay(650);
  // Apply the outcome: damage, ward, koi healing, maple refund into score.
  state.rivalHp -= report.damageToRival;
  state.playerHp -= report.damageToPlayer;
  if (report.player.heal) state.playerHp = Math.min(state.playerMaxHp, state.playerHp + report.player.heal);
  if (report.rival.heal) state.rivalHp = Math.min(state.rivalMaxHp, state.rivalHp + report.rival.heal);
  state.score += report.damageToRival * 10 + (report.diff > 0 ? 25 : 0) + report.player.refund * 5;
  if (report.diff > 0) state.clashesWon++;
  if (report.player.power > (state.bestPower || 0)) { state.bestPower = report.player.power; state.bestCombo = report.player.type; }
  if (report.damageToRival > 0) floatNumber(`-${report.damageToRival}`, 330, 120);
  if (report.damageToPlayer > 0) { floatNumber(`-${report.damageToPlayer}`, 330, 330); sfx.playHurtSound(); }
  if (report.player.heal > 0) floatNumber(`+${report.player.heal} ♥`, 120, 330, 'heal');
  if (report.diff !== 0 && report.damageToRival === 0 && report.damageToPlayer === 0) floatNumber('WARD BLOCKS!', 250, 210, 'block');
  if (report.diff === 0) floatNumber('EVEN FOLD', 270, 210, 'block');
  $('arena').classList.remove('shake'); void $('arena').offsetWidth; $('arena').classList.add('shake');
  addLog(`<b>${report.player.type} ${report.player.power}</b> vs <b>${report.rival.type} ${report.rival.power}</b> — ` +
    (report.damageToRival ? `<span class="good">rival -${report.damageToRival} life</span>`
      : report.damageToPlayer ? `<span class="bad">you -${report.damageToPlayer} life</span>` : 'ward held, no damage'));
  render();
  await delay(950);
  // Discard committed cards and move on.
  state.playerHand = state.playerHand.filter((c) => !state.selected.has(c.uid));
  state.playerDiscard.push(...cards);
  const rivalPlayed = new Set(state.intent.cards.map((c) => c.uid));
  state.rivalHand = state.rivalHand.filter((c) => !rivalPlayed.has(c.uid));
  state.rivalDiscard.push(...state.intent.cards);
  state.selected.clear(); state.hinted.clear();
  if (state.rivalHp <= 0) return rivalDefeated();
  if (state.playerHp <= 0) return playerDefeated();
  state.round++;
  startRound();
}

function rivalDefeated() {
  const rival = RIVALS[state.rivalIndex];
  state.score += 200 + state.rivalIndex * 100;
  state.unlocked = Math.max(state.unlocked, Math.min(state.rivalIndex + 1, RIVALS.length - 1));
  saveProgress();
  if (state.rivalIndex >= RIVALS.length - 1) {
    state.phase = 'victory';
    sfx.playWinSound();
  } else {
    state.phase = 'boon';
    const pool = BOONS.filter((b) => !state.boons[b.id]);
    state.boonChoices = [];
    while (state.boonChoices.length < 3 && pool.length) {
      state.boonChoices.push(pool.splice(Math.floor(state.rng() * pool.length), 1)[0]);
    }
    sfx.playWinSound();
  }
  addLog(`<span class="good"><b>${rival.name} folded!</b></span>`);
  render();
}

function chooseBoon(id) {
  if (state.phase !== 'boon') return;
  state.boons[id] = 1;
  if (id === 'vitality') { state.playerMaxHp += 10; state.playerHp += 14; }
  state.playerHp = Math.min(state.playerMaxHp, state.playerHp + 6); // breather between rivals
  state.rivalIndex++;
  sfx.playBoonSound();
  startMatch();
}

function playerDefeated() {
  state.phase = 'defeat';
  sfx.playLoseSound();
  render();
}

function retryRival() {
  state.playerHp = state.playerMaxHp;
  startMatch();
}

/* ---------------- rendering ---------------- */
function render() {
  const rival = RIVALS[state.rivalIndex];
  const season = SEASONS[state.seasonIdx];
  $('match-label').textContent = `Rival ${state.rivalIndex + 1}/5 · ${rival.name} · Round ${state.round} · ${season.name}`;
  $('wheel').innerHTML = counterWheelHtml(state.intent?.suit, state.intent ? COUNTERED_BY[state.intent.suit] : null);
  $('season').innerHTML = `<span class="season-icon" style="color:${SUITS[season.suit].color}">${season.icon}</span>
    <span><span class="season-name">${season.name}</span><br><span class="season-note">${season.note}</span></span>`;
  $('combo-chart').innerHTML = COMBO_CHART.map(([n, v]) => `<div><span>${n}</span><b>${v}</b></div>`).join('');
  $('campaign-track').innerHTML = RIVALS.map((r, i) =>
    `<div class="${i < state.rivalIndex ? 'done' : i === state.rivalIndex ? 'now' : ''}">${i + 1}. ${r.glyph} ${r.name}</div>`).join('');

  $('rival-identity').innerHTML = `<div class="rival-glyph" style="color:${rival.hue}">${rival.glyph}</div>
    <div class="rival-name">${rival.name}</div><div class="rival-title">${rival.title}</div>`;
  const rivalBackCount = state.phase === 'clash' ? state.rivalHand.length - state.intent.cards.length : state.rivalHand.length;
  $('rival-hand').innerHTML = Array.from({ length: Math.max(0, rivalBackCount) }, (_, i) =>
    cardBackHtml(`transform:rotate(${(i - 3) * 3}deg) translateY(${Math.abs(i - 3) * 3}px)`)).join('');
  $('rival-life').innerHTML = lifeBarHtml('RIVAL LIFE', state.rivalHp, state.rivalMaxHp, state.intent?.ward || 0, 'rival');
  $('player-life').innerHTML = lifeBarHtml('YOUR LIFE', state.playerHp, state.playerMaxHp, state.playerWard, 'player');
  $('energy-box').innerHTML = `FOLD POINTS ${energyPipsHtml(state.energy, selectedCost())} ${state.energy - selectedCost()}/${state.energy}`;
  $('score-box').innerHTML = `SCORE <b>${state.score}</b> · CLASHES WON <b>${state.clashesWon}</b>`;

  // Intent banner: exact target power, combo type and threat suit.
  if (state.intent) {
    const threat = SUITS[state.intent.suit];
    const counter = SUITS[COUNTERED_BY[state.intent.suit]];
    $('intent').innerHTML = `<div class="intent-main"><div class="intent-power">${state.intent.power}</div>
      <div class="intent-detail">${state.intent.type}<br>
      <span style="color:${threat.soft}">${threat.shape} ${threat.name}</span> threat · ${state.intent.cards.length} cards
      ${state.intent.ward ? `<br>■ ward ${state.intent.ward}` : ''}</div></div>
      <div class="intent-counter">Counter it: ${counter.shape} ${counter.name} cards +${4 + (state.boons.counter ? 2 : 0)} each</div>`;
  }

  // Combo preview with a full power breakdown and verdict vs the intent.
  const preview = previewCombo();
  if (preview) {
    const diff = preview.power - state.intent.power;
    const dealt = Math.max(0, diff - state.intent.ward);
    const taken = Math.max(0, -diff - preview.ward - state.playerWard);
    const verdict = diff > 0 ? `<span class="verdict-win">▲ WINNING — deal ~${dealt} damage</span>`
      : diff < 0 ? `<span class="verdict-lose">▼ LOSING — take ~${taken} damage</span>`
      : '<span class="verdict-tie">◆ EVEN — ward decides</span>';
    $('combo-preview').innerHTML = `<div class="preview-type">${preview.type}</div>
      <div class="preview-power">${preview.power}</div>
      <div class="preview-breakdown">cards ${preview.base} + combo ${preview.comboBonus}` +
      `${preview.counterBonus ? ` + counter <b>${preview.counterBonus}</b>` : ''}` +
      `${preview.seasonBonus ? ` + season ${preview.seasonBonus}` : ''}` +
      `${preview.ward ? ` · ward ${preview.ward}` : ''}${preview.heal ? ` · heal ${preview.heal}` : ''}` +
      ` · cost ${preview.cost}✦</div><div class="preview-verdict">${verdict}</div>`;
  } else {
    $('combo-preview').innerHTML = `<div class="preview-type">Pick 1–3 cards</div>
      <div class="preview-breakdown">Beat the intent power. Pairs, runs, flushes and counter-suit cards stack.
      Press <b>HINT</b> to search every combo.</div>`;
  }

  // Clash zone: rival commitment face-down until the clash reveals it.
  const revealed = state.phase === 'clash' && state.lastClash;
  $('rival-played').innerHTML = state.intent
    ? (revealed ? state.intent.cards.map((c) => cardHtml(c, { small: true, played: true, disabled: true })).join('')
      : state.intent.cards.map(() => cardBackHtml('', true)).join(''))
    : '<div class="slot-empty">rival commitment</div>';
  const mine = selectedCards();
  $('player-played').innerHTML = mine.length
    ? mine.map((c) => cardHtml(c, { small: true, played: state.phase === 'clash', disabled: true })).join('')
    : '<div class="slot-empty">your commitment<br>select cards below ↓</div>';
  $('power-rival').textContent = revealed ? state.lastClash.rival.power : (state.intent?.power ?? '?');
  $('power-player').textContent = revealed ? state.lastClash.player.power : (preview?.power ?? 0);

  // Player hand fan.
  const mid = (state.playerHand.length - 1) / 2;
  $('player-hand').innerHTML = state.playerHand.map((card, i) => {
    const isSel = state.selected.has(card.uid);
    const unaffordable = !isSel && (state.selected.size >= 3 || selectedCost() + card.cost > state.energy);
    return cardHtml(card, {
      selected: isSel, hinted: state.hinted.has(card.uid), dim: unaffordable && state.phase === 'select',
      key: i + 1, disabled: state.phase !== 'select',
      style: isSel ? `z-index:${10 + i}` : `transform:rotate(${(i - mid) * 4}deg) translateY(${Math.abs(i - mid) * 5}px);z-index:${i}`,
    });
  }).join('');
  document.querySelectorAll('#player-hand .card').forEach((el) =>
    el.addEventListener('click', () => toggleCard(Number(el.dataset.uid))));

  $('log').innerHTML = state.log.map((line) => `<div>${line}</div>`).join('');
  $('btn-clash').disabled = state.phase !== 'select' || mine.length === 0;
  $('btn-hint').disabled = state.phase !== 'select' || state.hintsLeft <= 0;
  $('btn-hint').textContent = `✦ HINT ×${state.hintsLeft}`;
  $('btn-undo').disabled = state.phase !== 'select' || mine.length === 0;
  $('btn-mute').textContent = sfx.isMuted() ? '✕ MUTED' : '♪ SOUND';
  renderOverlay();
}

function titleHtml() {
  const fan = [makeCard('crane', 13), makeCard('koi', 9), makeCard('maple', 12), makeCard('wave', 10), makeCard('crane', 7)];
  return `<div class="title-layout">
    <div>
      <div class="game-title">PAPERFOLD<br><span>DUEL</span></div>
      <div class="game-subtitle">An origami card duel on the indigo table. Read the rival's intent,
        counter its suit, and fold five paper masters in a row.</div>
      <div class="feature-chips"><span>▲◆■● 4-suit counter wheel</span><span>Pair · Run · Flush combos</span>
        <span>⚠ Readable rival intent</span><span>5-rival campaign</span><span>Boon draft</span><span>✦ Hint search</span></div>
      <div class="how-to"><b>How to play:</b> each round the rival commits first and telegraphs its
        <b>power + threat suit</b>. Commit <b>1–3 cards</b> within your fold points ✦ — combos and
        counter-suit cards (+4) stack power, the difference is damage, ward blocks it.
        Seasons boost one suit; draft a boon after every rival. Keys <kbd>1–7</kbd> pick,
        <kbd>Enter</kbd> clash, <kbd>H</kbd> hint, <kbd>U</kbd> undo, <kbd>M</kbd> mute.</div>
      <button class="big-btn" id="btn-start">▶ START CAMPAIGN</button>
      ${state.unlocked > 0 ? `<button class="big-btn secondary" id="btn-continue">CONTINUE: RIVAL ${state.unlocked + 1}</button>` : ''}
    </div>
    <div>
      <div class="ladder"><h3>🏆 THE FIVE FOLDERS</h3>
        ${RIVALS.map((r, i) => `<div class="ladder-row"><span class="ladder-glyph" style="color:${r.hue}">${r.glyph}</span>
          <span><span class="ladder-name">${i + 1}. ${r.name}</span><br><span class="ladder-title">${r.title}</span></span>
          <span class="ladder-hp">♥ ${r.hp}</span></div>`).join('')}
        <div class="title-fan">${fan.map((c, i) => cardHtml(c, { small: true, disabled: true, style: `transform:rotate(${(i - 2) * 9}deg) translateY(${Math.abs(i - 2) * 7}px)` })).join('')}</div>
      </div>
    </div>
  </div>`;
}

function renderOverlay() {
  const overlay = $('overlay');
  if (state.paused) {
    overlay.className = '';
    overlay.innerHTML = `<div class="help-card"><h2>⏸ Paused — how Paperfold Duel works</h2>
      <p>The rival commits first: its <b>intent banner</b> shows exact power, combo type and threat suit.
      Counter that suit on the wheel (<b>▲Crane › ◆Maple › ■Wave › ●Koi › ▲Crane</b>) for +4 per card.</p>
      <p>Combos: <b>Pair +6 · Run +10 · Flush +9 · Triple +14 · Straight Flush +22</b>. Season suit +2 per card.
      Power difference is damage; <b>■ Wave ward</b> blocks it, <b>● Koi</b> heals, <b>◆ Maple</b> refunds,
      <b>▲ Crane</b> counters harder. Fold points ✦ limit expensive royal cards.</p>
      <p><kbd>1–7</kbd> select · <kbd>Enter</kbd>/<kbd>Space</kbd> clash · <kbd>H</kbd> hint search ·
      <kbd>U</kbd> undo · <kbd>P</kbd> pause · <kbd>M</kbd> mute. Beat all five folders; draft a boon between rivals.</p>
      <button class="big-btn" id="btn-resume">▶ RESUME</button></div>`;
    $('btn-resume').addEventListener('click', () => { state.paused = false; render(); });
    return;
  }
  if (state.phase === 'title') {
    overlay.className = '';
    overlay.innerHTML = titleHtml();
    $('btn-start').addEventListener('click', () => { sfx.playDealSound(); startCampaign(0); });
    const cont = $('btn-continue');
    if (cont) cont.addEventListener('click', () => startCampaign(state.unlocked));
    return;
  }
  if (state.phase === 'boon') {
    const beaten = RIVALS[state.rivalIndex];
    overlay.className = '';
    overlay.innerHTML = `<div class="end-card"><div class="end-title">RIVAL FOLDED!</div>
      <div class="end-sub">${beaten.name} bows out. Draft <b>one boon</b> before ${RIVALS[state.rivalIndex + 1].name}.</div>
      <div class="boon-row">${state.boonChoices.map((b) =>
        `<button class="boon-card" data-boon="${b.id}"><div class="boon-icon">${b.icon}</div>
         <div class="boon-name">${b.name}</div><div class="boon-text">${b.text}</div></button>`).join('')}</div></div>`;
    overlay.querySelectorAll('[data-boon]').forEach((el) =>
      el.addEventListener('click', () => chooseBoon(el.dataset.boon)));
    return;
  }
  if (state.phase === 'victory' || state.phase === 'defeat') {
    const won = state.phase === 'victory';
    overlay.className = '';
    overlay.innerHTML = `<div class="end-card">
      <div class="end-title ${won ? '' : 'defeat'}">${won ? '🏆 PAPER SHOGUN FOLDED!' : '✂ YOUR PAPER IS TORN'}</div>
      <div class="end-sub">${won
        ? 'All five folders bow to you. The indigo table is yours, Grand Folder.'
        : `${RIVALS[state.rivalIndex].name} wins this duel — “${RIVALS[state.rivalIndex].taunt}” Read the intent, counter the suit, and fold again.`}</div>
      <div class="end-stats"><div>SCORE<b>${state.score}</b></div><div>CLASHES WON<b>${state.clashesWon}</b></div>
      <div>BEST COMBO<b style="font-size:26px;padding-top:8px">${state.bestCombo}</b></div>
      <div>RIVAL<b>${state.rivalIndex + 1}/5</b></div></div>
      ${won ? '<button class="big-btn" id="btn-again">↺ NEW CAMPAIGN</button>'
            : '<button class="big-btn" id="btn-retry">↺ RETRY RIVAL</button><button class="big-btn secondary" id="btn-again">NEW CAMPAIGN</button>'}
    </div>`;
    $('btn-again').addEventListener('click', () => startCampaign(0));
    const retry = $('btn-retry');
    if (retry) retry.addEventListener('click', retryRival);
    return;
  }
  overlay.className = 'hidden';
  overlay.innerHTML = '';
}

/* ---------------- deterministic screenshot setups (?shot=…&seed=N) ---------------- */
function setupShot(kind) {
  state.rng = makeRng(Number(params.get('seed')) || 7);
  if (kind === 'title') { state.phase = 'title'; render(); return; }
  if (kind === 'cover') {
    // Mid-clash round 4 vs Captain Umi: readable intent, counter combo selected.
    startCampaign(2);
    state.round = 4; state.seasonIdx = 0; // Spring: Maple +2
    state.playerHp = 31; state.rivalHp = 27; state.score = 184; state.clashesWon = 5;
    state.bestCombo = 'RUN OF THREE'; state.bestPower = 43; state.hintsLeft = 2;
    state.playerHand = [makeCard('maple', 6), makeCard('maple', 7), makeCard('crane', 8),
      makeCard('koi', 13), makeCard('wave', 5), makeCard('crane', 3), makeCard('maple', 10)];
    state.rivalHand = buildDeck(state.rng).slice(0, 7);
    const intentCards = [makeCard('wave', 10), makeCard('wave', 8), makeCard('wave', 6)];
    state.intent = evaluateCombo(intentCards, { seasonSuit: 'maple' });
    state.selected = new Set(state.playerHand.slice(0, 3).map((c) => c.uid));
    state.log = [
      'Round 4: intent <b>33</b> ■Wave — counter with <b>◆Maple</b>.',
      '<b>PAIR 29</b> vs <b>FLUSH 31</b> — <span class="bad">you -2 life</span>',
      '<b>RUN OF THREE 38</b> vs <b>PAIR 30</b> — <span class="good">rival -8 life</span>',
      '✦ Hint searched <b>63</b> combos: <b>RUN OF THREE</b> — deals 7, takes 0.',
      '<b>CAPTAIN UMI</b> — “The tide always collects its due.”',
    ];
    state.phase = 'select';
    render();
    return;
  }
  if (kind === 'win') {
    startCampaign(4);
    state.playerHp = 18; state.rivalHp = 0; state.score = 1240; state.clashesWon = 17;
    state.bestCombo = 'STRAIGHT FLUSH'; state.bestPower = 58; state.round = 6;
    state.phase = 'victory';
    render();
    return;
  }
  if (kind === 'loss') {
    startCampaign(3);
    state.playerHp = 0; state.rivalHp = 21; state.score = 460; state.clashesWon = 6;
    state.bestCombo = 'TRIPLE'; state.bestPower = 44; state.round = 7;
    state.phase = 'defeat';
    render();
  }
}

/* ---------------- input ---------------- */
document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key >= '1' && key <= '8') {
    const card = state.playerHand[Number(key) - 1];
    if (card) toggleCard(card.uid);
  } else if (key === 'enter' || key === ' ') {
    event.preventDefault();
    if (state.phase === 'title') startCampaign(0); else clash();
  } else if (key === 'h') useHint();
  else if (key === 'u' || key === 'backspace') undoSelection();
  else if (key === 'm') { sfx.setMuted(!sfx.isMuted()); saveProgress(); render(); }
  else if (key === 'p' || key === 'escape') { state.paused = !state.paused; render(); }
});
$('btn-clash').addEventListener('click', clash);
$('btn-hint').addEventListener('click', useHint);
$('btn-undo').addEventListener('click', undoSelection);
$('btn-help').addEventListener('click', () => { state.paused = true; render(); });
$('btn-mute').addEventListener('click', () => { sfx.setMuted(!sfx.isMuted()); saveProgress(); render(); });
$('btn-restart').addEventListener('click', () => startCampaign(0));

function fitStage() {
  const scale = Math.min(innerWidth / 1280, innerHeight / 720);
  $('stage').style.transform = `translate(-50%, -50%) scale(${scale})`;
}
addEventListener('resize', fitStage);

/* Debug/autopilot hook for headless QC: plays through the real rules only. */
window.__paperfold = {
  state: () => ({ phase: state.phase, round: state.round, rivalIndex: state.rivalIndex,
    playerHp: state.playerHp, rivalHp: state.rivalHp, score: state.score,
    hand: state.playerHand.length, intentPower: state.intent?.power }),
  start: (rival = 0) => startCampaign(rival),
  setFast: (value) => { fastMode = value; },
  actBest: () => { if (state.phase === 'select') { state.hintsLeft = Math.max(state.hintsLeft, 1); useHint(); clash(); } },
  actWeak: () => {
    if (state.phase !== 'select') return;
    const weakest = state.playerHand.slice().sort((a, b) => a.rank - b.rank)[0];
    state.selected = new Set([weakest.uid]); clash();
  },
  chooseFirstBoon: () => { if (state.phase === 'boon') chooseBoon(state.boonChoices[0].id); },
};

loadProgress();
fitStage();
const shot = params.get('shot');
if (shot) setupShot(shot);
else { state.phase = 'title'; startMatch(); state.phase = 'title'; render(); }
