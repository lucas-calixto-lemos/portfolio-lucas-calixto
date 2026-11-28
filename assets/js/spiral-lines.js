// Espiral em linhas: a foto em "longa exposição girando" é traduzida em centenas de
// círculos finos de verdade (desenhados no shader com borda suave, não uma imagem esticada).
// Cada linha acende, apaga e engrossa conforme a luz da foto ao longo do seu ângulo,
// formando arcos. As linhas são agrupadas em camadas de profundidade: o scroll leva a
// câmera para dentro, as camadas próximas abrem mais rápido (paralaxe), e cada linha
// gira um pouco no seu próprio ritmo, deslizando sobre as vizinhas.
//
// A versão com a imagem continua em spiral.js (abra com ?modo=imagem).
// Depuração: ?p=0.5 fixa o progresso do scroll (0..1).

const CONFIG = {
  layers: 64,        // camadas de profundidade
  growth: 1.052,     // razão de profundidade entre camadas consecutivas
  linesPerLayer: 4,  // linhas por camada (total = layers × linesPerLayer)
  overlap: 3,        // quantas faixas vizinhas cada camada ocupa: as linhas se intercalam
  outer: 1.8,        // raio externo da primeira camada (1 = canto da tela)
  endGap: 0.5,
  zoomEnd: 1,        // fração do scroll em que a câmera chega ao zoom máximo (1 = só no fim da página)
  zoomMax: 0.967,    // até onde a câmera entra (1 = encosta na última camada; 0.967 = enquadramento de referência)
  centerEndX: 0.3,   // posição horizontal final do centro escuro (0 = borda esquerda, 0.5 = meio)
  smoothing: 4.2,    // rapidez com que a câmera segue o scroll (maior = mais imediato)
  endSmoothing: 2.2, // a mesma rapidez no trecho final (menor = chegada mais macia)
  spin: 0.03,        // giro de cada camada ao longo do scroll, em voltas
  lineSpin: 0.012,   // giro extra e individual de cada linha, em voltas
  drift: 0.0005,     // giro lento contínuo, em voltas por segundo
  shift: 0.018,      // deslocamento dos centros das camadas (faz as linhas se cruzarem)
  look: 0.05,        // paralaxe do mouse: quanto a câmera se desloca de lado (unidades do mundo)
  lookSmoothing: 2.2, // resposta do mouse (menor = mais lento e macio)
  endDark: 3.0,
  width: 0.6,        // espessura mínima da linha, em pixels
  widthGain: 0.8,    // espessura extra nas partes mais claras
  gain: 2.2,         // exposição (as linhas somam luz)
  grain: 0.03,
  arriveAt: 0.985,   // fração do scroll (já suavizada) que conta como zoom máximo: o nome aparece
  leaveAt: 0.9,      // ao voltar abaixo disto, o nome some
};

const canvas = document.querySelector(".spiral");
const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });

const params = new URLSearchParams(location.search);
const fixedP = params.has("p") ? Math.min(1, Math.max(0, parseFloat(params.get("p")))) : null;

if (!gl) {
  document.documentElement.classList.add("no-webgl");
} else {
  start();
}

