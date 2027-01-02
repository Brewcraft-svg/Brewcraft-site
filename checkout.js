/* Brewcraft — checkout
   1,000 cups  -> details (+ logo for new designs) -> Stripe payment link
   3,000+      -> priced, sent to us as an order request (invoice follows)
   Designs made in the cup designer (?design=1) are picked up from this device and sent instead of a logo.
   Each order goes to a Google Apps Script, which emails us the details with the logo attached.
   It is tried three times. If all fail, the details go through Formspree and the customer is asked to email their logo. */
(function () {
  'use strict';
  var form = document.getElementById('orderForm');
  if (!form || !window.BC) { return; }

  var ORDER_URL = 'https://script.google.com/macros/s/AKfycbznMLddP-HtFJDxfafm8JEEs-nOOEAm0-qU6xMqknhs0cZuqHGdaHTCEC9ufQav9XMe5Q/exec';
  var FORMSPREE = 'https://formspree.io/f/xojynaoj';
  var MAX_BYTES = 8 * 1024 * 1024;
  var ALLOWED = ['png', 'jpg', 'jpeg', 'webp', 'svg', 'pdf', 'ai', 'eps'];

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
  var lidColour = q.get('lidcolour') === 'black' ? 'black' : 'white';
  var lidsQuery = lids ? '&lids=1&lidcolour=' + lidColour : '';
  if (['8oz', '12oz'].indexOf(size) === -1 || [1000, 3000, 5000, 10000].indexOf(qty) === -1 || ['first', 'repeat'].indexOf(type) === -1) {
    window.location.replace('shop.html');
    return;
  }
  var S = { size: size, qty: qty, type: type, lids: lids };
  var mode = BC.modeFor(qty);
  var first = type === 'first';
  var base = BC.priceFor(size, qty, type);
  var lidsCost = lids ? BC.LIDS_PER_1000[size] * (qty / 1000) : 0;
  var total = base + lidsCost;
  var pallet = qty >= 3000;
  var qtyText = qty.toLocaleString('en-GB');
  var productUrl = size + '-cups.html?qty=' + qty + '&type=' + type + lidsQuery;
  var newDesignUrl = 'checkout.html?size=' + size + '&qty=' + qty + '&type=first' + lidsQuery;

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
    field('size').value = size; field('qty').value = qty; field('type').value = type; field('lids').value = lids ? lidColour : 'no';

    if (!design) { $('#sumImg').src = 'images/cup-' + size + (lids ? '-lid' + (lidColour === 'black' ? '-black' : '') : '') + '.webp'; }
    setText('#sumItem', size + ' double-wall cups × ' + qtyText);
    setText('#sumType', first ? 'New design' : 'Reorder');
    $('#sumChange').href = design ? 'design.html' : productUrl;
    setText('#sumItemPrice', BC.money(base));
    $('#sumLidsRow').hidden = !lids;
    setText('#sumLids', (lidColour === 'black' ? 'Black' : 'White') + ' lids × ' + qtyText);
    setText('#sumLidsPrice', BC.money(lidsCost));
    setText('#sumTotalLabel', mode === 'pay' ? 'Total due today' : 'Order total');
    setText('#sumTotal', BC.money(total));
    setText('#mbTotal', BC.money(total));
    setText('#mbLabel', mode === 'pay' ? 'Total due today' : 'Order total');
    setText('#sumPer', BC.perCup(base, qty) + ' per cup' + (lids ? ', before lids' : ''));

    var notes = [pallet ? 'UK pallet delivery included' : 'UK delivery included', 'You approve a proof before we print'];
    notes.push(first ? 'Artwork and print setup included' : 'Printed from your existing artwork');
    if (first) { notes.push('This price is for a simple design. Detailed designs that cover the whole cup may cost more. We’ll confirm the price before we print, and you can cancel for a full refund if you’re not happy with it'); }
    $('#sumNotes').innerHTML = notes.map(function (n) { return '<li>' + n + '</li>'; }).join('');

    var label = mode === 'pay' ? 'Continue to payment' : 'Send order';
    submitBtn.textContent = label;
    if (mobileBtn) { mobileBtn.textContent = label; }
    setText('#sumHelp', mode === 'pay' ? 'You’ll pay securely with Stripe on the next step.'
      : 'No payment today. We’ll confirm your order and email an invoice within 24 hours.');

    logoPanel.hidden = !first;
    logoInput.disabled = !first || !!design;
    field('rights').disabled = !first;      // reorders reuse artwork that was confirmed the first time
    $('#lastPanel').hidden = first;
    if (!first) { $('#sameSize').innerHTML = 'The reorder price is for a design we’ve already printed for you on ' + size + ' cups. First time having it on this size? <a href="' + newDesignUrl + '">Order it as a new design</a>.'; }
    field('last_order').disabled = first;
    $('#palletField').hidden = !pallet;
    field('pallet_delivery').disabled = !pallet;
    setText('#notesHint', first ? 'QR code links, brand colours or anything else we should know.' : 'Anything we should change or know about this reorder.');
  }

  // ---------- A design made in the cup designer ----------
  var design = null, designUrl = null;
  function loadDesign() {
    if (!first || q.get('design') !== '1' || !window.BCStore) { return; }
    BCStore.get('order').then(function (d) {
      if (!d || !d.files || d.size !== size) { throw new Error('none'); }
      design = d;
      designUrl = URL.createObjectURL(d.files[0].blob);
      $('#designPic').src = designUrl;
      $('#sumImg').removeAttribute('src');
      $('#sumImg').src = designUrl;
      $('#sumImg').style.objectPosition = '3% 50%';
      $('#designCard').hidden = false;
      $('#logoField').hidden = true;
      logoInput.disabled = true;
      setText('#logoTitle', 'Your design');
      $('#sumChange').href = 'design.html?size=' + size + '&qty=' + qty + lidsQuery;
    }).catch(function () { $('#designLost').hidden = false; });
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
  // Tidies "bc abc234" or "abc234" to BC-ABC234. Returns '' when blank, null when it can't be an order number.
  function orderNumber(v) {
    v = v.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!v) { return ''; }
    if (v.length === 8 && v.slice(0, 2) === 'BC') { v = v.slice(2); }
    return v.length === 6 ? 'BC-' + v : null;
  }
  function validate() {
    var firstBad = null;
    var last = field('last_order');
    clearError(last);
    if (!first) {
      var tidy = orderNumber(last.value);
      if (tidy === null) { showError(last, 'Order numbers look like BC-ABC234. Check it, or leave this blank.'); firstBad = last; }
      else { last.value = tidy; }
    }
    form.querySelectorAll('input[required], select[required], textarea[required]').forEach(function (el) {
      if (el.disabled) { return; }
      clearError(el);
      var msg = '';
      if (el.type === 'file') { msg = fileProblem(el.files && el.files[0]); }
      else if (el.type === 'checkbox') { msg = el.checked ? '' : 'Please tick this box so we can print your artwork.'; }
      else if (!el.value.trim()) { msg = 'Please fill this in.'; }
      else if (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim())) { msg = 'Please enter a valid email address.'; }
      if (msg) { showError(el, msg); if (!firstBad || firstBad === last) { firstBad = el; } }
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
  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve({ name: file.name, type: file.type, data: String(fr.result).split(',')[1] || '' }); };
      fr.onerror = reject;
      fr.readAsDataURL(file.blob || file);
    });
  }
  // Resolves true only when the order email, with the logo, has actually been sent
  var TRIES = 3;
  function postOrder(data, file, attempt) {
    attempt = attempt || 1;
    return sendOnce(data, file).then(function (sent) {
      if (sent || attempt >= TRIES) { return sent; }
      return new Promise(function (resolve) { setTimeout(resolve, 1500 * attempt); }).then(function () {
        return postOrder(data, file, attempt + 1);   // same reference, so it is only emailed once
      });
    });
  }
  function sendOnce(data, file) {
    return withTimeout((design ? Promise.all(design.files.map(readFile)) : file ? readFile(file) : Promise.resolve(null)).then(function (f) {
      if (design) { data.files = f; } else { data.file = f; }
      return fetch(ORDER_URL, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // keeps it a simple cross-site request
        body: JSON.stringify(data)
      });
    }).then(function (res) { return res.json(); }).then(function (o) {
      return o.ok === true && (!design || o.repeat === true || o.files === design.files.length);
    }), design ? 90000 : 45000);
  }
  function stripeUrl(ref, email) {
    var link = BC.STRIPE[S.size + '-' + S.type + (S.lids ? '-lids' : '')];
    if (!link) { return null; }
    return link + '?client_reference_id=' + encodeURIComponent(ref) + '&prefilled_email=' + encodeURIComponent(email);
  }

  var orderRef = null;                       // kept for retries, so a resend can't create a second order
  var logoLate = false;                      // details arrived without the logo; customer has been told

  function goToPayment(ref, email) {
    var url = stripeUrl(ref, email);
    if (!url) {
      setBusy(false);
      showFormError('Sorry, we couldn’t open the payment page. Please email hello@brewcraft.uk and we’ll sort it out.');
      return;
    }
    submitBtn.textContent = 'Taking you to secure payment…';
    window.location.href = url;
  }

  function onSubmit() {
    formError.hidden = true;
    if (form.elements['_honey'].value) { return; }          // bot
    if (!validate()) { return; }

    var email = field('email').value.trim();
    if (logoLate) { goToPayment(orderRef, email); return; }
    var ref = orderRef = orderRef || makeRef();
    var file = first && !design ? logoInput.files[0] : null;
    var art = design ? 'design' : 'logo';
    var desc = size + ' × ' + qtyText + ' (' + (first ? 'new design' : 'reorder') + ')' + (lids ? ' + ' + lidColour + ' lids' : '');
    var totalText = BC.money(total) + (mode === 'pay' ? ' (sent to Stripe to pay — check payment arrived)' : ' (invoice to follow)');
    var confirmed = first ? 'Artwork rights: customer ticked the box to confirm permission and accept responsibility.' : '';
    var order = {
      ref: ref,
      order: desc,
      total: totalText,
      name: field('name').value.trim(),
      business: field('business').value.trim(),
      email: email,
      address: field('address').value.trim(),
      pallet: pallet ? field('pallet_delivery').value : 'Not needed',
      notes: field('notes').value.trim(),
      newDesign: first,
      design: (design ? design.text + '\n' : '') + confirmed,
      lastOrder: first ? '' : field('last_order').value.trim()
    };

    setBusy(true, design ? 'Sending your design…' : file ? 'Uploading your logo…' : 'Sending your order…');

    postOrder(order, file).then(function (sent) {
      if (sent) { finish(false); return null; }
      // Backup: send the details without the logo
      return postFormspree({
        _subject: 'Brewcraft order ' + ref + ' — ' + desc + (file || design ? ' — ' + art.toUpperCase() + ' MISSING' : ''),
        order_ref: ref,
        order: desc,
        total: totalText,
        name: order.name,
        business: order.business,
        email: email,
        delivery_address: order.address,
        pallet_delivery: order.pallet,
        notes: order.notes,
        last_order: first ? 'Not needed (new design)' : order.lastOrder || 'Not given. Check this one first.',
        design: order.design,
        logo_file: design ? 'DESIGN DID NOT UPLOAD. The customer has been asked to email a picture of it.' : file ? file.name + ' — DID NOT UPLOAD. The customer has been asked to email it.' : 'Not needed (reorder)'
      }).then(function (ok) {
        if (ok) { finish(!!file || !!design); return; }
        setBusy(false);
        showFormError('Sorry, we couldn’t send your order just now. Nothing has been charged. Please try again, or email hello@brewcraft.uk.');
      });
    });

    function finish(missingLogo) {
      if (mode !== 'pay') { orderRef = null; showDone(ref, missingLogo); return; }
      if (!missingLogo) { orderRef = null; goToPayment(ref, email); return; }
      setBusy(false);
      logoLate = true;
      showFormError('We’ve got your order, but your ' + art + ' didn’t upload. Please email it to hello@brewcraft.uk with the reference ' + ref + '. You can still pay now.');
    }
  }

  function showDone(ref, missingLogo) {
    document.getElementById('checkoutMain').hidden = true;
    if (mobileBar) { mobileBar.hidden = true; }
    setText('#doneRef', ref);
    setText('#doneTitle', 'Thanks, we’ve got your order');
    setText('#doneText', 'We’ll confirm the details and email you an invoice within 24 hours. Nothing has been charged.' +
      (missingLogo ? ' Your ' + (design ? 'design' : 'logo') + ' didn’t upload, so please email it to hello@brewcraft.uk with this reference.' : ''));
    done.hidden = false;
    done.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- Wire up ----------
  form.addEventListener('change', function (e) {
    if (e.target === logoInput) { onFileChange(); }
    if (e.target.type === 'checkbox' && e.target.checked) { clearError(e.target); }
  });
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

  // Reorder links we send to customers: checkout.html?size=8oz&qty=1000&type=repeat&last=BC-ABC234
  if (!first && q.get('last')) { field('last_order').value = orderNumber(q.get('last')) || ''; }
  setup();
  loadDesign();
})();
