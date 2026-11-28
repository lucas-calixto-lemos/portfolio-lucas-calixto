/*
 * Adesivo 3D: descolar/colar com o scroll + luz que segue o mouse.
 *
 * Geometria
 *   Um disco subdividido. No vertex shader, tudo o que passa da "linha de dobra"
 *   (perpendicular a uDir) se enrola num cilindro de raio uRadius até o ângulo
 *   uMaxAngle e, dali em diante, segue reto — como a aba de um adesivo sendo
 *   descolado. O verso (face de trás) aparece com a cor do papel de fundo.
 *
 * Scroll
 *   peel = 1 -> linha de dobra no centro: metade colada, metade levantada.
 *   peel = 0 -> linha de dobra além da borda: adesivo 100% colado.
 *
 * Luz
 *   - luz fixa suave (de cima), que dá volume à curva da aba;
 *   - luz pontual que segue o mouse: difusa sobre o relevo do normal map +
 *     reflexo branco largo e suave, que se molda às ondulações e à curva
 *     da aba. Some quando o mouse se afasta.
 *   Com o adesivo plano e sem o mouse por perto, o resultado é exatamente a
 *   imagem de cor (a mesma usada como reserva sem WebGL).
 *
 * Depuração: ?peel=0..1 fixa a dobra; ?light=x,y fixa a luz (centro 0,0, raio 1).
 */
import * as THREE from "../vendor/three/three.module.min.js";

const CONFIG = {
  // Luz do mouse
  lightHeight: 0.75,      // altura da luz acima do adesivo (em raios do adesivo)
  reachInner: 1.15,       // até esta distância do centro (em raios) a luz tem força total
  reachOuter: 2.6,        // a partir desta distância, nenhuma luz
  follow: 0.14,           // suavização do movimento da luz (0–1, maior = mais rápido)
  diffuse: 1.1,           // quanto o relevo reage na luz difusa
  glare: 0.35,            // força do reflexo branco
  glareRough: 0.55,       // abertura do reflexo (maior = mais espalhado)
  normalScale: 1.6,       // exagera o relevo do normal map na iluminação

  // Descolar / colar
  peelDir: [1, 1],        // direção da aba: canto superior direito
  foldStart: 0.0,         // posição da dobra com peel = 1 (0 = centro: 50% colado)
  foldEnd: 1.06,          // posição da dobra com peel = 0 (além da borda: 100% colado)
  radiusStart: 0.16,      // raio da curva da aba no início
  radiusEnd: 0.07,        // raio da curva quando quase colado (a "dobrinha")
  angleStart: 2.0,        // quanto a aba se levanta no início (rad; ~115°)
  angleEnd: 1.5,          // ângulo quando quase colado
  scrollSmooth: 0.09,     // suavização da resposta ao scroll (maior = mais imediato)

  backColor: [0.86, 0.86, 0.85],  // verso do adesivo (papel siliconado cinza-claro)
  shadow: 0.9,            // força da sombra projetada pela aba
  margin: 1.5,            // canvas = 1,5x o adesivo, para a aba poder sair dos limites
};

/* Sombra projetada pela aba levantada, calculada analiticamente.
   Para um ponto p do plano (coordenadas do adesivo plano), procura o trecho reto
   da aba que fica acima dele (com a luz vindo de cima/esquerda) e devolve a
   opacidade da sombra: mais alta a aba, mais clara e mais difusa. */
const shadowGLSL = /* glsl */ `
  uniform float uShadow;
  float flapShadow(vec2 p) {
    vec2 side = vec2(-uDir.y, uDir.x);
    float t = dot(p, uDir);
    float w = dot(p, side);
    float tmax = sqrt(max(0.988 - w * w, 0.0));
    float arc = uRadius * uMaxAngle;
    float emax = tmax - uFold - arc;          // comprimento do trecho reto nesta faixa
    if (emax <= 0.0) return 0.0;
    const float K = 0.32;                     // deslocamento da sombra por unidade de altura
    float sa = sin(uMaxAngle), ca = cos(uMaxAngle);
    float A0 = uFold + uRadius * sa;
    float Z0 = uRadius * (1.0 - ca);
    float e = (t - A0 + K * Z0) / (ca - K * sa);
    float z = Z0 + clamp(e, 0.0, emax) * sa;
    float soft = 0.02 + 0.16 * z;
    float cover = smoothstep(-soft, soft, e) * smoothstep(-soft, soft, emax - e);
    return cover * uShadow / (1.0 + 1.2 * z);
  }
`;

