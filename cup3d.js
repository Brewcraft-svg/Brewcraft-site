/* Brewcraft — draws the 3D cup used by the designer (WebGL2, no libraries).
   The printed area is one picture wrapped around the cup: u runs 0–1 around it (front = 0.25, back = 0.75, join = 0),
   y runs 0–1 from the top of the printed area to the bottom. */
(function () {
  'use strict';

  // Approximate cup shapes in millimetres. The printed wall runs from yBase up to yTop, just under the brim.
  var DIMS = {
    '8oz':  { h: 92,  rTop: 40, rBase: 28, yTop: 90.6,  yBase: 9 },
    '12oz': { h: 111, rTop: 45, rBase: 30, yTop: 109.6, yBase: 10 }
  };
  Object.keys(DIMS).forEach(function (k) {
    var d = DIMS[k];
    var at = function (y) { return d.rBase + (d.rTop - d.rBase) * y / d.h; };
    d.r1 = at(d.yTop) + 1.3;              // printed wall, top radius
    d.r0 = at(d.yBase) + 1.3;             // printed wall, bottom radius
    d.rMid = (d.r0 + d.r1) / 2;
    d.H = d.yTop - d.yBase;               // printed height
    d.C = 2 * Math.PI * d.rMid;           // distance around the middle
    d.body = at;
  });

  var VS = '#version 300 es\n' +
    'layout(location=0) in vec4 a; layout(location=1) in vec3 b;' +   // a: u, radius, y, v   b: normal r, normal y, material
    'uniform float yaw; uniform vec4 cam; uniform vec4 lens; out vec3 N; out vec3 P; out vec2 T; flat out int M;' +
    'void main(){ float f=(a.x-.25)*6.2831853+(b.z==4.?0.:yaw); vec3 p=vec3(a.y*sin(f),a.z,a.y*cos(f));' +
    ' N=vec3(b.x*sin(f),b.y,b.x*cos(f)); P=p; T=vec2(a.x,a.w); M=int(b.z);' +
    ' vec3 d=p-vec3(0.,cam.x+cam.y*sin(cam.z),cam.y*cos(cam.z));' +
    ' float yu=d.y*cos(cam.z)-d.z*sin(cam.z), z=-d.y*sin(cam.z)-d.z*cos(cam.z);' +
    ' gl_Position=vec4(d.x/(lens.x*lens.y),yu/lens.x,(lens.w+lens.z)/(lens.w-lens.z)*z-2.*lens.w*lens.z/(lens.w-lens.z),z); }';

  var FS = '#version 300 es\nprecision highp float;' +
    'in vec3 N; in vec3 P; in vec2 T; flat in int M; uniform sampler2D art; uniform vec4 dim; uniform vec3 eye; uniform vec3 lid; out vec4 o;' +
    'void main(){ vec3 n=normalize(N); vec3 L=normalize(vec3(-.55,.5,.8)); vec3 V=normalize(eye-P);' +
    ' if(M==4){ vec2 q=P.xz; float d=length(q);' +                                           // ground shadow
    '  float c=.5*exp(-max(d-dim.x*.93,0.)*.30)+.13*exp(-max(d-dim.x,0.)*.055);' +
    '  vec2 dir=normalize(vec2(.8,-.42)); float t=clamp(dot(q,dir)/dim.y,0.,1.); float r=mix(dim.x*.95,dim.z*.95,t);' +
    '  float s=length(q-dir*dim.y*t)-r; float w=mix(1.5,17.,t); float cs=(1.-smoothstep(-w,w,s))*mix(.24,.05,t);' +
    '  float al=clamp(max(c,cs)+min(c,cs)*.5,0.,.62); o=vec4(vec3(.24,.11,.05)*al,al); return; }' +
    ' float df=dot(n,L)*.5+.5; float sh=mix(.66,1.0,smoothstep(.1,.80,df)); vec3 c;' +
    ' if(M==0){ c=texture(art,T).rgb; sh*=mix(.74,1.,smoothstep(.0,.05,T.y)); sh*=mix(.95,1.,smoothstep(1.,.93,T.y));' +
    '  float j=min(T.x,1.-T.x); sh*=1.-.10*(1.-smoothstep(.0006,.0018,j)); }' +
    ' else if(M==1){ c=vec3(.985,.97,.945); sh=mix(sh,1.,.25); float g=dim.w-P.y; if(P.y<dim.w) sh*=mix(.72,1.,smoothstep(0.,4.5,g)); }' +
    ' else if(M==2){ c=vec3(.965,.915,.86); float a2=dot(n,normalize(vec3(-.5,0.,.6))); sh=mix(.80,1.,smoothstep(-.6,1.,a2))*mix(.86,1.,smoothstep(dim.y*.94,dim.y*1.05,P.y)); df=.9; }' +
    ' else if(M==5){ c=lid; sh=mix(.62,1.,smoothstep(.12,.85,df)); if(n.y>.9) sh=mix(sh,1.,.35);' +          // lid, with its sip hole and vent
    '  float a=(T.x-.25)*6.2831853; vec2 q=vec2(sin(a),cos(a))*T.y; if(n.y>.8&&P.y>dim.y){' +
    '   float e=length((q-vec2(0.,dim.z-13.5))/vec2(4.6,1.7)), v=length(q-vec2(0.,-dim.z*.35)); c=mix(c,vec3(.07,.05,.04),max(1.-smoothstep(.85,1.1,e),1.-smoothstep(.8,1.2,v))); } }' +
    ' else { float d=length(P.xz)/dim.z; vec3 mi=vec3(.80,.60,.43), br=vec3(.38,.20,.12);' +
    '  c=mix(mi,br,smoothstep(.45,1.0,d)); sh=.98-.22*smoothstep(-.2,1.,-P.x/dim.z*.6-P.z/dim.z*-.3); }' +
    ' vec3 h=normalize(L+V); float sp=pow(max(dot(n,h),0.),26.)*(M==1?.08:.02); if(M==2||M==3) sp=0.; if(M==5) sp=pow(max(dot(n,h),0.),18.)*.16;' +
    ' o=vec4(min(c*sh*mix(vec3(1.),vec3(1.,.965,.93),1.-smoothstep(.3,.9,df))+sp,1.),1.); }';

  var SEG = 128;
  function lathe(out, prof, mat, flip) {           // prof: [radius, y, v, nr, ny]
    for (var i = 0; i < prof.length - 1; i++) {
      for (var s = 0; s < SEG; s++) {
        var A = prof[i], B = prof[i + 1], u0 = s / SEG, u1 = (s + 1) / SEG;
        var q = [[A, u0], [B, u0], [B, u1], [A, u0], [B, u1], [A, u1]];
        if (flip) { q.reverse(); }
        q.forEach(function (v) { out.push(v[1], v[0][0], v[0][1], v[0][2], v[0][3], v[0][4], mat); });
      }
    }
  }
  function build(d) {
    var o = [], i, a, slope = (d.r1 - d.r0) / d.H, l = Math.hypot(1, slope), nr = 1 / l, ny = -slope / l;
    var row = []; for (i = 0; i <= 12; i++) { var v = i / 12; row.push([d.r1 + (d.r0 - d.r1) * v, d.yTop - d.H * v, v, nr, ny]); }
    lathe(o, row, 0);
    lathe(o, [[d.body(d.yTop) - .5, d.yTop, 0, 0, 1], [d.r1, d.yTop, 0, 0, 1]], 1);            // top lip of the outer wall
    lathe(o, [[d.r0, d.yBase, 0, 0, -1], [d.body(d.yBase) - .5, d.yBase, 0, 0, -1]], 1);       // bottom lip
    lathe(o, [[d.body(d.yBase + 1), d.yBase + 1, 0, nr, ny], [d.body(0), 0, 0, nr, ny]], 1);   // foot
    lathe(o, [[d.body(d.h - 1), d.h - 1, 0, nr, ny], [d.body(d.yTop - 2), d.yTop - 2, 0, nr, ny]], 1); // neck
    var rim = []; for (i = 0; i <= 14; i++) { a = i / 14 * Math.PI * 2; rim.push([d.rTop + 1.7 * Math.cos(a), d.h - .3 + 1.7 * Math.sin(a), 0, Math.cos(a), Math.sin(a)]); }
    lathe(o, rim, 1);
    var lv = d.h * .915, rl = d.body(lv) - .6;
    lathe(o, [[d.rTop - .8, d.h, 0, -nr, -ny], [rl, lv, 0, -nr, -ny]], 2);
    lathe(o, [[rl, lv, 0, 0, 1], [0, lv, 0, 0, 1]], 3);
    lathe(o, [[0, 0, 0, 0, 1], [d.rTop * 7, 0, 0, 0, 1]], 4);
    var base = o.length / 7;
    // Lid: same shape as our product photos. Drawn only when a lid is chosen.
    var r = d.rTop, h = d.h, pts = [[r + 1, h - 7.5, 0], [r + 3.4, h - 7.5, .7], [r + 3.6, h - 2, 1.2], [r + 2.4, h + .4, .8], [r + 2.4, h + 2.6, .9], [r - .6, h + 3.8, 1.2], [r - 3.4, h + 15.5, 2.2], [r - 7, h + 15.5, 1.6], [r - 8.8, h + 11.8, 1.6], [0, h + 11.2, 0]], line = [];
    pts.forEach(function (p, k) {
      if (!p[2]) { line.push([p[0], p[1]]); return; }
      var A = pts[k - 1], C = pts[k + 1], ua = Math.hypot(A[0] - p[0], A[1] - p[1]), uc = Math.hypot(C[0] - p[0], C[1] - p[1]), t0 = Math.min(p[2], ua * .49, uc * .49);
      var s0 = [p[0] + (A[0] - p[0]) / ua * t0, p[1] + (A[1] - p[1]) / ua * t0], s1 = [p[0] + (C[0] - p[0]) / uc * t0, p[1] + (C[1] - p[1]) / uc * t0];
      for (var j = 0; j <= 6; j++) { var t = j / 6; line.push([s0[0] * (1 - t) * (1 - t) + 2 * p[0] * t * (1 - t) + s1[0] * t * t, s0[1] * (1 - t) * (1 - t) + 2 * p[1] * t * (1 - t) + s1[1] * t * t]); }
    });
    for (i = 0; i < line.length - 1; i++) {        // one flat-lit strip per step, smoothed across the rounded corners
      var P0 = line[i], P1 = line[i + 1], nn = function (k) { var a1 = line[Math.max(0, k - 1)], b1 = line[Math.min(line.length - 1, k + 1)], x = b1[1] - a1[1], y = a1[0] - b1[0], m = Math.hypot(x, y) || 1; return [x / m, y / m]; };
      var long = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) > 2, f0 = [P1[1] - P0[1], P0[0] - P1[0]], fm = Math.hypot(f0[0], f0[1]) || 1; f0 = [f0[0] / fm, f0[1] / fm];
      var n0 = long ? f0 : nn(i), n1 = long ? f0 : nn(i + 1);
      lathe(o, [[P0[0], P0[1], P0[0], n0[0], n0[1]], [P1[0], P1[1], P1[0], n1[0], n1[1]]], 5);
    }
    return { data: new Float32Array(o), base: base };
  }

  window.CupDims = DIMS;
  window.Cup3D = function (canvas) {
    var gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) { return null; }
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { throw new Error(gl.getShaderInfoLog(s)); } return s; }
    var pr, U = {}, buf, count = 0, base = 0, tex, aniso;
    function init() {
      pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { throw new Error(gl.getProgramInfoLog(pr)); }
      gl.useProgram(pr);
      ['yaw', 'cam', 'lens', 'dim', 'eye', 'art', 'lid'].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
      buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      aniso = gl.getExtension('EXT_texture_filter_anisotropic');
      if (aniso) { gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);
    }
    init();

    var d, me, last = null, E = .285, TAN = .19, cam = { y: 0, D: 0 };
    function fit(w, h, small) {            // small = a short, phone-sized view: leave room for the buttons above and below
      var asp = w / h;
      cam.y = d.h * (small ? .53 : .52) + (me.lid ? 6 : 0);
      cam.D = Math.max(d.h * .5 * (small ? 1.55 : 1.42) * (me.lid ? 1.09 : 1) / TAN, (d.rTop + 2) * 1.36 / (TAN * asp)) + d.rTop * .4;
      return asp;
    }
    function isSmall() { return canvas.clientHeight < 460; }       // always judged by the size on screen, so the cup, taps and boxes agree
    function draw(w, h, small) {
      var asp = fit(w, h, small);
      gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(U.yaw, me.yaw); gl.uniform4f(U.cam, cam.y, cam.D, E, 0); gl.uniform4f(U.lens, TAN, asp, 20, 4000);
      gl.uniform4f(U.dim, d.rBase, d.h * .95, d.rTop, d.yBase); gl.uniform3f(U.eye, 0, cam.y + cam.D * Math.sin(E), cam.D * Math.cos(E));
      if (me.lid === 'black') { gl.uniform3f(U.lid, .135, .12, .115); } else { gl.uniform3f(U.lid, .985, .972, .95); }
      gl.drawArrays(gl.TRIANGLES, 0, me.lid ? count : base);
    }
    me = {
      yaw: 0,
      lid: '',                               // '', 'white' or 'black'
      setSize: function (size) { d = DIMS[size]; var g = build(d); count = g.data.length / 7; base = g.base; gl.bufferData(gl.ARRAY_BUFFER, g.data, gl.STATIC_DRAW); },
      setArt: function (c) { last = c; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); },
      resize: function (w, h) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } },
      render: function () { draw(canvas.width, canvas.height, isSmall()); },
      // (u, y) on the print -> position in CSS pixels
      project: function (u, y) {
        var w = canvas.clientWidth, h = canvas.clientHeight, asp = fit(w, h, isSmall());
        var f = (u - .25) * 2 * Math.PI + me.yaw, R = d.r1 + (d.r0 - d.r1) * y, Y = d.yTop - d.H * y;
        var x = R * Math.sin(f), zz = R * Math.cos(f), cy = cam.y + cam.D * Math.sin(E), cz = cam.D * Math.cos(E);
        var dy = Y - cy, dz = zz - cz, z = -dy * Math.sin(E) - dz * Math.cos(E), yu = dy * Math.cos(E) - dz * Math.sin(E);
        var toward = (0 - x) * Math.sin(f) + (cz - zz) * Math.cos(f);
        return { x: (x / (z * TAN * asp) * .5 + .5) * w, y: (.5 - yu / (z * TAN) * .5) * h, front: toward > 0 };
      },
      // position in CSS pixels -> (u, y) on the print. With loose=true it finds the nearest edge instead of missing.
      pick: function (px, py, loose) {
        var w = canvas.clientWidth, h = canvas.clientHeight, asp = fit(w, h, isSmall());
        var nx = (px / w * 2 - 1) * TAN * asp, nyy = (1 - py / h * 2) * TAN, S = Math.sin(E), C = Math.cos(E);
        var ox = 0, oy = cam.y + cam.D * S, oz = cam.D * C;
        var dx = nx, dy = nyy * C - S, dz = -nyy * S - C;
        var k = (d.r1 - d.r0) / d.H, r = d.r0 + (oy - d.yBase) * k;          // wall radius = r + dy*t*k
        var a = dx * dx + dz * dz - k * k * dy * dy, b = 2 * (ox * dx + oz * dz - r * k * dy), c = ox * ox + oz * oz - r * r;
        var q = b * b - 4 * a * c;
        if (q < 0) { if (!loose) { return null; } q = 0; }
        var t = (-b - Math.sqrt(q)) / (2 * a), Y = oy + dy * t, y = (d.yTop - Y) / d.H;
        if (!loose && (y < 0 || y > 1)) { return null; }
        var u = (Math.atan2(ox + dx * t, oz + dz * t) - me.yaw) / (2 * Math.PI) + .25;
        return { u: u - Math.floor(u), y: y };
      },
      // A still picture at any size, turned to a given angle
      picture: function (w, h, yaw) {
        var keep = [canvas.width, canvas.height, me.yaw], c = document.createElement('canvas');
        canvas.width = c.width = w; canvas.height = c.height = h; me.yaw = yaw;
        draw(w, h, false); c.getContext('2d').drawImage(canvas, 0, 0);
        canvas.width = keep[0]; canvas.height = keep[1]; me.yaw = keep[2]; me.render();
        return c;
      }
    };
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
    canvas.addEventListener('webglcontextrestored', function () { init(); if (d) { me.setSize(d === DIMS['8oz'] ? '8oz' : '12oz'); } if (last) { me.setArt(last); } me.render(); });
    return me;
  };
})();
