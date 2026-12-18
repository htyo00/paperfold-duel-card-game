// rivals.js — the five-rival campaign ladder and the boon draft pool.
export const RIVALS = [
  { name: 'PIPPA THE FOLDER', title: 'Apprentice of the Paper Garden', hp: 30, energy: 6, skill: 0.35, hue: '#0e7c86', glyph: '●', taunt: 'Every crease is a promise!' },
  { name: 'MASTER SORA', title: 'Crane-Keeper of the East Roof', hp: 36, energy: 7, skill: 0.55, hue: '#e63b2e', glyph: '▲', taunt: 'Watch the crane strike first.' },
  { name: 'CAPTAIN UMI', title: 'Wave-Rider of the Indigo Table', hp: 42, energy: 7, skill: 0.72, hue: '#6c3fd4', glyph: '■', taunt: 'The tide always collects its due.' },
  { name: 'BARONESS AKANE', title: 'Maple Court Duelist', hp: 48, energy: 8, skill: 0.86, hue: '#d98a00', glyph: '◆', taunt: 'Autumn falls on the unprepared.' },
  { name: 'THE PAPER SHOGUN', title: 'Grand Folder of the Indigo Table', hp: 56, energy: 8, skill: 1.0, hue: '#f2c14e', glyph: '✦', taunt: 'Fold, or be folded.' },
];

export const BOONS = [
  { id: 'vitality', icon: '♥', name: 'Thicker Paper', text: '+10 max life and heal 14 now.' },
  { id: 'energy', icon: '✦', name: 'Extra Fold', text: '+1 fold point every round.' },
  { id: 'counter', icon: '▲', name: 'Sharper Crease', text: 'Counter-suit bonus +2 per card.' },
  { id: 'ward', icon: '■', name: 'Ward Weave', text: 'Gain 3 ward at the start of every round.' },
  { id: 'flush', icon: '◆', name: 'One Dye Bath', text: 'Flush and straight-flush bonuses +5.' },
  { id: 'draw', icon: '●', name: 'Wide Sleeve', text: 'Draw up to 8 cards each round.' },
  { id: 'season', icon: '☀', name: 'Season Reader', text: 'Season-suit bonus +2 more per card.' },
  { id: 'heal', icon: '✿', name: 'Koi Blessing', text: 'Koi cards heal 2 instead of 1.' },
];

export function defaultBoons() {
  return { vitality: 0, energy: 0, counter: 0, ward: 0, flush: 0, draw: 0, season: 0, heal: 0 };
}
