// engine.js — combo detection, power scoring, and clash resolution.
// Pure functions only: the browser game, the hint search, the rival AI and
// the Node balance simulation all share exactly these rules.
import { COUNTERS, majoritySuit } from './cards.js';

export const COMBO_CHART = [
  ['Straight Flush', '+22'], ['Triple', '+14'], ['Run of 3', '+10'],
  ['Flush', '+9'], ['Pair', '+6'], ['Linked / Flush-2', '+3/+4'],
];

function isRun(ranks) {
  const sorted = [...new Set(ranks)].sort((a, b) => a - b);
  if (sorted.length !== ranks.length) return false;
  return sorted[sorted.length - 1] - sorted[0] === ranks.length - 1;
}

/**
 * Evaluate 1-3 committed cards.
 * context: { seasonSuit, threatSuit, boons } — threatSuit is the opposing
 * combo's majority suit; cards whose suit counters it gain bonus power.
 */
export function evaluateCombo(cards, context = {}) {
  const boons = context.boons || {};
  const base = cards.reduce((sum, c) => sum + c.rank, 0);
  const cost = cards.reduce((sum, c) => sum + c.cost, 0);
  const ranks = cards.map((c) => c.rank);
  const sameSuit = cards.every((c) => c.suit === cards[0].suit);
  const sameRank = cards.length > 1 && cards.every((c) => c.rank === cards[0].rank);
  const run = cards.length > 1 && isRun(ranks);

  let type = 'Single Fold', comboBonus = 0;
  if (cards.length === 3 && run && sameSuit) { type = 'STRAIGHT FLUSH'; comboBonus = 22 + (boons.flush ? 5 : 0); }
  else if (cards.length === 3 && sameRank) { type = 'TRIPLE'; comboBonus = 14; }
  else if (cards.length === 3 && run) { type = 'RUN OF THREE'; comboBonus = 10; }
  else if (cards.length === 3 && sameSuit) { type = 'FLUSH'; comboBonus = 9 + (boons.flush ? 5 : 0); }
  else if (cards.length === 2 && sameRank) { type = 'PAIR'; comboBonus = 6; }
  else if (cards.length === 2 && sameSuit && run) { type = 'LINKED FLUSH'; comboBonus = 7; }
  else if (cards.length === 2 && sameSuit) { type = 'FLUSH PAIR'; comboBonus = 4 + (boons.flush ? 5 : 0); }
  else if (cards.length === 2 && run) { type = 'LINKED'; comboBonus = 3; }
  else if (cards.length === 3) { type = 'THREE FOLDS'; comboBonus = 2; }
  else if (cards.length === 2) { type = 'TWO FOLDS'; comboBonus = 1; }

  const seasonPerCard = 2 + (boons.season ? 2 : 0);
  const seasonBonus = context.seasonSuit
    ? cards.filter((c) => c.suit === context.seasonSuit).length * seasonPerCard : 0;

  let counterBonus = 0, counterCards = 0;
  if (context.threatSuit) {
    const counterPerCard = 4 + (boons.counter ? 2 : 0);
    for (const c of cards) {
      if (COUNTERS[c.suit] === context.threatSuit) { counterBonus += counterPerCard; counterCards++; }
      if (c.suit === 'crane' && COUNTERS[c.suit] === context.threatSuit) counterBonus += 2; // crane gift
    }
  }

  // Suit gifts: Wave grants ward, Koi heals, Maple refunds a fold point.
  const ward = cards.filter((c) => c.suit === 'wave')
    .reduce((sum, c) => sum + 1 + (c.rank >= 11 ? 1 : 0), 0);
  const heal = cards.filter((c) => c.suit === 'koi').length * (boons.heal ? 2 : 1);
  const refund = cards.some((c) => c.suit === 'maple') ? 1 : 0;

  return {
    cards, type, base, cost, comboBonus, seasonBonus, counterBonus, counterCards,
    ward, heal, refund, suit: majoritySuit(cards),
    power: base + comboBonus + seasonBonus + counterBonus,
  };
}

/** Every legal 1-3 card commitment from a hand within an energy budget. */
export function allLegalCombos(hand, energy, context = {}) {
  const combos = [];
  const n = hand.length;
  for (let i = 0; i < n; i++) {
    const one = [hand[i]];
    if (one[0].cost <= energy) combos.push(evaluateCombo(one, context));
    for (let j = i + 1; j < n; j++) {
      const two = [hand[i], hand[j]];
      if (two[0].cost + two[1].cost <= energy) combos.push(evaluateCombo(two, context));
      for (let k = j + 1; k < n; k++) {
        const three = [hand[i], hand[j], hand[k]];
        if (three.reduce((s, c) => s + c.cost, 0) <= energy) combos.push(evaluateCombo(three, context));
      }
    }
  }
  return combos;
}

/**
 * Resolve a clash. Both sides are re-evaluated against each other's majority
 * suit so the counter wheel cuts both ways. The power difference is damage;
 * ward absorbs it. Returns a full report for the log and floating numbers.
 */
export function resolveClash(playerCards, rivalCards, context = {}) {
  const player = evaluateCombo(playerCards, { ...context, threatSuit: majoritySuit(rivalCards), boons: context.playerBoons });
  const rival = evaluateCombo(rivalCards, { ...context, threatSuit: majoritySuit(playerCards), boons: context.rivalBoons });
  const diff = player.power - rival.power;
  let damageToRival = 0, damageToPlayer = 0;
  if (diff > 0) damageToRival = Math.max(0, diff - rival.ward - (context.rivalWard || 0));
  if (diff < 0) damageToPlayer = Math.max(0, -diff - player.ward - (context.playerWard || 0));
  return { player, rival, diff, damageToRival, damageToPlayer };
}
