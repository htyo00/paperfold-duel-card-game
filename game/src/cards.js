// cards.js — the four origami suits, the counter wheel, and deck building.
// Suits differ by colour AND shape so a card reads at thumbnail size.
export const SUITS = {
  crane: { id: 'crane', name: 'Crane', shape: '▲', color: '#e63b2e', soft: '#ffd9d2', gift: 'Counter edge +2' },
  koi:   { id: 'koi',   name: 'Koi',   shape: '●', color: '#0e7c86', soft: '#cdeef0', gift: 'Heals 1 per card' },
  maple: { id: 'maple', name: 'Maple', shape: '◆', color: '#d98a00', soft: '#ffe9bd', gift: 'Refunds 1 fold point' },
  wave:  { id: 'wave',  name: 'Wave',  shape: '■', color: '#6c3fd4', soft: '#e4dbff', gift: 'Grants ward' },
};
export const SUIT_ORDER = ['crane', 'maple', 'wave', 'koi'];
// Counter wheel: Crane > Maple > Wave > Koi > Crane.
export const COUNTERS = { crane: 'maple', maple: 'wave', wave: 'koi', koi: 'crane' };
export const COUNTERED_BY = { maple: 'crane', wave: 'maple', koi: 'wave', crane: 'koi' };

export const SEASONS = [
  { name: 'Spring', suit: 'maple', icon: '◆', note: 'Maple cards +2 power' },
  { name: 'Summer', suit: 'crane', icon: '▲', note: 'Crane cards +2 power' },
  { name: 'Monsoon', suit: 'wave', icon: '■', note: 'Wave cards +2 power' },
  { name: 'Winter', suit: 'koi', icon: '●', note: 'Koi cards +2 power' },
];

// Deterministic RNG (mulberry32) so ?seed= screenshots and tests reproduce.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function nextRandom() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rankLabel(rank) {
  return rank <= 10 ? String(rank) : { 11: 'J', 12: 'Q', 13: 'K' }[rank];
}
export function rankName(rank) {
  return rank <= 10 ? String(rank) : { 11: 'Jack', 12: 'Queen', 13: 'King' }[rank];
}
// Fold points: cheap paper is easy to fold, royal sheets cost more.
export function cardCost(card) {
  if (card.rank <= 5) return 1;
  if (card.rank <= 9) return 2;
  return 3;
}
let nextCardUid = 1;
export function makeCard(suit, rank) {
  const card = { uid: nextCardUid++, suit, rank, label: rankLabel(rank) };
  card.cost = cardCost(card);
  card.name = `${rankName(rank)} of ${SUITS[suit].name}`;
  return card;
}
// 52-card origami deck: four suits, ranks 1-10 plus Jack, Queen, King.
export function buildDeck(rng) {
  const deck = [];
  for (const suit of SUIT_ORDER) for (let rank = 1; rank <= 13; rank++) deck.push(makeCard(suit, rank));
  return shuffleDeck(deck, rng);
}
export function shuffleDeck(deck, rng) {
  const out = deck.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
export function majoritySuit(cards) {
  const counts = {};
  for (const c of cards) counts[c.suit] = (counts[c.suit] || 0) + 1;
  return SUIT_ORDER.slice().sort((a, b) => (counts[b] || 0) - (counts[a] || 0))[0];
}
