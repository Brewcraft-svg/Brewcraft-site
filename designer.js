/* Brewcraft — cup designer (design.html). Needs prices.js, design-store.js, cup3d.js and qrcode.js.
   Everything on the cup is an "item": { t: image | text | qr | social, u, y, s, r }
   u = position around the cup (0–1), y = height (0 top – 1 bottom), s = size as a share of the printed height, r = degrees turned. */
(function () {
  'use strict';
  var ORDER_URL = 'https://script.google.com/macros/s/AKfycbznMLddP-HtFJDxfafm8JEEs-nOOEAm0-qU6xMqknhs0cZuqHGdaHTCEC9ufQav9XMe5Q/exec';
  var TOP = .09, MID = .53,          // MID: halfway down the part a lid leaves showing
     MAX_IMAGES = 2, MAX_TEXT = 6, MAX_BYTES = 6 * 1024 * 1024, MAX_ICON = 1024 * 1024, TAU = Math.PI * 2;
  var FONTS = [
    ['Bricolage Grotesque', 700], ['DM Sans', 700], ['Poppins', 700], ['Bebas Neue', 400], ['Abril Fatface', 400],
    ['Fraunces', 700], ['Pacifico', 400], ['Caveat', 700], ['Space Mono', 700]
  ];
  var CUPS = [['White', '#FFFFFF'], ['Cream', '#FFF1DC'], ['Kraft', '#C99D6B'], ['Pink', '#F3B8B4'], ['Orange', '#E2412A'], ['Yellow', '#F2B93B'],
    ['Sage', '#93A88C'], ['Forest', '#1F4D3A'], ['Sky', '#A9C9DC'], ['Navy', '#1D2A4A'], ['Brown', '#2B1814'], ['Black', '#161413']];
  var INKS = [['Black', '#161413'], ['Brown', '#2B1814'], ['White', '#FFFFFF'], ['Cream', '#FFF1DC'], ['Orange', '#E2412A'], ['Forest', '#1F4D3A'], ['Navy', '#1D2A4A'], ['Pink', '#F3B8B4']];
  var NETS = [['ig', 'Instagram', '@yourcafe'], ['tt', 'TikTok', '@yourcafe'], ['fb', 'Facebook', 'yourcafe'], ['web', 'Website', 'yourcafe.co.uk']];

  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), cupCanvas = $('cup'), over = $('over'), octx = over.getContext('2d'), panel = $('itemPanel');
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  var S = { size: '8oz', cup: '#FFF1DC', lid: '', items: [] };
  var images = {};                 // id -> { name, type, blob, src (canvas), svg, flat (background colour or null), made {} }
  var sel = null, view = 'cup', nextId = 1;
  var art = document.createElement('canvas');
  var cup3d = null;
  try { cup3d = Cup3D(cupCanvas); } catch (e) { cup3d = null; }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') { n.textContent = attrs[k]; } else if (k.slice(0, 2) === 'on') { n.addEventListener(k.slice(2), attrs[k]); }
      else if (attrs[k] === true) { n.setAttribute(k, ''); } else if (attrs[k] !== false && attrs[k] != null) { n.setAttribute(k, attrs[k]); }
    });
    (kids || []).forEach(function (c) { if (c) { n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); } });
    return n;
  }
  function dims() { return CupDims[S.size]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function wrap(v) { return v - Math.floor(v); }
  function near(a, b) { var d = wrap(a - b); return d > .5 ? d - 1 : d; }      // shortest way round from b to a
  function imgIds(i) { return (i.img ? [i.img] : []).concat(Object.keys(i.icons || {}).map(function (k) { return i.icons[k].img; })); }
  function item(id) { return S.items.filter(function (i) { return i.id === id; })[0] || null; }
  function light(hex) { var n = parseInt(hex.slice(1), 16); return (n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114 > 150; }
  function lum(hex) { var n = parseInt(hex.slice(1), 16), f = function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(n >> 16) + .7152 * f(n >> 8 & 255) + .0722 * f(n & 255); }
  function contrast(a, b) { a = lum(a); b = lum(b); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }
  function count(t) { return S.items.filter(function (i) { return i.t === t; }).length; }

  // =====================================================================  Images
  var MAXPX = 2400;
  function canvasOf(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function loadImg(url) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = url; }); }
  function prepareImage(rec) {
    rec.svg = /svg/.test(rec.type) || /\.svg$/i.test(rec.name);
    var ready = rec.svg ? rec.blob.text().then(function (t) {        // some SVGs have no size of their own, so give them one
      var doc = new DOMParser().parseFromString(t, 'image/svg+xml'), r = doc.documentElement;
      if (r.nodeName.toLowerCase() !== 'svg') { throw new Error('not svg'); }
      var vb = (r.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      var w = parseFloat(r.getAttribute('width')), h = parseFloat(r.getAttribute('height'));
      if (/%/.test(r.getAttribute('width') || '')) { w = 0; } if (/%/.test(r.getAttribute('height') || '')) { h = 0; }
      if (vb.length === 4 && vb[2] && vb[3]) { w = vb[2]; h = vb[3]; } else if (w && h) { r.setAttribute('viewBox', '0 0 ' + w + ' ' + h); } else { w = h = 300; }
      var k = MAXPX / Math.max(w, h); r.setAttribute('width', w * k); r.setAttribute('height', h * k);
      return new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' });
    }) : Promise.resolve(rec.blob);
    return ready.then(function (b) {
      var url = URL.createObjectURL(b);
      return loadImg(url).then(function (img) {
        var w = img.naturalWidth || 300, h = img.naturalHeight || 300, k = Math.min(1, MAXPX / Math.max(w, h));
        var c = canvasOf(w * k, h * k); c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        rec.px = rec.svg ? Infinity : w; rec.full = c.width;
        rec.src = c; rec.made = {}; rec.flat = flatColour(c);
        return rec;
      });
    });
  }
  // The colour round the edge of a picture, if it is one plain colour (a logo on a white box, for example)
  function flatColour(c) {
    var w = c.width, h = c.height, p = c.getContext('2d').getImageData(0, 0, w, h).data, base = [p[0], p[1], p[2]], hit = 0, all = 0;
    function t(x, y) { var i = (y * w + x) * 4; all++; if (p[i + 3] > 250 && Math.abs(p[i] - base[0]) + Math.abs(p[i + 1] - base[1]) + Math.abs(p[i + 2] - base[2]) < 36) { hit++; } }
    for (var x = 0; x < w; x += 3) { t(x, 0); t(x, h - 1); } for (var y = 0; y < h; y += 3) { t(0, y); t(w - 1, y); }
    return hit / all > .97 ? base : null;
  }
  // mode: keep | cut (outside only) | all (gaps inside letters too). Transparent edges are trimmed.
  function picture(rec, mode) {
    if (!rec.flat) { mode = 'keep'; }
    if (rec.made[mode]) { return rec.made[mode]; }
    var w = rec.src.width, h = rec.src.height, c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(rec.src, 0, 0);
    var id = g.getImageData(0, 0, w, h), p = id.data, i, n = w * h;
    if (mode !== 'keep') {
      var f = rec.flat, T1 = 40, T2 = 190;
      var dist = function (k) { return Math.abs(p[k] - f[0]) + Math.abs(p[k + 1] - f[1]) + Math.abs(p[k + 2] - f[2]); };
      var out = new Uint8Array(n);
      if (mode === 'all') { for (i = 0; i < n; i++) { if (dist(i * 4) < T1) { out[i] = 1; } } }
      else {
        var st = [], push = function (k) { if (!out[k] && dist(k * 4) < T1) { out[k] = 1; st.push(k); } };
        for (i = 0; i < w; i++) { push(i); push((h - 1) * w + i); } for (i = 0; i < h; i++) { push(i * w); push(i * w + w - 1); }
        while (st.length) { var k = st.pop(), x = k % w; if (x) { push(k - 1); } if (x < w - 1) { push(k + 1); } if (k >= w) { push(k - w); } if (k < n - w) { push(k + w); } }
      }
      for (i = 0; i < n; i++) {
        if (out[i]) { p[i * 4 + 3] = 0; continue; }
        var xx = i % w, edge = 0;                                    // soften the edge and lift the old background out of it
        for (var dy = -2; dy <= 2 && !edge; dy++) { for (var dx = -2; dx <= 2; dx++) { var j = i + dy * w + dx; if (j >= 0 && j < n && xx + dx >= 0 && xx + dx < w && out[j]) { edge = 1; break; } } }
        if (edge) {
          var q = i * 4, a = clamp((dist(q) - T1 * .5) / (T2 - T1 * .5), .04, 1);
          for (var ch = 0; ch < 3; ch++) { p[q + ch] = clamp((p[q + ch] - (1 - a) * f[ch]) / a, 0, 255); }
          p[q + 3] = p[q + 3] * a;
        }
      }
      g.putImageData(id, 0, 0);
    }
    var L = w, R = -1, To = h, B = -1;
    for (i = 0; i < n; i++) { if (p[i * 4 + 3] > 8) { var X = i % w, Y = (i / w) | 0; if (X < L) { L = X; } if (X > R) { R = X; } if (Y < To) { To = Y; } if (Y > B) { B = Y; } } }
    if (R < L) { L = To = 0; R = w - 1; B = h - 1; }
    var t = canvasOf(R - L + 1, B - To + 1); t.getContext('2d').drawImage(c, -L, -To);
    return (rec.made[mode] = t);
  }

  // =====================================================================  Drawing one item, unturned. k = pixels per unit (the printed height)
  var probe = document.createElement('canvas').getContext('2d');
  function fontCss(name, px) { var f = FONTS.filter(function (x) { return x[0] === name; })[0] || FONTS[0]; return f[1] + ' ' + px + 'px "' + f[0] + '", sans-serif'; }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function cleanLink(v) { v = (v || '').trim(); return v && !/^[a-z][a-z0-9+.-]*:/i.test(v) ? 'https://' + v : v; }
  // What a QR code can open: key, button, example, words printed under it, help text
  var OPENS = [
    ['menu', 'Menu', 'yourcafe.co.uk/menu', 'Scan for our menu', 'Paste the link to your menu. It can be a page on your website or a PDF you’ve put online.'],
    ['web', 'Website', 'yourcafe.co.uk', 'Visit our website', 'Type your website address.'],
    ['ig', 'Instagram', '@yourcafe', 'Follow us on Instagram', 'Type your Instagram name and we’ll make the link.'],
    ['rev', 'Reviews', 'g.page/r/…/review', 'Leave us a review', 'Google gives you a review link to share in your Business Profile. Copy it and paste it here.'],
    ['any', 'Other', 'Paste any link', 'Scan me', 'Anything with a link works: a loyalty card, booking page, playlist or online order page.']
  ];
  function opens(i) { return OPENS.filter(function (o) { return o[0] === i.kind; })[0] || OPENS[0]; }
  function qrLink(i) {
    var v = (i.link || '').trim();
    if (i.kind === 'ig' && v && !/[\/]/.test(v)) { return 'https://instagram.com/' + v.replace(/^@/, ''); }
    return cleanLink(v);
  }
  function qrBack(i) { return i.box === 'none' ? S.cup : i.bgc || '#FFFFFF'; }
  // A code has to be clearly darker than what's behind it, or phones can't read it
  function qrScans(i) { var c = i.color || '#161413', b = qrBack(i); return lum(c) < lum(b) && contrast(c, b) >= 4; }
  function qrOk(i) { return i.kind === 'ig' && !/[\/]/.test(i.link || '') ? /^@?[a-z0-9._]{1,30}$/i.test((i.link || '').trim()) : linkOk(i.link); }
  function linkOk(v) { try { var u = new URL(cleanLink(v)); return !/^https?:$/.test(u.protocol) || /\.[a-z]{2,}$/i.test(u.hostname); } catch (e) { return false; } }
  function socialRows(i) { return NETS.filter(function (n) { return (i[n[0]] || '').trim(); }).map(function (n) { return [n[1], tidyHandle(n[0], i[n[0]]), n[0]]; }); }
  function tidyHandle(net, v) {
    v = v.trim();
    if (net === 'web') { return v.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, ''); }
    v = v.replace(/^https?:\/\/(www\.)?[^/]+\//i, '').replace(/[/?].*$/, '').replace(/^@/, '');
    return (net === 'fb' ? '' : '@') + v;
  }

  function layout(i) {                     // works in units, returns { w, h, draw(g, k) }
    var Z = 200, s = i.s;
    if (i.t === 'image') {
      var rec = images[i.img], pic = rec && picture(rec, i.bg || 'keep');
      var ar = pic ? pic.height / pic.width : 1;
      return { w: s, h: s * ar, draw: function (g, k) { if (pic) { g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, 0, s * k, s * ar * k); } } };
    }
    if (i.t === 'text') {
      var lines = (i.text || '').split('\n'); if (!i.text.trim()) { lines = ['Your text']; }
      probe.font = fontCss(i.font, Z);
      var w = 0; lines.forEach(function (l) { w = Math.max(w, probe.measureText(l).width / Z); });
      var lh = i.font === 'Pacifico' ? 1.5 : 1.12, pad = .12;
      return {
        w: (w + pad * 2) * s, h: (lines.length * lh + pad) * s,
        draw: function (g, k) {
          g.font = fontCss(i.font, s * k); g.fillStyle = i.color; g.textBaseline = 'middle'; g.textAlign = i.align || 'center';
          if (!i.text.trim()) { g.globalAlpha = .45; }
          var W = (w + pad * 2) * s * k, x = i.align === 'left' ? pad * s * k : i.align === 'right' ? W - pad * s * k : W / 2;
          lines.forEach(function (l, n) { g.fillText(l, x, (pad / 2 + lh * (n + .5)) * s * k); });
          g.globalAlpha = 1;
        }
      };
    }
    if (i.t === 'qr') {                    // s = width of the white box
      var cap = (i.label || '').trim(), ch = cap ? .17 : 0, fz = .115;
      if (cap) { probe.font = fontCss('DM Sans', Z); fz = Math.min(.115, .86 / (probe.measureText(cap).width / Z)); }
      return {
        w: s, h: s * (1 + ch),
        draw: function (g, k) {
          var W = s * k, m = W * .09, q = W - m * 2;
          if (i.box !== 'none') { g.fillStyle = qrBack(i); rr(g, 0, 0, W, W * (1 + ch), W * .07); g.fill(); }
          var faint = light(qrBack(i)) ? '#161413' : '#FFFFFF';
          g.fillStyle = i.color || '#161413';
          if (qrOk(i)) {
            var code = qrcode(0, 'M'); code.addData(unescape(encodeURIComponent(qrLink(i))), 'Byte'); code.make();
            var n = code.getModuleCount(), c = Math.max(4, Math.ceil(q / n)), qc = canvasOf(n * c, n * c), qg = qc.getContext('2d');
            qg.fillStyle = g.fillStyle;             // whole-pixel squares first, then fitted to the box, so there are no gaps
            for (var y = 0; y < n; y++) { for (var x = 0; x < n; x++) { if (code.isDark(y, x)) { qg.fillRect(x * c, y * c, c, c); } } }
            g.imageSmoothingQuality = 'high'; g.drawImage(qc, m, m, q, q);
          } else {
            g.globalAlpha = .35; g.lineWidth = W * .014; g.setLineDash([W * .05, W * .035]); g.strokeStyle = faint; rr(g, m, m, q, q, W * .04); g.stroke(); g.setLineDash([]); g.globalAlpha = .75;
            g.font = fontCss('DM Sans', W * .1); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = faint; g.fillText('Add a link', W / 2, W / 2); g.globalAlpha = 1;
          }
          if (cap) { g.fillStyle = i.color || '#161413'; g.font = fontCss('DM Sans', fz * W); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(cap, W / 2, W * 1.045); }
        }
      };
    }
    // socials: s = height of a handle's lettering
    var rows = socialRows(i), ghost = !rows.length; if (ghost) { rows = [['Instagram', '@yourcafe', 'ig']]; }
    rows.forEach(function (r) {              // the platform's name, or the customer's own icon if they've added one
      var own = i.icons && i.icons[r[2]], rec = own && images[own.img], pic = rec && picture(rec, own.bg);
      if (pic) { var k = Math.min(1.14 / pic.height, 1.9 / pic.width); r.pic = pic; r.w = pic.width * k; r.h = pic.height * k; }
    });
    var marks = rows.some(function (r) { return r.pic; }), gap = .6, RH = marks ? 1.62 : 1.42;
    var head = (i.head || '').trim(), box = i.style !== 'plain', P = box ? .75 : .12, lw = 0, hw = 0, hh = 0;
    probe.font = '500 ' + Z + 'px "DM Sans", sans-serif'; rows.forEach(function (r) { lw = Math.max(lw, probe.measureText(r[0]).width / Z * .74); });
    probe.font = fontCss('DM Sans', Z); rows.forEach(function (r) { r.hw = probe.measureText(r[1]).width / Z; hw = Math.max(hw, r.hw); });
    var line = lw + gap + hw;
    if (marks) { probe.font = '500 ' + Z + 'px "DM Sans", sans-serif'; line = 0; rows.forEach(function (r) { r.lead = r.pic ? r.w + .5 : probe.measureText(r[0]).width / Z * .74 + .4; line = Math.max(line, r.lead + r.hw); }); probe.font = fontCss('DM Sans', Z); }
    if (head) { probe.font = fontCss('Bricolage Grotesque', Z); hh = 1.75; }
    var inner = Math.max(line, head ? probe.measureText(head).width / Z * 1.3 : 0);
    var UW = inner + P * 2, UH = hh + rows.length * RH + P * 2 - (marks ? .4 : .2);
    return {
      w: UW * s, h: UH * s,
      draw: function (g, k) {
        var e = s * k, on = i.style === 'filled' ? i.bgc : null, ink = i.color;
        if (on) { g.fillStyle = on; rr(g, 0, 0, UW * e, UH * e, .7 * e); g.fill(); }
        else if (box) { g.strokeStyle = ink; g.lineWidth = .1 * e; rr(g, .06 * e, .06 * e, (UW - .12) * e, (UH - .12) * e, .7 * e); g.stroke(); }
        g.fillStyle = ink; g.textBaseline = 'middle'; g.textAlign = 'left'; g.globalAlpha = ghost ? .5 : 1;
        if (head) { g.font = fontCss('Bricolage Grotesque', 1.3 * e); g.fillText(head, P * e, (P + .7) * e); }
        rows.forEach(function (r, n) {
          var y = (P + hh + RH * n + .62) * e;
          if (r.pic) { g.imageSmoothingQuality = 'high'; g.drawImage(r.pic, P * e, y - r.h * e / 2 - .04 * e, r.w * e, r.h * e); }
          else { g.font = '500 ' + .74 * e + 'px "DM Sans", sans-serif'; g.fillText(r[0], P * e, y + .06 * e); }
          g.font = fontCss('DM Sans', e); g.fillText(r[1], (P + (marks ? r.lead : lw + gap)) * e, y);
        });
        g.globalAlpha = 1;
      }
    };
  }

  // =====================================================================  The flat print
  var cache = {}, cacheN = 0;
  function sprite(i, k) {                  // the item drawn and turned, ready to place
    var key = JSON.stringify([i, k, i.t === 'qr' && i.box === 'none' ? S.cup : 0], function (n, v) { return n === 'u' || n === 'y' || n === 'id' ? undefined : v; });
    if (cache[key]) { return cache[key]; }
    if (cacheN++ > 60) { cache = {}; cacheN = 0; }
    var L = layout(i), w = L.w * k, h = L.h * k, a = (i.r || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    var up = canvasOf(Math.ceil(w), Math.ceil(h)); L.draw(up.getContext('2d'), k);
    if (!i.r) { return (cache[key] = up); }
    var cv = canvasOf(Math.ceil(w * c + h * s) + 2, Math.ceil(w * s + h * c) + 2), g = cv.getContext('2d');
    g.imageSmoothingQuality = 'high'; g.translate(cv.width / 2, cv.height / 2); g.rotate(a); g.drawImage(up, -w / 2, -h / 2);
    return (cache[key] = cv);
  }
  function radius(y) { var d = dims(); return d.r1 + (d.r0 - d.r1) * y; }
  // The cup is narrower at the bottom, so each strip is widened to match. That way a circle still looks like a circle on the cup.
  function paint(cv, W) {
    var d = dims(), px = W / d.C, Hp = Math.round(d.H * px), g;
    if (cv.width !== W || cv.height !== Hp) { cv.width = W; cv.height = Hp; }
    g = cv.getContext('2d'); g.fillStyle = S.cup; g.fillRect(0, 0, W, Hp); g.imageSmoothingQuality = 'high';
    S.items.forEach(function (i) {
      var sp = sprite(i, d.H * px), top = Math.round(i.y * Hp - sp.height / 2), step = 3, cx = i.u * W;
      for (var j = 0; j < sp.height; j += step) {
        var yy = top + j, hh = Math.min(step, sp.height - j); if (yy + hh < 0 || yy > Hp) { continue; }
        var dw = sp.width * d.rMid / radius(clamp((yy + hh / 2) / Hp, 0, 1)), x = cx - dw / 2;
        for (var o = -1; o <= 1; o++) { if (x + o * W < W && x + o * W + dw > 0) { g.drawImage(sp, 0, j, sp.width, hh, x + o * W, yy, dw, hh); } }
      }
    });
    return cv;
  }

  // =====================================================================  Views
  function flatRect() { var w = over.clientWidth, h = over.clientHeight, d = dims(), m = w < 500 ? 14 : 34, W = Math.min(w - m * 2, (h - 90) * d.C / d.H), H = W * d.H / d.C; return { x: (w - W) / 2, y: (h - H) / 2, w: W, h: H }; }
  function toScreen(u, y) {
    if (view === 'cup') { return cup3d.project(u, y); }
    var r = flatRect(); return { x: r.x + u * r.w, y: r.y + y * r.h, front: true };
  }
  function fromScreen(x, y, loose) {
    if (view === 'cup') { return cup3d.pick(x, y, loose); }
    var r = flatRect(), u = (x - r.x) / r.w, v = (y - r.y) / r.h;
    if (!loose && (u < 0 || u > 1 || v < 0 || v > 1)) { return null; }
    return { u: clamp(u, 0, .9999), y: v };
  }
  function toUnits(i, u, y) {              // a point on the print, measured from the item's middle, unturned
    var d = dims(), dx = near(u, i.u) * TAU * radius(clamp(y, 0, 1)) / d.H, dy = y - i.y, a = -(i.r || 0) * Math.PI / 180;
    return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
  }
  function fromUnits(i, x, y) {
    var d = dims(), a = (i.r || 0) * Math.PI / 180, X = x * Math.cos(a) - y * Math.sin(a), Y = x * Math.sin(a) + y * Math.cos(a), yy = i.y + Y;
    return { u: i.u + X * d.H / (TAU * radius(clamp(yy, 0, 1))), y: yy };
  }
  function hit(u, y) {
    for (var n = S.items.length - 1; n >= 0; n--) {
      var i = S.items[n], L = layout(i), p = toUnits(i, u, y), pad = .02;
      if (Math.abs(p.x) < L.w / 2 + pad && Math.abs(p.y) < L.h / 2 + pad) { return i; }
    }
    return null;
  }

  var dirty = true, drag = null, targetYaw = null, guides = {}, handles = [], raf = 0, spun = false;
  function ask(all) { if (all !== false) { dirty = true; } if (!raf) { raf = requestAnimationFrame(frame); } }
  function frame() {
    raf = 0;
    if (dirty) { paint(art, 2048); if (cup3d) { cup3d.setArt(art); } dirty = false; }
    if (view === 'cup') {
      if (targetYaw !== null) {
        var g = targetYaw - cup3d.yaw;
        if (reduce || Math.abs(g) < .004) { cup3d.yaw = targetYaw; targetYaw = null; } else { cup3d.yaw += g * .16; ask(false); }
      }
      if (drag && drag.kind === 'move') {            // carry the cup round when something is dragged to its edge
        var i = item(sel), f = near((i.u - .25) + cup3d.yaw / TAU, 0) * TAU;
        if (Math.abs(f) > .95) { cup3d.yaw -= Math.sign(f) * Math.min(.05, (Math.abs(f) - .95) * .25); moveTo(drag.x, drag.y); ask(); }
      }
      cup3d.render();
    }
    drawOver();
  }
  function drawOver() {
    var w = over.clientWidth, h = over.clientHeight, r = window.devicePixelRatio || 1, g = octx, i = item(sel);
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); handles = [];
    if (view === 'flat') {
      var f = flatRect(); g.imageSmoothingQuality = 'high';
      g.save(); g.shadowColor = 'rgba(80,35,15,.22)'; g.shadowBlur = 24; g.shadowOffsetY = 8; g.fillStyle = S.cup; g.fillRect(f.x, f.y, f.w, f.h); g.restore();
      g.drawImage(art, f.x, f.y, f.w, f.h);
      g.fillStyle = '#6B544B'; g.font = '500 14px "DM Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillText('Front', f.x + f.w * .25, f.y + f.h + 26); g.fillText('Back', f.x + f.w * .75, f.y + f.h + 26);
      g.textAlign = 'left'; g.fillText('Join', f.x, f.y - 12); g.textAlign = 'right'; g.fillText('Join', f.x + f.w, f.y - 12);
    }
    if (guides.v != null) { line([[guides.v, 0], [guides.v, 1]], '#E2412A', [5, 5]); }
    if (guides.h) { var c = i ? i.u : .25; line([[c - .22, MID], [c + .22, MID]], '#E2412A', [5, 5]); }
    if (!i) { return; }
    var L = layout(i), a = L.w / 2 + .015, b = L.h / 2 + .015, P = [[-a, -b], [a, -b], [a, b], [-a, b]], pts = [];
    P.forEach(function (p, n) { var q = P[(n + 1) % 4]; for (var t = 0; t < 1; t += .1) { var m = fromUnits(i, p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t); pts.push([m.u, m.y]); } });
    pts.push(pts[0]); line(pts, '#fff', null, 4); line(pts, '#2B1814', null, 1.75);
    [['del', -a, -b], ['turn', a, -b], ['size', a, b]].forEach(function (q) {
      var m = fromUnits(i, q[1], q[2]), s = toScreen(m.u, m.y);
      if (!s.front) { return; }
      s.x = clamp(s.x, 16, w - 16); s.y = clamp(s.y, 16, h - 16);
      handles.push({ k: q[0], x: s.x, y: s.y }); knob(s.x, s.y, q[0]);
    });
    function line(list, col, dash, lw) {
      g.beginPath(); var pen = false;
      list.forEach(function (p) { var s = toScreen(p[0], p[1]); if (!s.front) { pen = false; return; } if (pen) { g.lineTo(s.x, s.y); } else { g.moveTo(s.x, s.y); pen = true; } });
      g.strokeStyle = col; g.lineWidth = lw || 2; g.lineJoin = 'round'; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]);
    }
    function knob(x, y, k) {
      g.beginPath(); g.arc(x, y, 13, 0, TAU); g.fillStyle = k === 'del' ? '#2B1814' : '#fff'; g.fill(); g.lineWidth = 1.75; g.strokeStyle = '#2B1814'; g.stroke();
      g.strokeStyle = k === 'del' ? '#fff' : '#2B1814'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath();
      if (k === 'del') { g.moveTo(x - 4, y - 4); g.lineTo(x + 4, y + 4); g.moveTo(x + 4, y - 4); g.lineTo(x - 4, y + 4); }
      if (k === 'size') { g.save(); g.translate(x, y); g.rotate((i.r || 0) * Math.PI / 180); g.translate(-x, -y); g.moveTo(x - 4.5, y - 4.5); g.lineTo(x + 4.5, y + 4.5); g.moveTo(x + 4.5, y); g.lineTo(x + 4.5, y + 4.5); g.lineTo(x, y + 4.5); g.moveTo(x - 4.5, y); g.lineTo(x - 4.5, y - 4.5); g.lineTo(x, y - 4.5); g.restore(); }
      if (k === 'turn') { g.arc(x, y, 5.4, 0, 5.5); g.lineTo(x + 5.6, y - 2.2); g.moveTo(x + 5.6, y - 6); g.lineTo(x + 5.6, y - 2.2); g.lineTo(x + 1.8, y - 2.2); }   // clockwise arrow
      g.stroke(); g.lineCap = 'butt';
    }
  }
  function resize() {
    var r = Math.min(window.devicePixelRatio || 1, 2.5), w = stage.clientWidth, h = stage.clientHeight;
    over.width = Math.round(w * (window.devicePixelRatio || 1)); over.height = Math.round(h * (window.devicePixelRatio || 1));
    if (cup3d) { cup3d.resize(Math.round(w * r), Math.round(h * r)); }
    ask(false);
  }
  function face(u) {                       // turn the cup so that u is at the front
    if (!cup3d) { return; }
    var want = -(u - .25) * TAU, now = targetYaw === null ? cup3d.yaw : targetYaw;
    targetYaw = now + near((want - now) / TAU, 0) * TAU; ask(false); marks(u);
  }
  function setView(v) {
    view = cup3d ? v : 'flat'; cupCanvas.hidden = view !== 'cup'; marks(view === 'flat' ? null : .25 - (targetYaw === null ? cup3d.yaw : targetYaw) / TAU);
    $('stageHint').textContent = view === 'cup' ? 'Drag to turn the cup, or to move anything on it.' : 'The whole print, laid flat. Drag to move things.'; ask(false);
  }
  function marks(u) {
    [['vFront', .25], ['vBack', .75]].forEach(function (m) { $(m[0]).setAttribute('aria-pressed', u !== null && Math.abs(near(u, m[1])) < .06 ? 'true' : 'false'); });
    $('vFlat').setAttribute('aria-pressed', view === 'flat' ? 'true' : 'false');
  }

  // =====================================================================  Dragging
  function at(e) { var r = over.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function centre(i) { return toScreen(i.u, i.y); }
  function keepOn(i) {                     // keep it inside the printed area where it fits
    var L = layout(i), a = (i.r || 0) * Math.PI / 180, hh = (L.w * Math.abs(Math.sin(a)) + L.h * Math.abs(Math.cos(a))) / 2;
    var lo = TOP + hh, hi = .97 - hh;       // TOP leaves room for the lid
    i.y = lo > hi ? (lo + hi) / 2 : clamp(i.y, lo, hi);
  }
  function moveTo(x, y) {
    var i = item(sel), p = fromScreen(x, y, true); if (!i || !p) { return; }
    i.u = wrap(p.u + drag.du); i.y = p.y + drag.dy; guides = {};
    var pull = drag.touch ? 1.4 : 1;        // how strongly things are drawn to the centre lines
    [.25, .75].forEach(function (u) { if (Math.abs(near(i.u, u)) < .022 * pull) { i.u = u; guides.v = u; } });
    if (Math.abs(i.y - MID) < .03 * pull) { i.y = MID; guides.h = true; }
    keepOn(i);
  }
  over.addEventListener('pointerdown', function (e) {
    if (e.button) { return; }
    var p = at(e), i = item(sel), h = handles.filter(function (k) { return Math.hypot(k.x - p.x, k.y - p.y) < (e.pointerType === 'touch' ? 24 : 17); })[0];
    over.focus({ preventScroll: true }); targetYaw = null;
    if (h && i) {
      if (h.k === 'del') { remove(i); return; }
      var c = centre(i); drag = { kind: h.k, s: i.s, r: i.r || 0, d: Math.max(8, Math.hypot(p.x - c.x, p.y - c.y)), a: Math.atan2(p.y - c.y, p.x - c.x) };
    } else {
      var q = fromScreen(p.x, p.y), found = q && hit(q.u, q.y);
      if (found) { select(found.id); drag = { kind: 'move', touch: e.pointerType === 'touch', du: near(found.u, q.u), dy: found.y - q.y, x: p.x, y: p.y, sx: p.x, sy: p.y }; }
      else { drag = { kind: 'spin', x: p.x, sx: p.x, yaw: cup3d ? cup3d.yaw : 0, tap: true }; }
    }
    over.setPointerCapture(e.pointerId); over.classList.add('grabbing');
  });
  over.addEventListener('pointermove', function (e) {
    var p = at(e);
    if (!drag) {
      var h = handles.some(function (k) { return Math.hypot(k.x - p.x, k.y - p.y) < 17; }), q = fromScreen(p.x, p.y);
      over.style.cursor = h ? 'pointer' : q && hit(q.u, q.y) ? 'move' : view === 'cup' ? 'grab' : 'default'; return;
    }
    var i = item(sel);
    if (drag.kind === 'spin') {
      if (Math.abs(p.x - drag.sx) > 4) { drag.tap = false; }
      if (cup3d && view === 'cup' && !drag.tap) { cup3d.yaw = drag.yaw + (p.x - drag.x) * 2.4 / Math.min(over.clientWidth, over.clientHeight * .9) ; marks(.25 - cup3d.yaw / TAU); ask(false); }
      return;
    }
    if (!i) { return; }
    if (drag.kind === 'move') { drag.x = p.x; drag.y = p.y; if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) < 3) { return; } drag.moved = true; moveTo(p.x, p.y); }
    else {
      var c = centre(i);
      if (drag.kind === 'size') { setSize(i, drag.s * Math.hypot(p.x - c.x, p.y - c.y) / drag.d); }
      else { var a = drag.r + (Math.atan2(p.y - c.y, p.x - c.x) - drag.a) * 180 / Math.PI; a = Math.round(((a + 540) % 360) - 180); [-180, -90, 0, 90, 180].forEach(function (n) { if (Math.abs(a - n) < 5) { a = n; } }); i.r = a === -180 ? 180 : a; }
      drag.moved = true; keepOn(i); syncSliders(i);
    }
    ask();
  });
  function endDrag() {
    if (!drag) { return; }
    var d = drag; drag = null; guides = {}; over.classList.remove('grabbing');
    if (d.kind === 'spin') { if (d.tap) { select(null); } } else if (d.moved) { commit(); if (view === 'cup') { marks(.25 - cup3d.yaw / TAU); } }
    ask(false);
  }
  over.addEventListener('pointerup', endDrag); over.addEventListener('pointercancel', endDrag);
  over.addEventListener('keydown', function (e) {
    var i = item(sel), k = e.key, step = e.shiftKey ? 5 : 1;
    var dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
    if (dir) {
      e.preventDefault();
      if (i) { i.u = wrap(i.u + dir[0] * .005 * step); i.y += dir[1] * .01 * step; keepOn(i); face(i.u); ask(); commitSoon(); }
      else if (cup3d && dir[0]) { targetYaw = (targetYaw === null ? cup3d.yaw : targetYaw) - dir[0] * .35; ask(false); }
    } else if (i && (k === 'Delete' || k === 'Backspace')) { e.preventDefault(); remove(i); } else if (k === 'Escape') { select(null); }
  });

  // =====================================================================  Changing things
  // Under each social account: add, or remove, the customer's own icon
  function iconField(i, net, box) {
    var own = i.icons && i.icons[net[0]], rec = own && images[own.img], err = el('p', { class: 'field-error', role: 'alert', hidden: true });
    var pick = el('input', { type: 'file', accept: '.png,.jpg,.jpeg,.webp,.svg', hidden: true });
    function bad(m) { err.textContent = m; err.hidden = false; }
    pick.addEventListener('change', function () {
      var f = pick.files[0]; pick.value = ''; if (!f) { return; }
      err.hidden = true;
      if (!/\.(png|jpe?g|webp|svg)$/i.test(f.name)) { bad('Please use a PNG, JPG, WEBP or SVG.'); return; }
      if (f.size > MAX_ICON) { bad('That icon is over 1 MB.'); return; }
      var id = 'i' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), n = { name: f.name, type: f.type, blob: f };
      prepareImage(n).then(function () {
        images[id] = n; i.icons = i.icons || {};
        i.icons[net[0]] = { img: id, bg: n.flat && n.flat[0] + n.flat[1] + n.flat[2] > 690 ? 'cut' : 'keep' };
        setSize(i, i.s); keepOn(i); commit(); renderPanel(); ask();
      }).catch(function () { bad('We couldn’t open that image.'); });
    });
    box.appendChild(pick);
    if (rec) {
      box.appendChild(el('div', { class: 'own' }, [el('img', { src: picture(rec, own.bg).toDataURL(), alt: '' }), el('button', { type: 'button', class: 'link', text: 'Remove icon', 'aria-label': 'Remove your ' + net[1] + ' icon', onclick: function () { delete i.icons[net[0]]; setSize(i, i.s); keepOn(i); commit(); renderPanel(); ask(); } })]));
    } else { box.appendChild(el('button', { type: 'button', class: 'link own-add', text: 'Add your own icon', 'aria-label': 'Add your own ' + net[1] + ' icon', onclick: function () { pick.click(); } })); }
    box.appendChild(err); return box;
  }
  function range(i) {                      // smallest and largest size allowed for an item
    var o = i.s; i.s = 1; var L = layout(i); i.s = o; var d = dims(), wide = .94 * d.C / d.H;
    var max = Math.min(wide / L.w, (.97 - TOP) / L.h);
    var min = i.t === 'qr' ? 24 / d.H : i.t === 'image' ? .1 : i.t === 'text' ? 3 / d.H : 2.3 / d.H;
    return [Math.min(min, max), max];
  }
  function setSize(i, s) { var r = range(i); i.s = clamp(s, r[0], r[1]); }
  function select(id) { if (sel === id) { return; } sel = id; renderPanel(); ask(false); }
  function remove(i) { S.items = S.items.filter(function (x) { return x !== i; }); sel = null; commit(); renderPanel(); ask(); }
  var past = [], future = [], timer = 0;
  function snap() { return JSON.stringify(S); }
  function commit() { clearTimeout(timer); var n = snap(); if (past[past.length - 1] !== n) { past.push(n); if (past.length > 60) { past.shift(); } future = []; } after(); }
  function commitSoon() { clearTimeout(timer); timer = setTimeout(commit, 500); }
  function after() { $('undo').disabled = past.length < 2; $('redo').disabled = !future.length; renderList(); renderChecks(); save(); }
  function go(from, to) { if (from === past ? past.length < 2 : !future.length) { return; } if (from === past) { future.push(past.pop()); S = JSON.parse(past[past.length - 1]); } else { var n = future.pop(); past.push(n); S = JSON.parse(n); } if (!item(sel)) { sel = null; } syncCup(); renderPanel(); after(); ask(); }
  // Buttons on the cup: centre of the front, centre of the back, and halfway up
  [['qFront', .25], ['qBack', .75]].forEach(function (b) { $(b[0]).onclick = function () { var i = item(sel); if (i) { i.u = b[1]; face(b[1]); ask(); commit(); } }; });
  $('qMiddle').onclick = function () { var i = item(sel); if (i) { i.y = MID; keepOn(i); ask(); commit(); } };
  $('undo').onclick = function () { clearTimeout(timer); if (past[past.length - 1] !== snap()) { commit(); } go(past); };
  $('redo').onclick = function () { go(future); };

  function place(i, spots) {               // first free spot from a list of [u, y]
    var L = layout(i), d = dims(), free = spots.filter(function (p) {
      return !S.items.some(function (o) { var M = layout(o), dx = Math.abs(near(p[0], o.u)) * d.C / d.H; return dx < (L.w + M.w) / 2 * .95 && Math.abs(p[1] - o.y) < (L.h + M.h) / 2 * .95; });
    })[0] || spots[0];
    i.u = free[0]; i.y = free[1]; keepOn(i);
  }
  function add(i, spots) {
    i.id = nextId++; i.r = 0; var r = range(i); i.s = clamp(i.s, r[0], r[1]); place(i, spots);
    S.items.push(i); sel = i.id; face(i.u); commit(); renderPanel(true); ask();
  }
  function ink() { return light(S.cup) ? '#2B1814' : '#FFF1DC'; }
  function addText() { useFont('Bricolage Grotesque'); add({ t: 'text', text: '', font: 'Bricolage Grotesque', color: ink(), align: 'center', s: .13 }, [[.25, .8], [.25, .5], [.25, .2], [.75, .8], [.75, .5], [.75, .2]]); }
  function addQr() { add({ t: 'qr', kind: 'menu', link: '', label: 'Scan for our menu', color: '#161413', box: 'on', bgc: '#FFFFFF', s: .42 }, [[.75, .5], [.5, .5], [0, .5], [.25, .5]]); }
  function addSocial() { add({ t: 'social', head: 'Follow us', ig: '', tt: '', fb: '', web: '', icons: {}, style: 'outline', color: ink(), bgc: '#E2412A', s: .046 }, [[.5, .5], [.75, .5], [.75, .82], [0, .5], [.25, .82]]); }
  function addFile(file, swap) {
    var err = $('addError'), ext = (file.name.split('.').pop() || '').toLowerCase(); err.hidden = true;
    function bad(m) { err.textContent = m; err.hidden = false; }
    if (!swap && count('image') >= MAX_IMAGES) { bad('You can add up to 2 images. Remove one first, or replace it.'); return; }
    if (['pdf', 'ai', 'eps'].indexOf(ext) !== -1) { bad('We can’t show ' + ext.toUpperCase() + ' files here. Use a PNG, JPG or SVG, or order from the shop page, where you can upload a ' + ext.toUpperCase() + '.'); return; }
    if (['png', 'jpg', 'jpeg', 'webp', 'svg'].indexOf(ext) === -1) { bad('That file type won’t work here. Please use a PNG, JPG, WEBP or SVG.'); return; }
    if (file.size > MAX_BYTES) { bad('That file is over 6 MB. Please use a smaller version.'); return; }
    var id = 'i' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), rec = { name: file.name, type: file.type, blob: file };
    prepareImage(rec).then(function () {
      images[id] = rec;
      var bg = rec.flat && rec.flat[0] + rec.flat[1] + rec.flat[2] > 690 ? 'cut' : 'keep';
      if (swap) { swap.img = id; swap.bg = bg; setSize(swap, swap.s); keepOn(swap); commit(); renderPanel(); ask(); return; }
      var pic = picture(rec, bg), wide = pic.width / pic.height;
      add({ t: 'image', img: id, bg: bg, s: wide > 1 ? Math.min(.72, .42 * wide) : .5 * wide }, [[.25, .42], [.75, .42], [.5, .42], [0, .42]]);
    }).catch(function () { bad('We couldn’t open that image. Please try saving it as a PNG.'); });
  }
  var fileInput = $('file'), swapFor = null;
  fileInput.onchange = function () { var f = fileInput.files[0]; fileInput.value = ''; if (f) { addFile(f, swapFor); } swapFor = null; };
  function chooseFile(i) { swapFor = i || null; fileInput.click(); }
  $('addImage').onclick = function () { chooseFile(null); }; $('addText').onclick = addText; $('addQr').onclick = addQr; $('addSocial').onclick = addSocial;
  stage.addEventListener('dragover', function (e) { e.preventDefault(); stage.classList.add('drop'); });
  stage.addEventListener('dragleave', function () { stage.classList.remove('drop'); });
  stage.addEventListener('drop', function (e) { e.preventDefault(); stage.classList.remove('drop'); var f = e.dataTransfer.files[0]; if (f) { addFile(f); } });
  $('emptyBtn').onclick = function () { chooseFile(null); };

  function useFont(n) { var f = FONTS.filter(function (x) { return x[0] === n; })[0]; if (document.fonts && f) { return document.fonts.load(f[1] + ' 40px "' + n + '"').then(function () { cache = {}; ask(); }, function () {}); } return Promise.resolve(); }

  // =====================================================================  The panel
  function colours(name, list, value, set) {
    var box = el('div', { class: 'sw', role: 'group', 'aria-label': name }), pick = el('input', { type: 'color', value: value, 'aria-label': 'Any other colour' }), own = el('label', { class: 'sw-any', title: 'Any other colour' }, [pick]);
    var btns = list.map(function (c) { return el('button', { type: 'button', style: 'background:' + c[1], title: c[0], 'aria-label': c[0], onclick: function () { set(c[1]); mark(c[1]); commit(); } }); });
    function mark(v) { btns.forEach(function (b, n) { b.setAttribute('aria-pressed', list[n][1].toUpperCase() === v.toUpperCase() ? 'true' : 'false'); }); own.classList.toggle('on', !list.some(function (c) { return c[1].toUpperCase() === v.toUpperCase(); })); own.style.setProperty('--c', v); pick.value = v.toLowerCase(); }
    pick.addEventListener('input', function () { set(pick.value.toUpperCase()); mark(pick.value.toUpperCase()); commitSoon(); });
    btns.concat(own).forEach(function (b) { box.appendChild(b); }); mark(value); box.mark = mark; return box;
  }
  function group(label, node, hint) { var id = 'f' + Math.random().toString(36).slice(2, 8), real = node.matches('input,textarea,select'); if (real) { node.id = id; } return el('div', { class: 'field' }, [el(real ? 'label' : 'span', real ? { for: id, text: label } : { class: 'label', text: label }), hint && el('span', { class: 'hint', text: hint }), node]); }
  function segs(name, opts, value, set) {
    var box = el('div', { class: 'segs', role: 'group', 'aria-label': name });
    opts.forEach(function (o) { box.appendChild(el('button', { type: 'button', 'aria-pressed': o[0] === value ? 'true' : 'false', text: o[1], onclick: function (e) { [].forEach.call(box.children, function (b) { b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); }); set(o[0]); commit(); } })); });
    return box;
  }
  function input(i, key, ph, type) { var n = el('input', { type: type || 'text', placeholder: ph || '', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }); n.value = i[key] || ''; n.addEventListener('input', function () { i[key] = n.value; setSize(i, i.s); keepOn(i); syncSliders(i); ask(); commitSoon(); }); return n; }
  var NAMES = { image: 'Image', text: 'Text', qr: 'QR code', social: 'Socials' };
  function nameOf(i) { if (i.t === 'image') { return images[i.img] ? images[i.img].name : 'Image'; } if (i.t === 'text') { return i.text.trim().split('\n')[0] || 'Text'; } return NAMES[i.t]; }

  var sizeS, turnS, sizeN, turnN;
  function mm(i) { return Math.round(layout(i).w * dims().H); }
  function syncSliders(i) { if (!sizeS || i.id !== sel) { return; } var r = range(i); sizeS.value = Math.round((i.s - r[0]) / (r[1] - r[0] || 1) * 1000); turnS.value = i.r; sizeN.textContent = 'About ' + mm(i) + 'mm wide'; turnN.textContent = (i.r || 0) + '°'; }
  function renderPanel(focus) {
    var i = item(sel); panel.textContent = ''; panel.hidden = !i; $('quick').hidden = !i; renderList(); sizeS = null;
    if (!i) { return; }
    var kids = [];
    if (i.t === 'image') {
      kids.push(el('p', { class: 'fname' }, [nameOf(i) + ' ', el('button', { type: 'button', class: 'link', text: 'Replace', onclick: function () { chooseFile(i); } })]));
      if (images[i.img] && images[i.img].flat) { kids.push(group('Background', segs('Background', [['keep', 'Keep it'], ['cut', 'Remove it'], ['all', 'Remove gaps too']], i.bg, function (v) { i.bg = v; setSize(i, i.s); keepOn(i); syncSliders(i); ask(); }), 'If your logo has a plain box behind it, we can take it out.')); }
    }
    if (i.t === 'text') {
      var ta = el('textarea', { rows: 2, placeholder: 'Your text' }); ta.value = i.text; ta.addEventListener('input', function () { i.text = ta.value.slice(0, 300); setSize(i, i.s); keepOn(i); syncSliders(i); ask(); commitSoon(); });
      kids.push(group('Words', ta));
      var fb = el('div', { class: 'fonts', role: 'group', 'aria-label': 'Font' });
      FONTS.forEach(function (f) { fb.appendChild(el('button', { type: 'button', 'aria-pressed': f[0] === i.font ? 'true' : 'false', style: 'font:' + f[1] + ' 1.12rem "' + f[0] + '",sans-serif', text: f[0].replace(' Grotesque', '').replace(' Fatface', '').replace(' Neue', ''), onclick: function (e) { i.font = f[0]; [].forEach.call(fb.children, function (b) { b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); }); useFont(f[0]).then(function () { setSize(i, i.s); keepOn(i); syncSliders(i); ask(); commit(); }); } })); });
      kids.push(group('Font', fb));
      kids.push(group('Colour', colours('Text colour', INKS, i.color, function (c) { i.color = c; ask(); })));
      kids.push(group('Line up', segs('Line up', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], i.align, function (v) { i.align = v; ask(); })));
    }
    if (i.t === 'qr') {
      var o = opens(i), link = input(i, 'link', o[2]), help = el('span', { class: 'hint', text: o[4] });
      var test = el('a', { class: 'btn btn-ghost qr-test', target: '_blank', rel: 'noopener', text: 'Open the link to test it' });
      var showTest = function () { var ok = qrOk(i); test.hidden = !ok; if (ok) { test.href = qrLink(i); } };
      link.addEventListener('input', showTest); showTest();
      kids.push(group('What should it open?', el('div', { class: 'picks', role: 'group', 'aria-label': 'What should it open?' }, OPENS.map(function (k) {
        return el('button', { type: 'button', 'aria-pressed': k === o ? 'true' : 'false', text: k[1], onclick: function () {
          if (!i.label.trim() || OPENS.some(function (x) { return x[3] === i.label; })) { i.label = k[3]; }
          if (i.kind !== k[0] && (i.kind === 'ig' || k[0] === 'ig')) { i.link = ''; }
          i.kind = k[0]; commit(); renderPanel(true); ask();
        } });
      }))));
      var lf = group(i.kind === 'ig' ? 'Instagram name' : 'Link', link); lf.insertBefore(help, link); kids.push(lf);
      kids.push(el('div', { class: 'field' }, [test, el('span', { class: 'hint', style: 'margin:10px 0 0', text: 'The link is printed on your cups, so it can’t be changed later. Use one you’ll keep.' })]));
      kids.push(group('Words under it', input(i, 'label', 'Scan for our menu')));
      kids.push(group('Code colour', colours('Code colour', INKS.filter(function (c) { return !light(c[1]) && c[0] !== 'Orange'; }), i.color, function (c) { i.color = c; ask(); }), 'Dark colours scan best.'));
      var qb = group('Background colour', colours('Background colour', [CUPS[0], CUPS[1], CUPS[2], CUPS[3], CUPS[5], CUPS[6], CUPS[8]], i.bgc || '#FFFFFF', function (c) { i.bgc = c; ask(); })); qb.hidden = i.box === 'none';
      kids.push(group('Background', segs('Background', [['on', 'Coloured box'], ['none', 'No background']], i.box === 'none' ? 'none' : 'on', function (v) { i.box = v; qb.hidden = v === 'none'; ask(); })), qb);
    }
    if (i.t === 'social') {
      kids.push(group('Heading', input(i, 'head', 'Follow us')));
      kids.push(el('div', { class: 'row-2' }, NETS.map(function (n) { return iconField(i, n, group(n[1], input(i, n[0], n[2]))); })));
      kids.push(el('span', { class: 'hint', style: 'margin:-6px 0 18px', text: 'We print the name next to your account. If you’d rather have an icon, add your own, up to 1 MB each. Only use images you have permission to print.' }));
      var bgField = group('Box colour', colours('Box colour', CUPS.slice(0, 8).concat(CUPS.slice(9)), i.bgc, function (c) { i.bgc = c; ask(); })); bgField.hidden = i.style !== 'filled';
      kids.push(group('Box', segs('Box', [['outline', 'Outline'], ['filled', 'Filled'], ['plain', 'None']], i.style, function (v) { i.style = v; bgField.hidden = v !== 'filled'; setSize(i, i.s); keepOn(i); syncSliders(i); ask(); })));
      kids.push(group('Text colour', colours('Text colour', INKS, i.color, function (c) { i.color = c; ask(); })), bgField);
    }
    sizeN = el('span', { class: 'val' }); turnN = el('span', { class: 'val' });
    sizeS = el('input', { type: 'range', min: 0, max: 1000, 'aria-label': 'Size' }); turnS = el('input', { type: 'range', min: -180, max: 180, 'aria-label': 'Turn' });
    sizeS.addEventListener('input', function () { var r = range(i); i.s = r[0] + (r[1] - r[0]) * sizeS.value / 1000; keepOn(i); sizeN.textContent = 'About ' + mm(i) + 'mm wide'; ask(); commitSoon(); });
    turnS.addEventListener('input', function () { var a = +turnS.value; [-90, 0, 90].forEach(function (n) { if (Math.abs(a - n) < 4) { a = n; } }); i.r = a; keepOn(i); turnN.textContent = a + '°'; ask(); commitSoon(); });
    kids.push(el('div', { class: 'row-2' }, [el('div', { class: 'field' }, [el('span', { class: 'label' }, ['Size ', sizeN]), sizeS]), el('div', { class: 'field' }, [el('span', { class: 'label' }, ['Turn ', turnN]), turnS])]));
    kids.push(el('div', { class: 'acts' }, [
      S.items.length > 1 && el('button', { type: 'button', text: 'Bring to top', onclick: function () { S.items = S.items.filter(function (x) { return x !== i; }).concat(i); commit(); ask(); } }),
      el('button', { type: 'button', class: 'rm', text: 'Remove', onclick: function () { remove(i); } })
    ]));
    kids.forEach(function (k) { panel.appendChild(k); }); syncSliders(i);
    if (focus) { var first = panel.querySelector('textarea, input[type=text]'); if (first && matchMedia('(min-width: 1001px)').matches) { first.focus({ preventScroll: true }); } }
  }
  function renderList() {
    var box = $('items'); box.textContent = '';
    S.items.forEach(function (i) { box.appendChild(el('button', { type: 'button', 'aria-pressed': i.id === sel ? 'true' : 'false', onclick: function () { if (sel === i.id) { select(null); } else { select(i.id); face(i.u); } } }, [el('small', { text: i.t === 'image' || i.t === 'text' ? NAMES[i.t] : '' }), el('span', { text: nameOf(i) })])); });
    $('itemsWrap').hidden = !S.items.length; $('empty').hidden = !!S.items.length;
    $('imgCount').textContent = count('image') + ' of ' + MAX_IMAGES; $('addImage').disabled = count('image') >= MAX_IMAGES;
    $('addText').disabled = count('text') >= MAX_TEXT; $('addQr').disabled = !!count('qr'); $('addSocial').disabled = !!count('social');
  }

  // Things to sort out (stop = has to be fixed before ordering)
  function checks() {
    var out = [], d = dims();
    S.items.forEach(function (i) {
      var L = layout(i), half = L.w * d.H / d.C / 2, n = nameOf(i);
      if (i.t === 'text' && !i.text.trim()) { out.push([1, 'Your text is empty. Type something, or remove it.', i]); }
      if (i.t === 'qr' && !qrOk(i)) { out.push([1, i.link.trim() ? 'That QR code link doesn’t look right. Please check it.' : 'Your QR code needs a link.', i]); }
      if (i.t === 'qr' && !qrScans(i)) { out.push([2, 'Your QR code might not scan like this. Make the code darker, or put a lighter background behind it.', i]); }
      if (i.t === 'social' && !socialRows(i).length) { out.push([1, 'Add at least one social account, or remove the box.', i]); }
      if (i.t === 'image' && images[i.img]) { var rec = images[i.img], dpi = rec.px * (picture(rec, i.bg).width / rec.full) / (L.w * d.H / 25.4); if (dpi < 150) { out.push([0, n + ' may print blurry at this size. Make it smaller, or use a bigger file.', i]); } }
      if ((i.t === 'text' || i.t === 'social') && contrast(i.color, i.t === 'social' && i.style === 'filled' ? i.bgc : S.cup) < 1.8) { out.push([0, n + ' may be hard to read in that colour. Try a lighter or darker one.', i]); }
      if (Math.abs(near(i.u, 0)) < half - .002 && half < .45) { out.push([0, n + ' crosses the join at the side of the cup, so it may not line up perfectly.', i]); }
    });
    return out;
  }
  function renderChecks() {
    var box = $('checks'), list = checks().filter(function (c) { return c[0] !== 1 || tried; }); box.textContent = ''; box.hidden = !list.length;
    list.forEach(function (c) { box.appendChild(el('li', { class: c[0] ? 'stop' : '' }, [c[1] + ' ', el('button', { type: 'button', class: 'link', text: 'Show me', onclick: function () { select(c[2].id); face(c[2].u); panel.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' }); } })])); });
  }
  var tried = false;

  // =====================================================================  Cup size, colour and price
  var cupColours = colours('Cup colour', CUPS, S.cup, function (c) { S.cup = c; ask(); }); $('cupColours').appendChild(cupColours);
  function syncCup() { cupColours.mark(S.cup); document.querySelectorAll('[name=dsize]').forEach(function (r) { r.checked = r.value === S.size; }); if (cup3d) { cup3d.setSize(S.size); cup3d.lid = S.lid || ''; } $('lids').checked = !!S.lid; $('dLidPick').hidden = !S.lid; document.querySelectorAll('[name=dlid]').forEach(function (r) { r.checked = r.value === (S.lid || 'white'); }); price(); }
  document.querySelectorAll('[name=dsize]').forEach(function (r) { r.addEventListener('change', function () { S.size = r.value; S.items.forEach(function (i) { setSize(i, i.s); keepOn(i); }); syncCup(); renderPanel(); commit(); ask(); }); });
  function price() {
    var q = +$('qty').value, lids = !!S.lid, p = BC.priceFor(S.size, q, 'first'), l = BC.LIDS_PER_1000[S.size] * q / 1000;
    [].forEach.call($('qty').options, function (o) { o.textContent = (+o.value).toLocaleString('en-GB') + ' cups, ' + BC.money(BC.priceFor(S.size, +o.value, 'first')); });
    $('lidText').textContent = '+ ' + BC.money(l); $('dTotal').textContent = BC.money(p + (lids ? l : 0));
    $('dNote').textContent = 'New design price. Delivery and your proof are included.' + (BC.modeFor(q) === 'pay' ? '' : ' Nothing to pay now, we’ll email an invoice.');
  }
  $('qty').onchange = price;
  function setLid(v) { S.lid = v; syncCup(); commit(); ask(false); }
  $('lids').onchange = function () { setLid($('lids').checked ? 'white' : ''); };
  document.querySelectorAll('[name=dlid]').forEach(function (r) { r.addEventListener('change', function () { setLid(r.value); }); });

  // =====================================================================  Saving on this device
  var saveT = 0;
  function used() { var o = {}; past.concat(future, snap()).forEach(function (s) { JSON.parse(s).items.forEach(function (i) { imgIds(i).forEach(function (d) { if (images[d]) { o[d] = { name: images[d].name, type: images[d].type, blob: images[d].blob }; } }); }); }); return o; }
  function save() { clearTimeout(saveT); saveT = setTimeout(function () { BCStore.set('draft', { v: 1, design: JSON.parse(snap()), images: used() }).then(function () { $('saved').textContent = S.items.length ? 'Saved on this device' : ''; }, function () { $('saved').textContent = ''; }); }, 400); }
  function load(rec) {
    var ids = Object.keys(rec.images || {});
    return Promise.all(ids.map(function (id) { var r = rec.images[id]; images[id] = { name: r.name, type: r.type, blob: r.blob }; return prepareImage(images[id]).catch(function () { delete images[id]; }); })).then(function () {
      S = rec.design; S.items = S.items.filter(function (i) { return i.t !== 'image' || images[i.img]; });
      S.items.forEach(function (i) { nextId = Math.max(nextId, i.id + 1); });
      return Promise.all(S.items.filter(function (i) { return i.font; }).map(function (i) { return useFont(i.font); }));
    });
  }
  $('restart').onclick = function () { $('restartAsk').hidden = false; $('restartYes').focus(); };
  $('restartNo').onclick = function () { $('restartAsk').hidden = true; $('restart').focus(); };
  $('restartYes').onclick = function () { $('restartAsk').hidden = true; S.items = []; sel = null; commit(); renderPanel(); face(.25); ask(); };

  // =====================================================================  Finishing
  function toBlob(c, type, q) { return new Promise(function (ok, no) { c.toBlob(function (b) { if (b) { ok(b); } else { no(new Error('blob')); } }, type, q); }); }
  function sheet() {                       // front and back, side by side
    var W = 1800, H = 1050, c = canvasOf(W, H), g = c.getContext('2d'), bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#FFE9CF'); bg.addColorStop(1, '#FFD9BE'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    paint(art, 2048);
    if (cup3d) { cup3d.setArt(art); var soft = function (c) {      // fade each picture's side edges so the shadows don't end in a hard line
        var k = c.getContext('2d'), f = k.createLinearGradient(0, 0, 1000, 0); f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(.08, '#000'); f.addColorStop(.86, '#000'); f.addColorStop(1, 'rgba(0,0,0,0)');
        k.globalCompositeOperation = 'destination-in'; k.fillStyle = f; k.fillRect(0, 0, 1000, H); return c;
      };
      g.drawImage(soft(cup3d.picture(1000, H, 0)), -40, 0); g.drawImage(soft(cup3d.picture(1000, H, -Math.PI)), 840, 0); }
    else { g.drawImage(art, 60, 240, W - 120, (W - 120) * art.height / art.width); }
    return c;
  }
  function details() {
    var d = dims(), side = function (u) { var n = Math.round(wrap(u - .25) * 360); return n === 0 ? 'centre of the front' : n === 180 ? 'centre of the back' : n + '° round from the front'; };
    return ['Cup: ' + S.size + ', colour ' + S.cup + ', ' + (S.lid ? S.lid + ' lid' : 'no lids')].concat(S.items.map(function (i) {
      var base = ' (' + mm(i) + 'mm wide, ' + side(i.u) + (i.r ? ', turned ' + i.r + '°' : '') + ')';
      if (i.t === 'image') { return 'Image: ' + nameOf(i) + (i.bg !== 'keep' && images[i.img].flat ? ', background removed' : '') + base; }
      if (i.t === 'text') { return 'Text: “' + i.text.trim().replace(/\n/g, ' / ') + '”, ' + i.font + ', ' + i.color + base; }
      if (i.t === 'qr') { return 'QR code: ' + qrLink(i) + (i.label ? ', “' + i.label + '”' : '') + ', ' + (i.color || '#161413') + (i.box === 'none' ? ' with no background' : ' on ' + qrBack(i)) + base; }
      return 'Socials: ' + (i.head ? '“' + i.head + '” ' : '') + socialRows(i).map(function (r) { return r[0] + ' ' + r[1] + (i.icons && i.icons[r[2]] ? ' (own icon)' : ''); }).join(', ') + ', ' + i.color + base;
    })).join('\n');
  }
  function pack() {
    return document.fonts.ready.then(function () {
      var flat = document.createElement('canvas'); paint(flat, Math.round(dims().C / 25.4 * 400));      // 400 dots per inch
      return Promise.all([toBlob(sheet(), 'image/jpeg', .9), toBlob(flat, 'image/png')]);
    }).then(function (b) {
      cache = {}; ask();
      var seen = {}, files = [{ name: 'Cup picture.jpg', type: 'image/jpeg', blob: b[0] }, { name: 'Flat print.png', type: 'image/png', blob: b[1] }];
      S.items.forEach(function (i) { if (i.t === 'image' && !seen[i.img]) { seen[i.img] = 1; var r = images[i.img]; files.push({ name: r.name, type: r.type || 'application/octet-stream', blob: r.blob }); } });
      S.items.forEach(function (i) { NETS.forEach(function (n) { var own = i.t === 'social' && (i[n[0]] || '').trim() && i.icons && i.icons[n[0]], r = own && images[own.img]; if (r) { files.push({ name: n[1] + ' icon ' + r.name, type: r.type || 'application/octet-stream', blob: r.blob }); } }); });
      return { size: S.size, files: files, text: details() };
    });
  }
  function ready() {
    tried = true; renderChecks(); var stop = checks().filter(function (c) { return c[0]; }), e = $('dError'); e.hidden = true;
    if (!S.items.length) { e.textContent = 'Your cup is blank. Add a logo or some text first.'; e.hidden = false; return false; }
    if (stop.length) { select(stop[0][2].id); face(stop[0][2].u); e.textContent = stop[0][1]; e.hidden = false; return false; }
    return true;
  }
  function busy(b, on, label) { if (on) { b.dataset.t = b.textContent; b.textContent = label; } else if (b.dataset.t) { b.textContent = b.dataset.t; } b.disabled = on; }
  $('orderBtn').onclick = function () {
    if (!ready()) { return; }
    var b = $('orderBtn'); busy(b, true, 'Getting your design ready…');
    pack().then(function (p) { return BCStore.set('order', p); }).then(function () {
      location.href = 'checkout.html?size=' + S.size + '&qty=' + $('qty').value + '&type=first' + (S.lid ? '&lids=1&lidcolour=' + S.lid : '') + '&design=1';
    }).catch(function () { busy(b, false); $('dError').textContent = 'Your browser wouldn’t let us save the design for checkout. Try a normal window instead of a private one, or send it to us below.'; $('dError').hidden = false; openSend(); });
  };
  $('picBtn').onclick = function () { cache = {}; toBlob(sheet(), 'image/jpeg', .92).then(function (b) { var a = el('a', { href: URL.createObjectURL(b), download: 'My Brewcraft cup.jpg' }); document.body.appendChild(a); a.click(); a.remove(); ask(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000); }); };

  function openSend() { $('sendForm').hidden = false; $('sendOpen').setAttribute('aria-expanded', 'true'); }
  $('sendOpen').onclick = function () { var f = $('sendForm'); f.hidden = !f.hidden; this.setAttribute('aria-expanded', f.hidden ? 'false' : 'true'); if (!f.hidden) { $('sName').focus({ preventScroll: true }); f.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' }); } };
  function readFile(f) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok({ name: f.name, type: f.type, data: String(r.result).split(',')[1] || '' }); }; r.onerror = no; r.readAsDataURL(f.blob); }); }
  var sendRef = null;
  function makeRef() { var c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', o = 'BC-', b = new Uint32Array(6); crypto.getRandomValues(b); for (var i = 0; i < 6; i++) { o += c[b[i] % c.length]; } return o; }
  $('sendForm').addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.currentTarget, st = $('sendStatus'), b = $('sendBtn');
    if (f.elements._honey.value) { return; }
    if (!f.checkValidity()) { f.reportValidity(); return; }
    if (!ready()) { $('dError').scrollIntoView({ block: 'center' }); return; }
    st.hidden = true; busy(b, true, 'Sending…'); sendRef = sendRef || makeRef();
    pack().then(function (p) { return Promise.all(p.files.map(readFile)).then(function (files) {
      return fetch(ORDER_URL, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({
        kind: 'design', ref: sendRef, name: f.elements.name.value.trim(), business: f.elements.business.value.trim(), email: f.elements.email.value.trim(), notes: f.elements.notes.value.trim(), design: p.text, files: files }) });
    }); }).then(function (r) { return r.json(); }).then(function (o) {
      if (!o.ok || (o.files === undefined && !o.repeat)) { throw new Error('not sent'); }
      sendRef = null; f.hidden = true; $('sendOpen').hidden = true; $('sendDone').hidden = false; $('sendDone').focus();
    }).catch(function () { st.textContent = 'Sorry, that didn’t send. Please try again, or save the picture and email it to hello@brewcraft.uk.'; st.hidden = false; }).then(function () { busy(b, false); });
  });

  // =====================================================================  Start
  $('vFront').onclick = function () { setView('cup'); face(.25); }; $('vBack').onclick = function () { setView('cup'); face(.75); };
  $('vFlat').onclick = function () { setView(view === 'flat' ? 'cup' : 'flat'); };
  if (!cup3d) { $('vFront').hidden = $('vBack').hidden = true; }
  var q = new URLSearchParams(location.search);
  function start() {
    if (['8oz', '12oz'].indexOf(q.get('size')) !== -1 && !S.items.length) { S.size = q.get('size'); }
    if (q.get('qty') && [].some.call($('qty').options, function (o) { return o.value === q.get('qty'); })) { $('qty').value = q.get('qty'); }
    if (q.get('lids') === '1') { S.lid = q.get('lidcolour') === 'black' ? 'black' : 'white'; }
    syncCup(); past = [snap()]; after(); setView('cup'); renderPanel(); resize(); ask();
    if ('ResizeObserver' in window) { new ResizeObserver(resize).observe(stage); } else { window.addEventListener('resize', resize); }
    document.documentElement.classList.add('d-ready');
    Promise.all(['Bricolage Grotesque', 'DM Sans'].map(useFont)).then(function () { ask(); });
  }
  BCStore.get('draft').then(function (rec) { if (rec && rec.design) { return load(rec); } }).catch(function () {}).then(start);
  window.BCDesigner = { state: function () { return S; }, cup: cup3d, screen: toScreen, pack: pack };   // used by our tests
})();
