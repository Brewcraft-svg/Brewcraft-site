/* Brewcraft — checkout
   1,000 cups  -> details (+ logo for new designs) -> Stripe payment link
   3,000 cups  -> priced, sent to us as an order request (invoice follows)
   5,000+      -> sent to us as a quote request
   Notifications: text via Formspree; logo file via FormSubmit (multipart POST in a hidden iframe). */
(function () {
  'use strict';
  var form = document.getElementById('orderForm');
  if (!form || !window.BC) { return; }

  var FORMSPREE = 'https://formspree.io/f/xojynaoj';
  var MAX_BYTES = 8 * 1024 * 1024;          // FormSubmit allows 10 MB per submission
  var ALLOWED = ['png', 'jpg', 'jpeg', 'webp', 'svg', 'pdf', 'ai', 'eps'];

  var frame = document.getElementById('submitFrame');
  var summary = document.getElementById('summary');
  var submitBtn = document.getElementById('submitBtn');
  var formError = document.getElementById('formError');
  var logoPanel = document.getElementById('logoPanel');
  var mobileBar = document.getElementById('mobileBar');
  var mobileBtn = document.getElementById('mobileBtn');
  var done = document.getElementById('orderDone');
  var upload = document.getElementById('upload');
  var logoInput = document.getElementById('logo');

  function $(sel) { return document.querySelector(sel); }
  function setText(sel, text) { var n = $(sel); if (n) { n.textContent = text; } }
  function field(name) { return form.elements[name]; }

  // ---------- What's being ordered (from the product page) ----------
  var q = new URLSearchParams(window.location.search);
  var size = q.get('size');
  var qty = parseInt(q.get('qty'), 10);
  var type = q.get('type') || 'first';
  var lids = q.get('lids') === '1';
  if (['8oz', '12oz'].indexOf(size) === -1 || [1000, 3000, 5000, 10000].indexOf(qty) === -1 || ['first', 'repeat'].indexOf(type) === -1) {
    window.location.replace('index.html#shop');
    return;
  }
  var S = { size: size, qty: qty, type: type, lids: lids };
  var mode = BC.modeFor(qty);
  var first = type === 'first';
  var base = BC.priceFor(size, qty, type);
  var lidsKnown = qty <= 3000;
  var lidsCost = lids && lidsKnown ? BC.LIDS_PER_1000[size] * (qty / 1000) : 0;
  var total = base === null ? null : base + lidsCost;
  var qtyText = qty.toLocaleString('en-GB');
  var productUrl = size + '-cups.html?qty=' + qty + '&type=' + type + (lids ? '&lids=1' : '');

  function makeRef() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = 'BC-', i;
    var buf = new Uint32Array(6);
    if (window.crypto && window.crypto.getRandomValues) { window.crypto.getRandomValues(buf); }
    else { for (i = 0; i < 6; i++) { buf[i] = Math.floor(Math.random() * 4294967295); } }
    for (i = 0; i < 6; i++) { out += chars[buf[i] % chars.length]; }
    return out;
  }

  // ---------- Page content ----------
  function setup() {
    field('size').value = size; field('qty').value = qty; field('type').value = type; field('lids').value = lids ? 'yes' : 'no';

    $('#sumImg').src = 'product-' + size + '.jpg';
    setText('#sumItem', size + ' double-wall cups × ' + qtyText);
    setText('#sumType', first ? 'New design' : 'Reorder');
    $('#sumChange').href = productUrl;
    setText('#sumItemPrice', base === null ? 'Quote' : BC.money(base));
    $('#sumLidsRow').hidden = !lids;
    setText('#sumLids', 'Matching lids × ' + qtyText);
    setText('#sumLidsPrice', lidsKnown ? BC.money(lidsCost) : 'In quote');
    setText('#sumTotalLabel', mode === 'pay' ? 'Total due today' : (mode === 'request' ? 'Estimated total' : 'Your price'));
    setText('#sumTotal', total === null ? 'Quote' : BC.money(total));
    setText('#mbTotal', total === null ? 'Quote' : BC.money(total));
    setText('#mbLabel', mode === 'pay' ? 'Total due today' : (mode === 'request' ? 'Estimated total' : 'Your price'));
    setText('#sumPer', base === null ? 'Priced individually for your order' : '≈ ' + (Math.round(base / qty * 1000) / 10) + 'p per cup (cups only)');

    var notes = [qty >= 3000 ? 'UK pallet delivery included' : 'UK delivery included', 'We email a proof for approval before printing'];
    notes.push(first ? '£' + BC.SETUP_FEE + ' one-off artwork setup, invoiced separately' : 'No setup fee on reorders');
    $('#sumNotes').innerHTML = notes.map(function (n) { return '<li>' + n + '</li>'; }).join('');

    var label = mode === 'pay' ? 'Continue to payment' : (mode === 'request' ? 'Request this order' : 'Request a quote');
    submitBtn.textContent = label;
    if (mobileBtn) { mobileBtn.textContent = label; }
    setText('#sumHelp', mode === 'pay' ? 'You’ll pay securely with Stripe on the next step.'
      : (mode === 'request' ? 'No payment today. We’ll confirm your order and email an invoice within 24 hours.'
        : 'No payment today. We’ll email your quote within 24 hours.'));

    logoPanel.hidden = !first;
    logoInput.disabled = !first;
  }

  // ---------- Logo upload UI ----------
  var thumbUrl = null;
  var uploadIcon = $('#uploadThumb').innerHTML;
  function fileProblem(file) {
    if (!file) { return 'Please add your logo so we can prepare your artwork.'; }
    var ext = (file.name.split('.').pop() || '').toLowerCase();
    if (ALLOWED.indexOf(ext) === -1) { return 'That file type isn’t supported. Please use PNG, JPG, SVG, PDF, AI or EPS.'; }
    if (file.size > MAX_BYTES) { return 'That file is over 8 MB. Please upload a smaller version.'; }
    return '';
  }
  function onFileChange() {
    var f = logoInput.files && logoInput.files[0];
    var thumb = $('#uploadThumb');
    if (thumbUrl) { URL.revokeObjectURL(thumbUrl); thumbUrl = null; }
    clearError(logoInput);
    if (!f) {
      upload.classList.remove('has-file');
      thumb.style.backgroundImage = ''; thumb.innerHTML = uploadIcon;
      setText('#uploadName', 'Choose a file');
      return;
    }
    var problem = fileProblem(f);
    if (problem) { showError(logoInput, problem); }
    upload.classList.add('has-file');
    setText('#uploadName', f.name);
    var ext = (f.name.split('.').pop() || '').toLowerCase();
    if (['png', 'jpg', 'jpeg', 'webp', 'svg'].indexOf(ext) !== -1) {
      thumbUrl = URL.createObjectURL(f);
      thumb.innerHTML = '';
      thumb.style.backgroundImage = 'url("' + thumbUrl + '")';
    } else {
      thumb.style.backgroundImage = ''; thumb.innerHTML = uploadIcon;
    }
  }

  // ---------- Validation ----------
  function errorNode(el) { return el.closest('.field').querySelector('.field-error[data-for="' + el.id + '"]'); }
  function showError(el, msg) {
    var node = errorNode(el);
    if (!node) {
      node = document.createElement('p');
      node.className = 'field-error';
      node.id = el.id + '-error';
      node.setAttribute('data-for', el.id);
      el.closest('.field').appendChild(node);
    }
    node.textContent = msg;
    el.setAttribute('aria-invalid', 'true');
    el.setAttribute('aria-describedby', ((el.getAttribute('data-desc') || '') + ' ' + node.id).trim());
  }
  function clearError(el) {
    var node = errorNode(el);
    if (node) { node.remove(); }
    el.removeAttribute('aria-invalid');
    var d = el.getAttribute('data-desc');
    if (d) { el.setAttribute('aria-describedby', d); } else { el.removeAttribute('aria-describedby'); }
  }
  function validate() {
    var firstBad = null;
    form.querySelectorAll('input[required], textarea[required]').forEach(function (el) {
      if (el.disabled) { return; }
      clearError(el);
      var msg = '';
      if (el.type === 'file') { msg = fileProblem(el.files && el.files[0]); }
      else if (!el.value.trim()) { msg = 'Please fill this in.'; }
      else if (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim())) { msg = 'Please enter a valid email address.'; }
      if (msg) { showError(el, msg); if (!firstBad) { firstBad = el; } }
    });
    if (firstBad) {
      firstBad.focus({ preventScroll: true });
      firstBad.closest('.panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    return !firstBad;
  }

  // ---------- Submitting ----------
  function setBusy(busy, label) {
    submitBtn.disabled = busy;
    if (mobileBtn) { mobileBtn.disabled = busy; }
    submitBtn.setAttribute('aria-busy', busy ? 'true' : 'false');
    if (busy && label) { submitBtn.textContent = label; if (mobileBtn) { mobileBtn.textContent = label; } }
    if (!busy) { setup(); }
  }
  function showFormError(msg) { formError.textContent = msg; formError.hidden = false; }
  function withTimeout(promise, ms) {
    return new Promise(function (resolve) {
      var t = setTimeout(function () { resolve(false); }, ms);
      promise.then(function (v) { clearTimeout(t); resolve(v); }, function () { clearTimeout(t); resolve(false); });
    });
  }
  function postFormspree(data) {
    return withTimeout(fetch(FORMSPREE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(data),
      keepalive: true
    }).then(function (r) { return r.ok; }), 8000);
  }
  function postFormSubmit() {
    return new Promise(function (resolve) {
      var finished = false;
      function end() { if (finished) { return; } finished = true; frame.removeEventListener('load', end); resolve(true); }
      frame.addEventListener('load', end);
      setTimeout(end, 10000);
      form.submit();
    });
  }
  function stripeUrl(ref, email) {
    var link = BC.STRIPE[S.size + '-' + S.type + (S.lids ? '-lids' : '')];
    if (!link) { return null; }
    return link + '?client_reference_id=' + encodeURIComponent(ref) + '&prefilled_email=' + encodeURIComponent(email);
  }

  function onSubmit() {
    formError.hidden = true;
    if (form.elements['_honey'].value) { return; }          // bot
    if (!validate()) { return; }

    var ref = makeRef();
    var email = field('email').value.trim();
    var desc = size + ' × ' + qtyText + ' (' + (first ? 'new design' : 'reorder') + ')' + (lids ? ' + matching lids' : '');
    var totalText = total === null ? 'Quote requested' : BC.money(total) + (mode === 'pay' ? ' (paid via Stripe)' : ' (estimate — invoice to follow)');
    var kind = mode === 'pay' ? 'Order' : (mode === 'request' ? 'Order request' : 'Quote request');

    var payload = {
      _subject: 'Brewcraft ' + kind + ' ' + ref + ' — ' + desc,
      order_ref: ref,
      type_of_request: kind,
      order: desc,
      total: totalText,
      setup_fee: first ? '£' + BC.SETUP_FEE + ' (invoice separately)' : 'none',
      name: field('name').value.trim(),
      business: field('business').value.trim(),
      email: email,
      delivery_address: field('address').value.trim(),
      logo_file: first && logoInput.files[0] ? logoInput.files[0].name + ' (sent by email separately, same reference)' : ''
    };

    field('_subject').value = payload._subject;
    field('order_ref').value = ref;
    field('order_summary').value = desc + ' — ' + totalText;

    setBusy(true, 'Sending your order…');

    postFormspree(payload).then(function (ok) {
      if (!ok && mode !== 'pay') {
        setBusy(false);
        showFormError('Sorry — we couldn’t send your request just now. Please try again, or email hello@brewcraft.uk and quote your details.');
        return null;
      }
      return first ? postFormSubmit() : true;
    }).then(function (proceed) {
      if (proceed === null) { return; }
      if (mode === 'pay') {
        var url = stripeUrl(ref, email);
        if (!url) {
          setBusy(false);
          showFormError('Sorry — we couldn’t open the payment page. Please email hello@brewcraft.uk and we’ll sort it out.');
          return;
        }
        submitBtn.textContent = 'Taking you to secure payment…';
        window.location.href = url;
      } else {
        showDone(ref);
      }
    });
  }

  function showDone(ref) {
    document.getElementById('checkoutMain').hidden = true;
    if (mobileBar) { mobileBar.hidden = true; }
    setText('#doneRef', ref);
    setText('#doneTitle', mode === 'request' ? 'Thanks — your order request is in' : 'Thanks — your quote request is in');
    setText('#doneText', mode === 'request'
      ? 'We’ll confirm the details and email you an invoice within 24 hours. Nothing has been charged.'
      : 'We’ll email your quote within 24 hours. Nothing has been charged.');
    done.hidden = false;
    done.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- Wire up ----------
  form.addEventListener('change', function (e) { if (e.target === logoInput) { onFileChange(); } });
  form.addEventListener('input', function (e) {
    if (e.target.getAttribute('aria-invalid') === 'true' && e.target.type !== 'file') { clearError(e.target); }
  });
  form.addEventListener('submit', function (e) { e.preventDefault(); onSubmit(); });
  submitBtn.addEventListener('click', onSubmit);
  if (mobileBtn) { mobileBtn.addEventListener('click', onSubmit); }
  window.addEventListener('pageshow', function (e) { if (e.persisted) { setBusy(false); } });

  if (mobileBar && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) { mobileBar.hidden = entries[0].isIntersecting; }, { threshold: 0.15 }).observe(summary);
  }

  setup();
})();
