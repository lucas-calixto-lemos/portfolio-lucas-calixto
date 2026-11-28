// Espiral: uma pilha de anéis finos em profundidade, cada um recortado da mesma
// foto em "longa exposição girando" (assets/img/spiral-polar.webp, coordenadas polares).
// O scroll move a câmera para dentro da pilha; cada anel gira e se desloca um pouco
// no seu próprio ritmo, e as camadas próximas crescem mais rápido que as distantes (paralaxe).
// No fim do scroll a câmera passa da última camada e só resta o preto do centro.
//
// Depuração: ?p=0.5 fixa o progresso do scroll (0..1).

const CONFIG = {
  layers: 64,        // quantidade de anéis
  growth: 1.052,     // razão de profundidade entre anéis consecutivos (menor = anéis mais finos)
  endGap: 0.5,       // distância da câmera à última camada no fim do zoom
  zoomEnd: 0.9,      // fração do scroll em que o zoom termina (o resto é tela preta)
  smoothing: 4.2,    // resposta do scroll (maior = mais rápido, menor = mais "flutuante")
  spin: 0.03,        // giro máximo de cada anel ao longo do scroll, em voltas
  drift: 0.0005,    // giro lento contínuo, em voltas por segundo
  shift: 0.018,      // deslocamento dos centros dos anéis (unidades do mundo)
  endDark: 3.0,      // escurecimento perto do fundo do túnel (em profundidade)
  texZoom: 0.4,      // quanto a foto acompanha o zoom (0 = nada, 1 = físico)
  shadow: 0.45,      // força da sombra de um anel sobre o de trás
  exposure: 1.06,
  grain: 0.04,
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

  const vs = `#version 300 es
  in vec2 aPos;
  void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const fs = `#version 300 es
  precision highp float;
  #define N ${N}
  uniform sampler2D uTex;
  uniform vec2 uRes;
  uniform float uTime;
  uniform float uFade;
  uniform float uSpin;
  uniform vec4 uA[N];   // xy: centro do anel na tela, z: giro (voltas), w: distância à câmera
  uniform vec4 uB[N];   // x: profundidade em repouso, y: brilho, z: fase da ondulação, w: frequência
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

    float col = 0.0;
    float alpha = 0.0;
    float prevSd = -1.0;

    for (int k = 0; k < N; k++) {
      vec4 a = uA[k];
      if (a.w <= 0.0) continue;               // camada já ficou para trás
      vec4 b = uB[k];

      vec2 q = p - a.xy;
      float rq = length(q);
      float h = 1.0 / a.w;                    // raio do furo do anel na tela
      if (rq < h * 0.985 - px) { prevSd = rq - h; continue; }

      float th = atan(q.y, q.x);
      h *= 1.0 + 0.003 * sin(th * b.w + b.z + uSpin);
      float sd = rq - h;
      float cov = smoothstep(-px, px, sd);
      if (cov > 0.0) {
        // coordenada na textura: ângulo + giro, raio "em repouso" da camada
        // zoom parcial da textura: a geometria aproxima por inteiro, a foto só em parte,
        // para os rastros continuarem nítidos mesmo bem perto do centro
        float r0 = rq * pow(a.w / b.x, ${CONFIG.texZoom.toFixed(3)});
        float u = th * 0.15915494 + a.z;
        float texelsPerPx = 2048.0 * px / max(rq, px) * 0.15915494;
        float lod = log2(max(texelsPerPx, 1.0)) + 0.5;   // um pouco mais macio: evita cintilação
        float v = textureLod(uTex, vec2(u, sqrt(r0)), lod).r;

        // sombra projetada pela camada da frente e um filete de luz na borda
        float shadow = 1.0 - ${CONFIG.shadow.toFixed(3)} * exp(prevSd / (0.05 * h + 2.0 * px));
        float rim = 0.06 * exp(-sd / (1.5 * px));
        float c = (v * b.y * shadow + rim * b.y);
        col += (1.0 - alpha) * cov * c;
        alpha += (1.0 - alpha) * cov;
        if (alpha > 0.995) break;
      }
      prevSd = sd;
    }

    // o que sobra é o fundo do túnel: preto
    col *= ${CONFIG.exposure.toFixed(3)};
    float r = length(p);
    col *= 1.0 - 0.28 * smoothstep(0.55, 1.05, r);   // vinheta leve
    // grão de filme fixo (não muda a cada quadro, para não piscar), só onde há imagem: o preto do centro fica preto puro
    col += (hash(gl_FragCoord.xy) - 0.5) * ${CONFIG.grain.toFixed(3)} * min(1.0, col * 5.0);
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
  for (const n of ["uTex", "uRes", "uTime", "uFade", "uSpin", "uA", "uB"]) U[n] = gl.getUniformLocation(prog, n);

  // --- camadas: valores fixos por anel ---
  const rand = mulberry32(11);
  const layers = [];
  let z = 1.0;
  for (let k = 0; k < N; k++) {
    layers.push({
      z,
      phase: rand(),                         // ângulo de partida do giro
      spin: (rand() - 0.35) * 2,             // direção/força do giro (-0.7..1.3)
      offAng: rand() * Math.PI * 2,
      offTurn: (rand() - 0.5) * 0.8,         // quanto o deslocamento gira com o scroll
      offAmt: 0.35 + 0.65 * rand(),
      bright: 0.86 + 0.24 * rand(),
      wobPhase: rand() * Math.PI * 2,
      wobFreq: 2 + Math.floor(rand() * 4),
    });
    z *= CONFIG.growth;
  }
  const zLast = layers[N - 1].z;
  const camEnd = zLast - CONFIG.endGap;
  const B = new Float32Array(N * 4);
  layers.forEach((L, k) => B.set([L.z, L.bright, L.wobPhase, L.wobFreq], k * 4));
  gl.uniform4fv(U.uB, B);
  const A = new Float32Array(N * 4);

  // --- textura ---
  const tex = gl.createTexture();
  let ready = false;
  const img = new Image();
  img.onload = () => {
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

  // --- tamanho ---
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

  // --- scroll suave ---
  const scrollTarget = () => {
    if (fixedP !== null) return fixedP;
    const max = document.documentElement.scrollHeight - innerHeight;
    return max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
  };
  let prog01 = fixedP ?? scrollTarget();
  let last = performance.now();
  let readyAt = 0;

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const target = scrollTarget();
    prog01 += (target - prog01) * (1 - Math.exp(-dt * CONFIG.smoothing));
    if (Math.abs(target - prog01) < 1e-5) prog01 = target;

    const t = Math.min(1, prog01 / CONFIG.zoomEnd);
    // câmera em escala exponencial: atravessa as camadas num ritmo constante
    const cam = Math.pow(1 + camEnd, t) - 1;
    const time = now / 1000;
    const spin = t;

    for (let k = 0; k < N; k++) {
      const L = layers[k];
      const d = L.z - cam;
      const o = k * 4;
      if (d <= 0.02) { A[o + 3] = -1; continue; }
      const ang = L.offAng + spin * L.offTurn * Math.PI * 2;
      const off = CONFIG.shift * L.offAmt / d;
      A[o] = Math.cos(ang) * off;
      A[o + 1] = Math.sin(ang) * off;
      A[o + 2] = L.phase * 0.012 + spin * CONFIG.spin * L.spin + time * CONFIG.drift * (L.spin - 0.3);
      A[o + 3] = d;
      // camadas perto do fundo do túnel escurecem: o preto do centro vai crescendo
      L.dark = 1 - Math.exp(-(zLast - L.z + 0.6) / CONFIG.endDark);
    }
    for (let k = 0; k < N; k++) B[k * 4 + 1] = layers[k].bright * layers[k].dark;
    gl.uniform4fv(U.uB, B);
    gl.uniform4fv(U.uA, A);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uSpin, spin);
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

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
