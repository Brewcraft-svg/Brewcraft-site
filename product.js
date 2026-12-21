/* Brewcraft — product page: live prices. The form also works without JavaScript (plain GET to checkout.html). */
(function () {
  'use strict';
  var form = document.getElementById('buyForm');
  if (!form || !window.BC) { return; }
  var size = form.elements['size'].value;

  function $(id) { return document.getElementById(id); }
  function set(id, text) { var n = $(id); if (n) { n.textContent = text; } }
  function state() {
    return {
      qty: parseInt(form.elements['qty'].value, 10),
      type: form.elements['type'].checked ? 'repeat' : 'first',
      lids: form.elements['lids'].checked
    };
  }

  function render() {
    var s = state();
    var mode = BC.modeFor(s.qty);
    var base = BC.priceFor(size, s.qty, s.type);
    var lidsCost = s.lids && s.qty <= 3000 ? BC.LIDS_PER_1000[size] * (s.qty / 1000) : 0;

    [1000, 3000, 5000, 10000].forEach(function (q) {
      var p = BC.priceFor(size, q, s.type);
      set('q' + q, p === null ? 'Get a quote' : BC.money(p));
    });
    set('lidsPrice', '+ ' + BC.money(BC.LIDS_PER_1000[size] * (s.qty / 1000)));

    set('priceMain', base === null ? 'Quote' : BC.money(base));
    set('priceUnit', base === null ? 'priced individually' : 'for ' + s.qty.toLocaleString('en-GB') + ' cups');
    set('buyTotal', base === null ? 'Quote' : BC.money(base + lidsCost));
    set('buyLabel', mode === 'pay' ? 'Total' : (mode === 'request' ? 'Estimated total' : 'Your price'));
    set('buyBtn', mode === 'quote' ? 'Request a quote' : 'Order now');
    set('buyNote', s.type === 'first'
      ? 'UK delivery included. + £' + BC.SETUP_FEE + ' one-off artwork setup, invoiced separately.'
      : 'UK delivery included. No setup fee on reorders.');
  }

  form.addEventListener('change', render);

  // Pre-select from the link (?qty=3000&type=repeat&lids=1)
  var q = new URLSearchParams(window.location.search);
  [['qty', ['1000', '3000', '5000', '10000']], ['type', ['first', 'repeat']]].forEach(function (p) {
    var v = q.get(p[0]);
    if (v && p[1].indexOf(v) !== -1) {
      form.querySelectorAll('input[name="' + p[0] + '"]').forEach(function (r) { r.checked = (r.type === 'checkbox') ? true : (r.value === v); });
    }
  });
  if (q.get('lids') === '1') { form.elements['lids'].checked = true; }

  render();
})();
