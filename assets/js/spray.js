// Fundo: degradê de spray, estático, atrás de toda a página. Pontilhado fino
// de tinta com cores muito diluídas que se fundem sem borda entre elas. A cor
// de base é a do tema ativo. Só redesenha ao mudar o tamanho da janela ou o
// tema. Sem WebGL sobra o fundo liso de sempre.
(function () {
  "use strict";

  var canvas = document.getElementById("spray");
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
    "#define SPRAY 0.42",                      // força da tinta (0 a 1)
    "uniform vec2 uRes; uniform float uGrain, uLight; uniform vec3 uBg;",

    "vec3 rand3(vec2 p){",
    "  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));",
    "  q += dot(q, q.yxz + 33.33);",
    "  return fract((q.xxy + q.yzz) * q.zyx);",
    "}",
    // mancha larga e macia centrada em c (coordenadas de 0 a 1 na tela)
    "float blob(vec2 uv, vec2 c, float size){",
    "  vec2 d = (uv - c) / size;",
    "  return exp(-dot(d, d));",
    "}",

    "void main(){",
    "  vec2 uv = gl_FragCoord.xy / uRes;",
    // peso de cada cor; a média ponderada funde uma na outra aos poucos
    "  float blue = blob(uv, vec2(0.05, 0.80), 0.60) + 0.7 * blob(uv, vec2(0.75, 0.05), 0.55);",
    "  float red = 0.8 * blob(uv, vec2(1.00, 0.75), 0.55);",
    "  float amber = 0.6 * blob(uv, vec2(0.10, 0.00), 0.50);",
    "  float dust = 0.35;",
    "  vec3 ink = (blue * vec3(0.36, 0.46, 0.66) + red * vec3(0.76, 0.42, 0.36)",
    "            + amber * vec3(0.80, 0.66, 0.42) + dust * vec3(0.55, 0.56, 0.60))",
    "            / (blue + red + amber + dust);",
    "  float cover = 0.18 + 0.42 * min(1.0, blue + red + amber);",
    "  vec3 r = rand3(floor(gl_FragCoord.xy / uGrain) + 7.0);",
    "  float grain = smoothstep(1.0 - cover, 1.35 - cover, r.x) * (0.4 + 0.6 * r.y);",
    "  gl_FragColor = vec4(mix(uBg, ink, grain * SPRAY * mix(1.0, 0.85, uLight)), 1.0);",
    "}"
  ].join("\n");

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("spray:", gl.getShaderInfoLog(s));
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
  ["uRes", "uGrain", "uLight", "uBg"].forEach(function (n) { u[n] = gl.getUniformLocation(prog, n); });

  function draw() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    var h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(u.uRes, w, h);
    gl.uniform1f(u.uGrain, Math.max(1, Math.round(dpr)));
    var rgb = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3)
      .map(function (v) { return v / 255; });
    gl.uniform3fv(u.uBg, rgb);
    gl.uniform1f(u.uLight, 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 0.5 ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  draw();
  window.addEventListener("resize", draw);
  new MutationObserver(draw)
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  canvas.addEventListener("webglcontextlost", function () { canvas.hidden = true; });
})();
