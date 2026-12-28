// Fundo animado: céu estrelado em WebGL, atrás de toda a página. Estrelas que
// piscam e giram devagar em torno de um polo acima da tela, nebulosa discreta,
// e parallax no scroll. Inspirado no fundo de
// rysana.com/ftlc. A cor de base é a do tema ativo; em tema claro as estrelas
// viram tinta escura. Sem WebGL sobra o fundo liso de sempre.
(function () {
  "use strict";

  var canvas = document.getElementById("starfield");
  if (!canvas) return;
  var gl = canvas.getContext("webgl", { antialias: false, alpha: false });
  if (!gl) { canvas.hidden = true; return; }

  var VERT = "attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }";
  var FRAG = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH",
    "precision highp float;",
    "#else",
    "precision mediump float;",
    "#endif",
    "uniform vec2 uRes; uniform float uTime, uScroll, uPole, uLight;",
    "uniform vec3 uBg;",

    "vec3 rand3(vec2 p){",
    "  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));",
    "  q += dot(q, q.yxz + 33.33);",
    "  return fract((q.xxy + q.yzz) * q.zyx);",
    "}",
    "float noise(vec2 p){",
    "  vec2 i = floor(p), f = fract(p);",
    "  f *= f * (3.0 - 2.0 * f);",
    "  return mix(mix(rand3(i).x, rand3(i + vec2(1, 0)).x, f.x),",
    "             mix(rand3(i + vec2(0, 1)).x, rand3(i + vec2(1, 1)).x, f.x), f.y);",
    "}",
    // coordenadas do céu: giro lento em torno do polo, com parallax por camada
    "vec2 sky(vec2 p, float depth){",
    "  p -= vec2(-0.3, uPole + uScroll * depth);",
    "  float a = uTime * 0.002, c = cos(a), s = sin(a);",
    "  return mat2(c, s, -s, c) * p;",
    "}",

    "vec3 nebula(vec2 p){",
    "  float mask = smoothstep(0.35, 0.8, noise(p * 2.4 + 17.0));",
    "  float gas = noise(p * 3.0 + 41.0) * 0.6 + noise(p * 6.3 + 9.0) * 0.28 + noise(p * 13.0) * 0.12;",
    "  vec3 c = mix(vec3(0.20, 0.34, 0.78), vec3(0.68, 0.24, 0.54), noise(p * 1.5 + 70.0));",
    "  c = mix(c, vec3(0.12, 0.56, 0.56), smoothstep(0.55, 0.85, noise(p * 2.0 + 120.0)));",
    "  return c * gas * gas * mask * 0.5;",
    "}",

    "vec3 stars(vec2 p){",
    "  p *= 35.0;",
    "  vec2 cell = floor(p);",
    "  vec3 sum = vec3(0.0);",
    "  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {",
    "    vec2 id = cell + vec2(float(x), float(y));",
    "    vec3 r = rand3(id);",
    "    if (r.x > 0.22) continue;",             // ~22% das células têm estrela
    "    vec3 s = rand3(id + 191.7);",
    "    vec2 d = p - id - 0.5 - (r.yz - 0.5) * 0.86;",
    "    float dist = length(d);",
    "    if (dist > 0.25) continue;",
    "    float core = 0.0048 / max(dist, 0.0006);",
    "    float rays = max(0.0, 1.0 - abs(d.x * d.y) * 4800.0) * (0.5 + 0.5 * step(0.7, s.x));",
    "    float blink = 0.5 + 0.5 * sin(uTime * (1.1 + 1.3 * s.y) + s.z * 6.2832);",
    "    float power = (0.5 + 0.7 * s.x) * (0.22 + blink * blink * blink);",
    "    vec3 hue = mix(vec3(0.88, 0.93, 1.0), vec3(1.0, 0.95, 0.88), s.y);",
    "    sum += hue * (core + rays) * (1.0 - smoothstep(0.03, 0.25, dist)) * power;",
    "  }",
    "  return min(sum, vec3(1.0));",
    "}",

    "void main(){",
    "  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;",
    "  vec3 c = nebula(sky(p, 0.1)) + stars(sky(p, 0.2));",
    "  c = min(c, vec3(1.0));",
    "  vec3 night = uBg + c * (1.0 - uBg);",
    // em fundo claro, a intensidade escurece o papel em vez de clarear
    "  vec3 day = uBg * (1.0 - 0.6 * max(c.r, max(c.g, c.b)));",
    "  gl_FragColor = vec4(mix(night, day, uLight), 1.0);",
    "}"
  ].join("\n");

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("starfield:", gl.getShaderInfoLog(s));
    return s;
  }
  var prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.hidden = true; return; }
  gl.useProgram(prog);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var attr = gl.getAttribLocation(prog, "a");
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);

  var u = {};
  ["uRes", "uTime", "uScroll", "uPole", "uLight", "uBg"].forEach(function (n) {
    u[n] = gl.getUniformLocation(prog, n);
  });

  var still = window.matchMedia("(prefers-reduced-motion: reduce)");
  var time = 11, last = 0, frame = 0;

  // -------------------------------------------------------------- desenho
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    var w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    var h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(u.uRes, w, h);
    gl.uniform1f(u.uPole, 0.5 + 1200 / Math.max(1, canvas.clientHeight));
  }

  function readTheme() {
    var rgb = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3)
      .map(function (v) { return v / 255; });
    gl.uniform3fv(u.uBg, rgb);
    gl.uniform1f(u.uLight, 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 0.5 ? 1 : 0);
  }

  function draw() {
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uScroll, 0.75 * window.scrollY / Math.max(1, canvas.clientHeight));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function tick(now) {
    time += Math.min(0.1, (now - last) / 1000);
    last = now;
    draw();
    frame = requestAnimationFrame(tick);
  }

  // Parado com a aba oculta; quadro estático com "reduzir movimento".
  function start() {
    cancelAnimationFrame(frame);
    if (document.hidden) return;
    if (still.matches) { draw(); return; }
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  resize();
  readTheme();
  start();
  window.addEventListener("resize", function () { resize(); draw(); });
  window.addEventListener("scroll", function () { if (still.matches) draw(); }, { passive: true });
  document.addEventListener("visibilitychange", start);
  if (still.addEventListener) still.addEventListener("change", start);
  new MutationObserver(function () { readTheme(); draw(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  canvas.addEventListener("webglcontextlost", function () { cancelAnimationFrame(frame); canvas.hidden = true; });
})();
