/* Brewcraft — product page: live prices and photos. The form also works without JavaScript (plain GET to checkout.html). */
(function () {
  'use strict';
  if (!window.BC) { return; }

  // ---------- Price tables (cup pages and guides), always taken from prices.js
  document.querySelectorAll('[data-price], [data-each]').forEach(function (n) {
    var k = (n.getAttribute('data-price') || n.getAttribute('data-each')).split('-');
    var p = BC.priceFor(k[0], +k[1], k[2]);
    if (p !== null) { n.textContent = n.hasAttribute('data-price') ? BC.money(p) : BC.perCup(p, +k[1]) + ' each'; }
  });

  var form = document.getElementById('buyForm');
  if (!form) { return; }
  var size = form.elements['size'].value;
  var QTYS = [1000, 3000, 5000, 10000];
  var main = document.getElementById('mainPhoto');
  var thumbs = document.querySelectorAll('.thumbs button');

  function set(id, text) { var n = document.getElementById(id); if (n) { n.textContent = text; } }

  function render() {
    var qty = parseInt(form.elements['qty'].value, 10);
    var type = form.elements['type'].value;
    var lids = form.elements['lids'].checked, colour = form.elements['lidcolour'].value;
    document.getElementById('lidPick').hidden = !lids;
    [].forEach.call(form.elements['lidcolour'], function (r) { r.disabled = !lids; });
    var pay = BC.modeFor(qty) === 'pay';
    var base = BC.priceFor(size, qty, type);
    var lidsCost = BC.LIDS_PER_1000[size] * (qty / 1000);

    QTYS.forEach(function (q) {
      var p = BC.priceFor(size, q, type);
      set('q' + q, BC.money(p));
      set('u' + q, BC.perCup(p, q) + ' a cup');
    });
    set('lidsPrice', '+ ' + BC.money(lidsCost));
    set('buyTotal', BC.money(base + (lids ? lidsCost : 0)));
    set('buyFor', qty.toLocaleString('en-GB') + ' cups' + (lids ? ' with ' + colour + ' lids' : ''));
    set('buyNote', (type === 'first' ? 'Includes artwork, a proof to approve and UK delivery.' : 'Same size and design as last time. UK delivery included.') +
      (pay ? '' : ' Nothing to pay now, we’ll email an invoice.'));
  }

  // ---------- Photos: thumbnails, and the cup gains a lid when lids are added
  function show(btn) {
    main.src = btn.getAttribute('data-src');
    main.alt = btn.getAttribute('data-alt');
    thumbs.forEach(function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
  }
  thumbs.forEach(function (b) { b.addEventListener('click', function () { show(b); }); });
  function lidPhoto() { show(document.querySelector('.thumbs [data-lid="' + (form.elements['lids'].checked ? form.elements['lidcolour'].value : '0') + '"]')); }

  form.addEventListener('change', function (e) {
    render();
    if (e.target.name === 'lids' || e.target.name === 'lidcolour') { lidPhoto(); }
  });

  // ---------- Pre-select from the link (?qty=3000&type=repeat&lids=1&lidcolour=black)
  var q = new URLSearchParams(window.location.search);
  [['qty', QTYS.map(String)], ['type', ['first', 'repeat']]].forEach(function (p) {
    var v = q.get(p[0]);
    if (v && p[1].indexOf(v) !== -1) { form.elements[p[0]].value = v; }
  });
  if (q.get('lids') === '1') {
    form.elements['lids'].checked = true;
    if (q.get('lidcolour') === 'black') { form.elements['lidcolour'].value = 'black'; }
    lidPhoto();
  }

  render();
})();
