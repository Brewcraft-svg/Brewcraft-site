/* Brewcraft — shared behaviour: visitor counts, mobile nav, contact form */
(function () {
  'use strict';

  // Old links to /index.html still work, but show the plain brewcraft.uk address
  if (location.pathname === '/index.html') { history.replaceState(null, '', '/' + location.search + location.hash); }

  // ---- Visitor counts (Cloudflare Web Analytics, no cookies).
  // Off for anyone who has used the switch on the privacy page.
  var OFF = 'bc-no-stats';
  function statsOff() { try { return localStorage.getItem(OFF) === '1'; } catch (e) { return false; } }
  if (location.hostname === 'brewcraft.uk' && !statsOff()) {
    var b = document.createElement('script');
    b.type = 'module';
    b.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    b.setAttribute('data-cf-beacon', '{"token": "3370b2d0507b41aaaac11991b42b002b"}');
    document.body.appendChild(b);
  }
  var sw = document.getElementById('statsSwitch');
  if (sw) {
    var note = document.getElementById('statsStatus');
    var show = function () {
      sw.textContent = statsOff() ? 'Count my visits again' : 'Don’t count my visits';
      note.textContent = statsOff() ? 'Your visits aren’t being counted in this browser.' : 'Your visits are included in our counts.';
    };
    sw.hidden = false;
    show();
    sw.addEventListener('click', function () {
      try { if (statsOff()) { localStorage.removeItem(OFF); } else { localStorage.setItem(OFF, '1'); } } catch (e) {
        note.textContent = 'Your browser wouldn’t let us save that. Please check its privacy settings.';
        return;
      }
      show();
    });
  }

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
        status.textContent = 'Thanks, your message is on its way. We reply within 24 hours.';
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