const vertexShader = /* glsl */ `
  uniform vec2  uDir;
  uniform float uFold;
  uniform float uRadius;
  uniform float uMaxAngle;
  varying vec2  vUv;
  varying vec3  vPos;
  varying float vTheta;
  varying float vS;

  void main() {
    vec2 p = position.xy;
    vec2 side = vec2(-uDir.y, uDir.x);
    float t = dot(p, uDir);
    float w = dot(p, side);
    float s = t - uFold;

    float theta = 0.0;
    float along = t;
    float z = 0.0;
    if (s > 0.0) {
      float arc = uRadius * uMaxAngle;
      if (s < arc) {
        theta = s / uRadius;
        along = uFold + uRadius * sin(theta);
        z = uRadius * (1.0 - cos(theta));
      } else {
        theta = uMaxAngle;
        float e = s - arc;
        along = uFold + uRadius * sin(uMaxAngle) + e * cos(uMaxAngle);
        z = uRadius * (1.0 - cos(uMaxAngle)) + e * sin(uMaxAngle);
      }
    }

    vec3 pos = vec3(uDir * along + side * w, z);
    vUv = uv;
    vPos = pos;
    vTheta = theta;
    vS = s;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  uniform sampler2D uColor;
  uniform sampler2D uNormal;
  uniform vec2  uDir;
  uniform float uFold;
  uniform float uRadius;
  uniform float uMaxAngle;
  ${shadowGLSL}
  uniform float uPeel;
  uniform vec3  uLight;
  uniform float uIntensity;
  uniform float uDiffuse;
  uniform float uGlare;
  uniform float uGlareRough;
  uniform float uNormalScale;
  uniform vec3  uBackColor;
  varying vec2  vUv;
  varying vec3  vPos;
  varying float vTheta;
  varying float vS;

  const float PI = 3.14159265;
  const vec3 STATIC_L = normalize(vec3(-0.25, 0.55, 1.0)); // luz ambiente fixa, de cima

  float ggx(float NdotH, float rough) {
    float a = rough * rough;
    float a2 = a * a;
    float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
    return a2 / (PI * d * d);
  }
  vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
  vec3 toSRGB(vec3 c)   { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }

  void main() {
    vec2 side = vec2(-uDir.y, uDir.x);
    float st = sin(vTheta), ct = cos(vTheta);
    // Base local deformada: T ao longo da dobra, S paralela à linha de dobra, N normal
    vec3 T = vec3(uDir * ct, st);
    vec3 S = vec3(side, 0.0);
    vec3 N = vec3(-uDir * st, ct);

    vec3 albedo;
    vec3 n;
    float isFront = gl_FrontFacing ? 1.0 : 0.0;

    if (gl_FrontFacing) {
      albedo = toLinear(texture2D(uColor, vUv).rgb);
      vec3 nm = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;
      nm.xy *= uNormalScale;
      n = normalize(dot(nm.xy, uDir) * T + dot(nm.xy, side) * S + nm.z * N);
    } else {
      albedo = toLinear(uBackColor);
      n = -N;
    }

    // ---- Luz fixa: 1.0 exatamente na superfície plana ----
    float flatK = STATIC_L.z;
    // usa a normal geométrica: o relevo fino já está sombreado na textura de cor
    vec3 Ng = gl_FrontFacing ? N : -N;
    float stat = 1.0 + (dot(Ng, STATIC_L) - flatK) * 0.85;
    stat = max(stat, 0.18);
    vec3 Hs = normalize(STATIC_L + vec3(0.0, 0.0, 1.0));
    float statSpec = ggx(max(dot(n, Hs), 0.0), 0.32) * 0.05 * step(0.001, vTheta);

    // Sombra de contato logo antes da dobra (onde a aba sai da superfície)
    float contact = vS < 0.0 ? exp(vS / 0.035) : 0.0;
    stat *= 1.0 - 0.35 * contact * uPeel;
    // Sombra da aba sobre a parte ainda colada
    if (gl_FrontFacing && vS < 0.0) stat *= 1.0 - flapShadow(vUv * 2.0 - 1.0);
    // Verso: um pouco mais escuro perto da dobra
    if (!gl_FrontFacing) {
      stat *= mix(0.80, 1.0, smoothstep(0.0, 1.2, vTheta));   // escurece perto da dobra
      stat *= mix(0.90, 1.06, smoothstep(0.0, 0.9, vS));      // degradê até a ponta
    }

    vec3 col = albedo * stat + vec3(statSpec);

    // ---- Luz do mouse ----
    vec3 toL = uLight - vPos;
    float dist = length(toL);
    vec3 L = toL / dist;
    vec3 V = normalize(cameraPosition - vPos);
    vec3 H = normalize(L + V);
    float NdotL = max(dot(n, L), 0.0);
    float flatNdotL = max(L.z, 0.0);
    float NdotH = max(dot(n, H), 0.0);
    float atten = 1.0 / (1.0 + 0.9 * dist * dist);

    float relief = (NdotL - flatNdotL) * uDiffuse;
    float lift = flatNdotL * 0.10 * atten;
    col = col * (1.0 + (relief + lift) * uIntensity);
    vec3 outc = toSRGB(col);

    // ---- Reflexo branco ----
    // Lóbulo largo (GGX): segue a normal com relevo, então se molda às ondulações
    float glare = ggx(NdotH, uGlareRough) * NdotL * atten * uIntensity * uGlare * 0.35;
    glare *= mix(0.4, 1.0, isFront); // verso é papel fosco

    // Mistura em "tela" (screen): clareia sem estourar
    outc = 1.0 - (1.0 - outc) * (1.0 - clamp(glare, 0.0, 1.0));

    gl_FragColor = vec4(outc, 1.0);
  }
`;

