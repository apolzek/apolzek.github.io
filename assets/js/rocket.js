// Foguete em pixel art no fundo, na margem ao lado do conteúdo: desce de ré com
// o motor aceso, pousa numa balsa, descansa e decola de novo, trocando de lado
// a cada volta. Tudo é desenhado numa faixa de baixa resolução ampliada sem
// suavização. Com "reduzir movimento", fica parado na balsa.
(function () {
  "use strict";

  var canvas = document.getElementById("rocket");
  var ctx = canvas && canvas.getContext("2d");
  if (!ctx) return;

  var W = 64;                 // largura da faixa, em pixels do desenho
  var DECK = 9;               // altura do convés acima do fim da tela
  var SHIP = 46;              // altura do foguete
  // fim de cada fase, em segundos
  var PAD_IN = 1.5, LAND = 8.5, REST = 12.5, IGNITE = 13.7, LAUNCH = 19.5, PAD_OUT = 21, CYCLE = 29;

  var H = 0, side = 1, t = 0, last = 0, acc = 0, puffs = [];
  var still = window.matchMedia("(prefers-reduced-motion: reduce)");

  function rect(c, color, x, y, w, h) { c.fillStyle = color; c.fillRect(x, y, w, h); }

  // Desenha com a base do motor em (cx, y). `ink` pinta tudo de uma cor só.
  function paint(c, cx, y, legs, ink) {
    var p = function (color, x, top, w, h) { rect(c, ink || color, cx + x, y - top, w, h); };
    // bico
    p("#ff5a4f", 0, 46, 1, 2);
    p("#ff5a4f", -1, 44, 3, 2);
    p("#e23c3c", -2, 42, 5, 3);
    // corpo cilíndrico: luz à esquerda, sombra à direita
    p("#e4e6ea", -3, 39, 7, 35);
    p("#ffffff", -2, 39, 2, 35);
    p("#a3a9b8", 2, 39, 1, 35);
    p("#777e92", 3, 39, 1, 35);
    // escotilha
    p("#2a3150", -1, 36, 3, 5);
    p("#2a3150", -2, 35, 5, 3);
    p("#5fe3ff", -1, 35, 3, 3);
    p("#ffffff", -1, 35, 1, 1);
    // interestágio preto e faixas retrô
    p("#1c2136", -3, 28, 7, 4);
    p("#f7b23b", -3, 23, 7, 1);
    p("#f0743a", -3, 22, 7, 1);
    p("#d93d4a", -3, 21, 7, 1);
    // aletas e motor
    p("#d93d4a", -5, 12, 2, 8); p("#d93d4a", -7, 8, 2, 6);
    p("#8f2438", 4, 12, 2, 8); p("#8f2438", 6, 8, 2, 6);
    p("#4a5068", -2, 4, 5, 2);
    p("#30364c", -3, 2, 7, 1);
    if (legs) {
      // aletas de grade e pernas abertas
      p("#8b92a6", -6, 27, 3, 2); p("#8b92a6", 4, 27, 3, 2);
      for (var i = 0; i < 6; i++) {
        p("#c3c8d4", -4 - i, 6 - i, 1, 2);
        p("#8b92a6", 4 + i, 6 - i, 1, 2);
      }
      p("#c3c8d4", -11, 1, 3, 1); p("#8b92a6", 9, 1, 3, 1);
    }
  }

  // Contorno escuro de 1 pixel: mantém o foguete legível em tema claro.
  function sprite(legs) {
    var c = document.createElement("canvas");
    c.width = 27; c.height = SHIP + 2;
    var g = c.getContext("2d");
    [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(function (d) { paint(g, 13 + d[0], SHIP + 1 + d[1], legs, "#0b0e1c"); });
    paint(g, 13, SHIP + 1, legs);
    return c;
  }
  var folded = sprite(false), open = sprite(true);

  function flame(cx, y, power) {
    var beat = Math.floor(t * 14) % 3;
    var len = Math.round(power * (13 + [0, 4, 2][beat]));
    [["#d93d4a", 5, 1], ["#f0743a", 5, 0.78], ["#ffd75e", 3, 0.6], ["#ffffff", 1, 0.38]].forEach(function (layer) {
      var n = Math.round(len * layer[2]);
      for (var i = 0; i < n; i++) {
        var w = layer[1] - 2 * Math.floor(i / n * (layer[1] + 1) / 2);
        if (w > 0) rect(ctx, layer[0], cx - (w - 1) / 2, y + i, w, 1);
      }
    });
  }

  function pad(sink) {
    var y = H - DECK + Math.round(sink * (DECK + 4)), x = W / 2 - 22;
    rect(ctx, "#0b0e1c", x - 1, y - 1, 46, 5);
    for (var i = 0; i < 44; i++) rect(ctx, Math.floor(i / 4) % 2 ? "#23283c" : "#f7b23b", x + i, y, 1, 2);
    rect(ctx, "#8b92a6", x, y + 2, 44, 1);
    rect(ctx, "#4a5068", x + 2, y + 3, 40, 3);
    rect(ctx, "#30364c", x + 4, y + 6, 36, 3);
    var on = Math.floor(t * 2) % 2;
    rect(ctx, on ? "#ff5a4f" : "#5c2130", x + 1, y - 3, 1, 3);
    rect(ctx, on ? "#1f5a44" : "#5dffa8", x + 42, y - 3, 1, 3);
  }

  function smoke(dt, cx, amount) {
    if (Math.random() < amount * dt * 45) {
      var dir = Math.random() < 0.5 ? -1 : 1;
      puffs.push({ x: cx + dir * 3, y: H - DECK - 2, vx: dir * (7 + Math.random() * 15), vy: -1 - Math.random() * 5, age: 0, size: 2 + Math.floor(Math.random() * 3) });
    }
    puffs = puffs.filter(function (p) { return (p.age += dt) < 1.5; });
    puffs.forEach(function (p) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      var s = Math.max(1, Math.round(p.size * (1 - p.age / 2)));
      rect(ctx, p.age < 0.4 ? "#d5d8e0" : p.age < 0.9 ? "#9299ad" : "#5c637a", Math.round(p.x), Math.round(p.y), s, s);
    });
  }

  function draw(dt) {
    ctx.clearRect(0, 0, W, H);
    if (t > PAD_OUT) return;
    var cx = W / 2, ground = H - DECK - 1, travel = ground + 24, up = 0, power = 0, legs = true;

    if (t < LAND) {                                   // descida, freando
      var k = Math.max(0, (t - PAD_IN) / (LAND - PAD_IN));
      up = Math.pow(1 - k, 1.9) * travel;
      power = k < 0.12 ? 0 : 0.65 + 0.35 * k;
      cx += Math.round(Math.sin(k * 9) * 5 * (1 - k));
    } else if (t < REST) {                            // pousado
      up = 0;
    } else if (t < IGNITE) {                          // ignição
      power = (t - REST) / (IGNITE - REST);
    } else {                                          // subida, acelerando
      var a = Math.min(1, (t - IGNITE) / (LAUNCH - IGNITE));
      up = a * a * (travel + 24);
      power = 1.25;
      legs = a < 0.22;
    }

    pad(t < PAD_IN ? 1 - t / PAD_IN : t > LAUNCH ? (t - LAUNCH) / (PAD_OUT - LAUNCH) : 0);
    var y = ground - Math.round(up);
    if (power > 0) flame(cx, y - 1, power);
    ctx.drawImage(legs ? open : folded, cx - 13, y - SHIP - 1);
    smoke(dt, W / 2, power > 0 && up < 26 ? 1 : 0);
  }

  // Escala e posição: centro da margem livre; em tela estreita passa por trás.
  function layout() {
    var vw = document.documentElement.clientWidth, vh = window.innerHeight;
    var page = document.querySelector(".around");
    var gap = page ? page.getBoundingClientRect().left : 0;
    var scale = gap >= 420 ? 4 : gap >= 192 ? 3 : 2;
    H = Math.ceil(vh / scale);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    canvas.style.width = W * scale + "px";
    canvas.style.height = H * scale + "px";
    var center = Math.max(gap / 2, W * scale / 2);
    if (side > 0) center = vw - center;
    canvas.style.left = Math.round(center - W * scale / 2) + "px";
  }

  function tick(now) {
    if (still.matches) return;
    var dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    if (acc >= 1 / 31) {                              // ~30 quadros por segundo
      t += acc;
      if (t >= CYCLE) { t = 0; side = -side; puffs = []; layout(); }
      draw(acc);
      acc = 0;
    }
    requestAnimationFrame(tick);
  }

  function start() {
    layout();
    if (still.matches) { t = LAND + 0.1; puffs = []; draw(0); return; }
    last = performance.now();
    requestAnimationFrame(tick);
  }

  start();
  window.addEventListener("resize", function () { layout(); draw(0); });
  if (still.addEventListener) still.addEventListener("change", start);
})();
