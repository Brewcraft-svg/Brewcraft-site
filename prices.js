/* Brewcraft — price list (edit prices here only; used by the product pages and checkout) */
window.BC = {
  PRICES: {
    '8oz':  { 1000: { first: 210, repeat: 175 }, 3000: { first: 540, repeat: 505 }, 5000: { first: 845, repeat: 810 }, 10000: { first: 1535, repeat: 1500 } },
    '12oz': { 1000: { first: 230, repeat: 195 }, 3000: { first: 600, repeat: 565 }, 5000: { first: 910, repeat: 875 }, 10000: { first: 1685, repeat: 1650 } }
  },
  // New designs are £35 more than reorders at every size
  LIDS_PER_1000: { '8oz': 35, '12oz': 38 },
  STRIPE: {
    '8oz-first':        'https://buy.stripe.com/9B6cN49jBgox7rieD12B200',
    '8oz-first-lids':   'https://buy.stripe.com/9B67sKcvNb4dh1ScuT2B201',
    '8oz-repeat':       'https://buy.stripe.com/4gM14m2Vd4FPcLCamL2B202',
    '8oz-repeat-lids':  'https://buy.stripe.com/9B63cudzRfkt4f62Uj2B203',
    '12oz-first':       'https://buy.stripe.com/14AfZganFa09fXO1Qf2B204',
    '12oz-first-lids':  'https://buy.stripe.com/14AcN4brJb4dh1SgL92B205',
    '12oz-repeat':      'https://buy.stripe.com/cNi3cu1R97S13b2amL2B206',
    '12oz-repeat-lids': 'https://buy.stripe.com/5kQeVcanF5JTeTKbqP2B207'
  },
  money: function (n) {
    var whole = Math.round(n * 100) % 100 === 0;
    return '£' + n.toLocaleString('en-GB', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  },
  priceFor: function (size, qty, type) {
    var p = BC.PRICES[size];
    return p && p[qty] ? p[qty][type] : null;
  },
  perCup: function (total, qty) { return Math.round(total * 1000 / qty) / 10 + 'p'; },
  // 1,000 cups are paid by card. Larger orders are sent to us and invoiced.
  modeFor: function (qty) { return qty === 1000 ? 'pay' : 'request'; }
};
