/* Brewcraft — shared behaviour: mobile nav, cookie notice, contact form */
(function () {
  'use strict';

  // ---- Mobile navigation
  var header = document.querySelector('.site-header');
  var toggle = document.querySelector('.nav-toggle');
  if (header && toggle) {
    toggle.addEventListener('click', function () {
      var open = header.classList.toggle('nav-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    header.querySelectorAll('.site-nav a').forEach(function (a) {
      a.addEventListener('click', function () {
        header.classList.remove('nav-open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // ---- Cookie notice (essential cookies only; remembered in localStorage)
  var KEY = 'bc_cookie_ok';
  var bar = document.getElementById('cookie');
  if (bar) {
    var dismissed = false;
    try { dismissed = !!localStorage.getItem(KEY); } catch (e) { /* storage blocked: show the notice */ }
    if (!dismissed) { bar.hidden = false; }
    var ok = document.getElementById('cookieOk');
    if (ok) {
      ok.addEventListener('click', function () {
        try { localStorage.setItem(KEY, '1'); } catch (e) { /* ignore */ }
        bar.hidden = true;
      });
    }
  }

  // ---- Contact form (posts to Formspree, shows the result in place)
  var cf = document.getElementById('contactForm');
  if (cf) {
    var status = document.getElementById('contactStatus');
    var send = document.getElementById('contactSend');
    cf.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!cf.checkValidity()) { cf.reportValidity(); return; }
      var data = {};
      new FormData(cf).forEach(function (v, k) { data[k] = v; });
      send.disabled = true;
      var label = send.textContent;
      send.textContent = 'Sending…';
      status.hidden = true;
      fetch(cf.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(data)
      }).then(function (r) {
        if (!r.ok) { throw new Error('bad status'); }
        cf.reset();
        status.className = 'notice notice-ok';
        status.textContent = 'Thanks — your message is on its way. We reply within 24 hours.';
      }).catch(function () {
        status.className = 'notice notice-error';
        status.textContent = 'Sorry, that didn’t send. Please try again, or email hello@brewcraft.uk.';
      }).then(function () {
        status.hidden = false;
        send.disabled = false;
        send.textContent = label;
      });
    });
  }
})();