const shadowVertex = /* glsl */ `
  varying vec2 vP;
  void main() {
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const shadowFragment = /* glsl */ `
  precision highp float;
  uniform vec2  uDir;
  uniform float uFold;
  uniform float uRadius;
  uniform float uMaxAngle;
  ${shadowGLSL}
  varying vec2 vP;
  void main() {
    float a = flapShadow(vP) * 0.75;
    gl_FragColor = vec4(0.0, 0.0, 0.0, a); // alfa pré-multiplicado
  }
`;

/* Disco em malha polar: borda geométrica (antialias por MSAA) e
   subdivisão fina para a curva da aba. */
function makeDisc(radius = 0.994, rings = 72, segments = 288) {
  const pos = [];
  const uv = [];
  const idx = [];
  pos.push(0, 0, 0);
  uv.push(0.5, 0.5);
  for (let r = 1; r <= rings; r++) {
    const rr = (r / rings) * radius;
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      pos.push(x, y, 0);
      uv.push(x * 0.5 + 0.5, y * 0.5 + 0.5);
    }
  }
  const ring = (r, s) => 1 + (r - 1) * segments + (s % segments);
  for (let s = 0; s < segments; s++) idx.push(0, ring(1, s), ring(1, s + 1));
  for (let r = 1; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = ring(r, s), b = ring(r, s + 1), c = ring(r + 1, s), d = ring(r + 1, s + 1);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function supportsWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function loadTexture(loader, url) {
  return new Promise((resolve, reject) => {
    loader.load(url, (t) => {
      t.colorSpace = THREE.NoColorSpace; // conversões de cor são feitas no shader
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = 8;
      resolve(t);
    }, undefined, reject);
  });
}

const clamp01 = (x) => Math.min(Math.max(x, 0), 1);
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

function fallback(figure) {
  figure.classList.add("is-fallback");
}

async function initSticker(figure) {
  if (!supportsWebGL()) return fallback(figure);

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = figure.clientWidth * dpr > 1100 ? 2048 : 1024;

  const loader = new THREE.TextureLoader();
  let colorTex, normalTex;
  try {
    [colorTex, normalTex] = await Promise.all([
      loadTexture(loader, `assets/img/sticker-${size}.webp`),
      loadTexture(loader, `assets/img/sticker-normal-${size}.webp`),
    ]);
  } catch {
    return fallback(figure);
  }

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true });
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const canvas = renderer.domElement;
  canvas.className = "sticker-canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.setProperty("--margin", CONFIG.margin);

  const scene = new THREE.Scene();
  const FOV = 18;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, CONFIG.margin / Math.tan((FOV / 2) * Math.PI / 180));
  camera.lookAt(0, 0, 0);

  const dir = new THREE.Vector2(...CONFIG.peelDir).normalize();
  const uniforms = {
    uColor: { value: colorTex },
    uNormal: { value: normalTex },
    uDir: { value: dir },
    uFold: { value: CONFIG.foldStart },
    uRadius: { value: CONFIG.radiusStart },
    uMaxAngle: { value: CONFIG.angleStart },
    uPeel: { value: 1 },
    uLight: { value: new THREE.Vector3(0, 0, CONFIG.lightHeight) },
    uIntensity: { value: 0 },
    uDiffuse: { value: CONFIG.diffuse },
    uGlare: { value: CONFIG.glare },
    uGlareRough: { value: CONFIG.glareRough },
    uNormalScale: { value: CONFIG.normalScale },
    uBackColor: { value: new THREE.Vector3(...CONFIG.backColor) },
    uShadow: { value: CONFIG.shadow },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
  });
  scene.add(new THREE.Mesh(makeDisc(), material));

  // Plano logo abaixo do adesivo: recebe a sombra da aba sobre o fundo da página
  const shadowMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: shadowVertex,
    fragmentShader: shadowFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(2 * CONFIG.margin, 2 * CONFIG.margin), shadowMat);
  shadowPlane.position.z = -0.002;
  shadowPlane.renderOrder = -1;
  scene.add(shadowPlane);

  // ---------- Estado ----------
  const pointer = { x: 0, y: 0, active: false };
  const light = { x: 0, y: 0, k: 0 };
  const peel = { target: 1, current: 1 };
  let rect = figure.getBoundingClientRect();
  let needsRender = true;

  const resize = () => {
    const w = figure.clientWidth * CONFIG.margin;
    renderer.setSize(w, w, false);
    rect = figure.getBoundingClientRect();
    needsRender = true;
  };

  // Scroll: progresso dentro da trilha que contém o palco fixo
  // Progresso dentro do trecho inicial (.intro-scroll): de 0 no topo até 1
  // quando o adesivo termina de colar
  const track = figure.closest(".scroll-track");
  const intro = document.querySelector(".intro-scroll");
  const readScroll = () => {
    if (!track || !intro) return 0;
    const range = intro.offsetHeight;
    return range > 0 ? clamp01(-track.getBoundingClientRect().top / range) : 0;
  };
  const updateScroll = () => {
    const p = readScroll();
    peel.target = 1 - smoothstep(0, 1, p);
    rect = figure.getBoundingClientRect();
  };

  const onMove = (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  };
  const onLeave = () => { pointer.active = false; };

  window.addEventListener("pointermove", onMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  window.addEventListener("blur", onLeave);
  window.addEventListener("resize", () => { resize(); updateScroll(); });
  window.addEventListener("scroll", updateScroll, { passive: true });

  // ---------- Depuração ----------
  const params = new URLSearchParams(location.search);
  const fixedPeel = params.has("peel") ? clamp01(Number(params.get("peel"))) : null;
  const fixedLight = params.get("light");
  if (fixedLight) {
    const [dx, dy] = fixedLight.split(",").map(Number);
    window.removeEventListener("pointermove", onMove);
    light.x = dx; light.y = dy; light.k = 1;
    const fix = () => {
      pointer.x = rect.left + rect.width / 2 * (1 + dx);
      pointer.y = rect.top + rect.height / 2 * (1 - dy);
      pointer.active = true;
    };
    fix();
    window.addEventListener("resize", fix);
  }

  function applyPeel(p) {
    uniforms.uPeel.value = p;
    uniforms.uFold.value = lerp(CONFIG.foldEnd, CONFIG.foldStart, p);
    uniforms.uRadius.value = lerp(CONFIG.radiusEnd, CONFIG.radiusStart, p);
    uniforms.uMaxAngle.value = lerp(CONFIG.angleEnd, CONFIG.angleStart, p);
  }

  function frame() {
    // Dobra
    if (fixedPeel !== null) peel.target = fixedPeel;
    const dp = peel.target - peel.current;
    peel.current = Math.abs(dp) < 1e-4 ? peel.target : peel.current + dp * CONFIG.scrollSmooth;

    // Luz (coordenadas do adesivo: centro 0, raio 1, +y para cima)
    const radius = rect.width / 2;
    const lx = (pointer.x - (rect.left + radius)) / radius;
    const ly = -(pointer.y - (rect.top + radius)) / radius;
    const d = Math.hypot(lx, ly);
    const targetK = pointer.active ? 1 - smoothstep(CONFIG.reachInner, CONFIG.reachOuter, d) : 0;
    light.x += (lx - light.x) * CONFIG.follow;
    light.y += (ly - light.y) * CONFIG.follow;
    light.k += (targetK - light.k) * 0.09;

    const moving = Math.abs(dp) > 1e-4
      || Math.abs(lx - light.x) > 1e-4 || Math.abs(ly - light.y) > 1e-4
      || Math.abs(targetK - light.k) > 1e-4;

    if (moving || needsRender) {
      applyPeel(peel.current);
      uniforms.uLight.value.set(light.x, light.y, CONFIG.lightHeight);
      uniforms.uIntensity.value = light.k;
      renderer.render(scene, camera);
      needsRender = false;
    }
    requestAnimationFrame(frame);
  }

  // Começa já na posição certa (ex.: recarregou a página no meio do scroll)
  updateScroll();
  peel.current = fixedPeel ?? peel.target;
  resize();
  applyPeel(peel.current);
  renderer.render(scene, camera);
  figure.appendChild(canvas);
  figure.classList.add("is-live");
  requestAnimationFrame(frame);
}

const figure = document.querySelector(".sticker");
if (figure) initSticker(figure).catch(() => fallback(figure));
