// render.js — HTML builders for cards, the counter wheel and panels.
// Origami look: cream paper, a diagonal fold crease, a coloured corner fold,
// giant numerals, and a suit shape drawn large in the middle of the card.
import { SUITS, SUIT_ORDER, COUNTERS } from './cards.js';

export function cardHtml(card, options = {}) {
  const suit = SUITS[card.suit];
  const classes = ['card', options.selected ? 'selected' : '', options.hinted ? 'hinted' : '',
    options.small ? 'small' : '', options.played ? 'played' : '', options.dim ? 'dim' : ''].join(' ');
  const style = `--suit:${suit.color};--soft:${suit.soft};${options.style || ''}`;
  const gift = card.suit === 'wave' ? `WARD ${1 + (card.rank >= 11 ? 1 : 0)}`
    : card.suit === 'koi' ? 'HEAL 1' : card.suit === 'maple' ? 'REFUND 1' : 'COUNTER+2';
  return `<button type="button" class="${classes}" style="${style}" data-uid="${card.uid}"
      aria-label="${card.name}, cost ${card.cost}" ${options.disabled ? 'disabled' : ''}>
    <span class="fold-corner"></span>
    <span class="card-rank">${card.label}</span>
    <span class="card-shape">${suit.shape}</span>
    <span class="card-suit-name">${suit.name.toUpperCase()}</span>
    <span class="card-gift">${gift}</span>
    <span class="card-cost" title="Fold points">${'✦'.repeat(card.cost)}</span>
    ${options.key ? `<span class="card-key">${options.key}</span>` : ''}
  </button>`;
}

export function cardBackHtml(style = '', small = false) {
  return `<div class="card back ${small ? 'small' : ''}" style="${style}">
    <span class="back-crane">▲</span><span class="back-pattern">◆ ● ■</span></div>`;
}

/** The counter wheel: four suit shapes in a cycle with arrows between them. */
export function counterWheelHtml(threatSuit = null, counterSuit = null) {
  const cells = SUIT_ORDER.map((id) => {
    const s = SUITS[id];
    const cls = id === threatSuit ? 'wheel-threat' : id === counterSuit ? 'wheel-counter' : '';
    return `<span class="wheel-cell ${cls}" style="--suit:${s.color}" title="${s.name} counters ${SUITS[COUNTERS[id]].name}">${s.shape}<small>${s.name}</small></span>`;
  });
  return `<div class="wheel">${cells.join('<span class="wheel-arrow">›</span>')}<span class="wheel-arrow">›</span></div>
    <div class="wheel-note">▲Crane › ◆Maple › ■Wave › ●Koi › ▲Crane</div>`;
}

export function lifeBarHtml(label, hp, maxHp, ward, cls) {
  const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  return `<div class="life ${cls}">
    <div class="life-top"><span class="life-label">${label}</span>
    <span class="life-num">${Math.max(0, hp)}</span><span class="life-max">/ ${maxHp}</span>
    ${ward > 0 ? `<span class="ward-badge">■ WARD ${ward}</span>` : ''}</div>
    <div class="life-bar"><div class="life-fill" style="width:${pct}%"></div></div></div>`;
}

export function energyPipsHtml(energy, spent) {
  let pips = '';
  for (let i = 0; i < energy; i++) pips += `<span class="pip ${i < spent ? 'spent' : ''}">✦</span>`;
  return `<span class="pips">${pips}</span>`;
}