function start() {
  const N = CONFIG.layers;
  const f = (x) => x.toFixed(4);

  const vs = `#version 300 es
  in vec2 aPos;
  void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const fs = `#version 300 es
  precision highp float;
  #define N ${N}
  #define LINES ${CONFIG.linesPerLayer}.0
  uniform sampler2D uTex;
  uniform vec2 uRes;
  uniform float uFade;
  uniform float uSpin;
  uniform vec4 uA[N];   // xy: centro da camada na tela, z: giro (voltas), w: distância à câmera
  uniform vec4 uB[N];   // x: profundidade em repouso, y: brilho
  out vec4 outColor;

  float hash(vec2 p) {
    p = fract(p * vec2(443.897, 441.423));
    p += dot(p, p.yx + 19.19);
    return fract((p.x + p.y) * p.x);
  }

  void main() {
    float halfDiag = 0.5 * length(uRes);
    vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / halfDiag;   // raio 1 = canto da tela
    float px = 1.0 / halfDiag;
    float light = 0.0;

    for (int k = 0; k < N; k++) {
      vec4 a = uA[k];
      if (a.w <= 0.0) continue;
      vec4 b = uB[k];

      vec2 q = p - a.xy;
      float rq = length(q);
      float scale = b.x / a.w;            // repouso -> tela
      float r0 = rq / scale;              // raio deste pixel no espaço da camada
      float lo = 1.0 / b.x;               // faixa de raios que a camada ocupa
      float hi = k == 0 ? ${f(CONFIG.outer)} : lo * ${f(Math.pow(CONFIG.growth, CONFIG.overlap))};
      if (r0 < lo || r0 >= hi) continue;

      // linha mais próxima dentro da faixa
      float gap = (hi - lo) / LINES;
      float j = clamp(floor((r0 - lo) / gap), 0.0, LINES - 1.0);
      float rho = lo + (j + 0.5) * gap;
      float distPx = abs(r0 - rho) * scale / px;
      float spacingPx = gap * scale / px;

      // cada linha tem seu próprio giro e brilho
      vec2 id = vec2(float(k), j);
      float h1 = hash(id + 0.17), h2 = hash(id + 3.71), h3 = hash(id + 9.13);
      float rot = a.z + (h1 - 0.5) * 0.02 + uSpin * (h2 - 0.5) * ${f(CONFIG.lineSpin * 2)};

      float th = atan(q.y, q.x);
      float texelsPerPx = 2048.0 * px / max(rq, px) * 0.15915494;
      float lod = log2(max(texelsPerPx, 1.0)) + 1.0;
      float v = textureLod(uTex, vec2(th * 0.15915494 + rot, sqrt(rho)), lod).r;

      // a luz da foto vira arcos: apaga no escuro, acende e engrossa no claro
      float arc = smoothstep(0.10, 0.42, v) * pow(v, 0.8) * (0.55 + 0.9 * h3);
      float w = ${f(CONFIG.width)} + ${f(CONFIG.widthGain)} * v;
      float line = 1.0 - smoothstep(w * 0.5 - 0.5, w * 0.5 + 0.5, distPx);
      // linhas mais finas que um pixel viram média (evita cintilação no centro)
      float avg = min(1.0, w / max(spacingPx, 0.001));
      line = mix(avg, line, smoothstep(1.5, 3.5, spacingPx));

      light += line * arc * b.y;
    }

    float col = 1.0 - exp(-light * ${f(CONFIG.gain)});
    float r = length(p);
    col *= 1.0 - 0.25 * smoothstep(0.55, 1.05, r);
    col += (hash(gl_FragCoord.xy) - 0.5) * ${f(CONFIG.grain)} * min(1.0, col * 5.0);
    col *= uFade;
    outColor = vec4(vec3(clamp(col, 0.0, 1.0)), 1.0);
  }`;

  const prog = link(vs, fs);
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const U = {};
  for (const n of ["uTex", "uRes", "uFade", "uSpin", "uA", "uB"]) U[n] = gl.getUniformLocation(prog, n);

  // --- camadas ---
  const rand = mulberry32(11);
  const layers = [];
  let z = 1.0;
  for (let k = 0; k < N; k++) {
    layers.push({
      z,
      phase: rand(),
      spin: (rand() - 0.35) * 2,
      offAng: rand() * Math.PI * 2,
      offTurn: (rand() - 0.5) * 0.8,
      offAmt: 0.35 + 0.65 * rand(),
      bright: 0.86 + 0.24 * rand(),
    });
    z *= CONFIG.growth;
  }
  const zLast = layers[N - 1].z;
  const camEnd = zLast - CONFIG.endGap;
  const A = new Float32Array(N * 4);
  const B = new Float32Array(N * 4);

  // --- textura (a mesma foto polar da versão com imagem) ---
  const tex = gl.createTexture();
  let ready = false, readyAt = 0;
  const img = new Image();
  img.onload = () => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(U.uTex, 0);
    ready = true;
    readyAt = performance.now();
  };
  img.src = "assets/img/spiral-polar.webp";

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform2f(U.uRes, w, h);
  }
  addEventListener("resize", resize);
  resize();

  const scrollTarget = () => {
    if (fixedP !== null) return fixedP;
    const max = document.documentElement.scrollHeight - innerHeight;
    return max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
  };
  let prog01 = scrollTarget();
  // mouse: -1..1 a partir do centro da tela (y para cima, como no shader)
  const mouse = { x: 0, y: 0 }, look = { x: 0, y: 0 };
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = 1 - (e.clientY / innerHeight) * 2;
  });
  document.addEventListener("mouseleave", () => { mouse.x = 0; mouse.y = 0; });
  let last = performance.now();

  // avisa a página quando a câmera chega ao zoom máximo ("spiral:arrive") e quando sai ("spiral:leave")
  let arrived = false;
  function updateArrival() {
    if (!arrived && ready && prog01 >= CONFIG.arriveAt) {
      arrived = true;
      dispatchEvent(new CustomEvent("spiral:arrive"));
    } else if (arrived && prog01 < CONFIG.leaveAt) {
      arrived = false;
      dispatchEvent(new CustomEvent("spiral:leave"));
    }
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const target = scrollTarget();
    // no trecho final a câmera segue o scroll com mais atraso, amortecendo a chegada
    const rate = CONFIG.smoothing + (CONFIG.endSmoothing - CONFIG.smoothing) * smooth(Math.min(1, Math.max(0, (prog01 - 0.7) / 0.3)));
    prog01 += (target - prog01) * (1 - Math.exp(-dt * rate));
    if (Math.abs(target - prog01) < 1e-5) prog01 = target;

    const s = Math.min(1, prog01 / CONFIG.zoomEnd); // 0..1 do percurso
    // o zoom começa no ritmo normal e vai freando até pousar no máximo, sem tranco no fim
    const t = landing(s) * CONFIG.zoomMax;
    const cam = Math.pow(1 + camEnd, t) - 1;

    // o centro escuro começa no meio e desliza só na horizontal para a esquerda,
    // com aceleração e frenagem suaves (unidades do shader: raio 1 = canto da tela)
    const aspect = innerWidth / innerHeight;
    const unitsPerWidth = aspect / (0.5 * Math.hypot(aspect, 1));
    const panX = (CONFIG.centerEndX - 0.5) * unitsPerWidth * smoother(s);
    updateArrival();
    const time = now / 1000;
    const kl = 1 - Math.exp(-dt * CONFIG.lookSmoothing);
    look.x += (mouse.x - look.x) * kl;
    look.y += (mouse.y - look.y) * kl;

    for (let k = 0; k < N; k++) {
      const L = layers[k];
      const d = L.z - cam;
      const o = k * 4;
      B[o] = L.z;
      B[o + 1] = L.bright * (1 - Math.exp(-(zLast - L.z + 0.6) / CONFIG.endDark));
      if (d <= 0.02) { A[o + 3] = -1; continue; }
      const ang = L.offAng + t * L.offTurn * Math.PI * 2;
      const off = CONFIG.shift * L.offAmt / d;
      // a câmera desliza de lado com o mouse: camadas próximas (d pequeno) se movem mais
      A[o] = Math.cos(ang) * off - look.x * CONFIG.look / d + panX;
      A[o + 1] = Math.sin(ang) * off - look.y * CONFIG.look / d;
      A[o + 2] = L.phase * 0.012 + t * CONFIG.spin * L.spin + time * CONFIG.drift * (L.spin - 0.3);
      A[o + 3] = d;
    }
    gl.uniform4fv(U.uA, A);
    gl.uniform4fv(U.uB, B);
    gl.uniform1f(U.uSpin, t);
    const fade = !ready ? 0 : fixedP !== null ? 1 : smooth(Math.min(1, (now - readyAt) / 1800));
    gl.uniform1f(U.uFade, fade);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  function link(vsSrc, fsSrc) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vsSrc], [gl.FRAGMENT_SHADER, fsSrc]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
}

function smooth(x) { return x * x * (3 - 2 * x); }
function smoother(x) { return x * x * x * (x * (6 * x - 15) + 10); }
// começa com velocidade normal e pousa no 1 com velocidade e desaceleração zero (velocidade = (1-x)²(1+8x))
function landing(x) { return x + 3 * x * x - 5 * x * x * x + 2 * x * x * x * x; }

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
