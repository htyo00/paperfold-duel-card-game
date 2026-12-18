// ai.js — rival combo choice and the player's hint search.
// Both search every legal commitment; the rival's skill controls how much
// noise and foresight it applies, so later rivals genuinely play better.
import { allLegalCombos, resolveClash } from './engine.js';
import { COUNTERED_BY } from './cards.js';

/**
 * The rival commits first and telegraphs its intent (target power + threat
 * suit). Skilled rivals value ward/heal, conserve cheap paper, and avoid a
 * majority suit the player can easily counter from their visible hand size.
 */
export function chooseRivalCombo(hand, energy, context = {}, rng = Math.random) {
  const skill = context.skill ?? 0.6;
  const combos = allLegalCombos(hand, energy, { seasonSuit: context.seasonSuit });
  let best = null, bestScore = -Infinity;
  for (const combo of combos) {
    let score = combo.power + combo.ward * 0.9 + combo.heal * 0.8 - combo.cost * 0.55;
    // Foresight: a suit the player counters is risky when skill is high.
    if (context.playerHand) {
      const counterSuit = COUNTERED_BY[combo.suit];
      const counterThreat = context.playerHand.filter((c) => c.suit === counterSuit).length;
      score -= skill * counterThreat * 1.1;
    }
    // Weak rivals blunder: noise shrinks as skill rises.
    score += (rng() - 0.5) * 26 * (1 - skill);
    if (score > bestScore) { bestScore = score; best = combo; }
  }
  return best;
}

/**
 * Hint search: try every legal commitment against the telegraphed intent and
 * score the real clash outcome — damage dealt, damage taken, ward, healing,
 * and a small conservation term so it does not burn kings for nothing.
 */
export function findBestHint(hand, energy, intent, context = {}) {
  const combos = allLegalCombos(hand, energy, { seasonSuit: context.seasonSuit, boons: context.boons });
  let best = null, bestScore = -Infinity, bestReport = null;
  for (const combo of combos) {
    const report = resolveClash(combo.cards, intent.cards, context);
    const score = report.damageToRival * 2.2 - report.damageToPlayer * 2.6
      + report.player.ward * 0.7 + report.player.heal * 0.9
      + (report.diff > 0 ? 4 : report.diff === 0 ? 1 : 0)
      - combo.cost * 0.35 - combo.cards.reduce((s, c) => s + Math.max(0, c.rank - 9), 0) * 0.25;
    if (score > bestScore) { bestScore = score; best = combo; bestReport = report; }
  }
  return { combo: best, report: bestReport, searched: combos.length };
}

/** A uniformly random legal commitment — the baseline the AI must beat. */
export function chooseRandomCombo(hand, energy, context = {}, rng = Math.random) {
  const combos = allLegalCombos(hand, energy, { seasonSuit: context.seasonSuit });
  return combos[Math.floor(rng() * combos.length)];
}
