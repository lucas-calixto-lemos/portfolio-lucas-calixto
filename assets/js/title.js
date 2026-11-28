// Nome "LUCAS CALIXTO" em letras desenhadas sob medida, num estilo retrofuturista:
// letras largas de traço constante, cantos chanfrados, itálico e um corte horizontal.
// O metal tem um reflexo que segue o mouse e a palavra inclina levemente na direção dele.
// O nome aparece quando a câmera chega ao zoom máximo (evento "spiral:arrive", de spiral-lines.js)
// e some ao rolar de volta ("spiral:leave").

const CONFIG = {
  metal: "bronze",   // "bronze" ou "prata"
  skew: -12,         // inclinação do itálico, em graus
  tilt: 7,           // inclinação 3D máxima na direção do mouse, em graus
  sheen: 0.55,       // força do reflexo que segue o mouse
  iris: 0.22,        // força da franja holográfica junto do reflexo
};

const METALS = {
  bronze: ["#f7ead4", "#d2ad82", "#9c7650", "#3e2c1d", "#7d5e40", "#c9a57b", "#f3dfbf"],
  prata:  ["#ffffff", "#c9ccd2", "#8d9199", "#2c2e33", "#6f737b", "#c3c7ce", "#f4f6f9"],
};

// --- desenho das letras: linhas de centro num grid de 60 de altura, traço 8 ---
// extremidades livres vão até a borda (0/60, 0/78); junções ficam na linha de centro (4/56, 4/74)
const H = 60, T = 8, GAP = 12, SPACE = 40;
const GLYPHS = {
  L: [78, "M4 0V56H78"],
  U: [78, "M4 0V46L14 56H64L74 46V0"],
  C: [78, "M78 4H14L4 14V46L14 56H78"],
  A: [78, "M4 60V14L14 4H64L74 14V60M4 34H74"],
  S: [78, "M78 4H14L4 14V20L14 30H64L74 40V46L64 56H0"],
  I: [8,  "M4 0V60"],
  X: [78, "M0 -3L78 63M78 -3L0 63"],
  T: [78, "M0 4H78M39 4V60"],
  O: [78, "M14 4H64L74 14V46L64 56H14L4 46V14Z"],
};

function buildPath(text) {
  let x = 0, d = "";
  for (const ch of text) {
    if (ch === " ") { x += SPACE - GAP; continue; }
    const [w, path] = GLYPHS[ch];
    d += path.replace(/([MLHVZ])([^MLHVZ]*)/g, (_, cmd, args) => {
      const n = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
      if (cmd === "H") return "H" + (n[0] + x);
      if (cmd === "V" || cmd === "Z") return cmd + args.trim();
      return cmd + (n[0] + x) + " " + n[1];
    });
    x += w + GAP;
  }
  return { d, width: x - GAP };
}

const title = document.querySelector(".hero-title");
if (title) init(title);

function init(el) {
  const NS = "http://www.w3.org/2000/svg";
  const { d, width } = buildPath("LUCAS CALIXTO");
  const lean = Math.tan((-CONFIG.skew * Math.PI) / 180) * H;  // quanto o itálico avança para a esquerda
  const stops = METALS[CONFIG.metal] || METALS.bronze;

  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `${-lean - 2} -2 ${width + lean + 4} ${H + 4}`);
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `
    <defs>
      <linearGradient id="t-metal" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${H}">
        <stop offset="0" stop-color="${stops[0]}"/>
        <stop offset=".3" stop-color="${stops[1]}"/>
        <stop offset=".5" stop-color="${stops[2]}"/>
        <stop offset=".53" stop-color="${stops[3]}"/>
        <stop offset=".6" stop-color="${stops[4]}"/>
        <stop offset=".82" stop-color="${stops[5]}"/>
        <stop offset="1" stop-color="${stops[6]}"/>
      </linearGradient>
      <linearGradient id="t-sheen" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="240" y2="0">
        <stop offset="0" stop-color="#fff" stop-opacity="0"/>
        <stop offset=".5" stop-color="#fff" stop-opacity="1"/>
        <stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="t-iris" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="420" y2="0">
        <stop offset="0" stop-color="#ff2a4a" stop-opacity="0"/>
        <stop offset=".2" stop-color="#ff3d2e"/>
        <stop offset=".38" stop-color="#ffd23a"/>
        <stop offset=".52" stop-color="#3dff8a"/>
        <stop offset=".68" stop-color="#2fb6ff"/>
        <stop offset=".84" stop-color="#7a4dff"/>
        <stop offset="1" stop-color="#7a4dff" stop-opacity="0"/>
      </linearGradient>
      <mask id="t-cut" maskUnits="userSpaceOnUse" x="-200" y="-10" width="${width + 400}" height="${H + 20}">
        <rect x="-200" y="0" width="${width + 400}" height="${H}" fill="#fff"/>
        <rect x="-200" y="40.5" width="${width + 400}" height="2.2" fill="#000"/>
      </mask>
    </defs>
    <g transform="skewX(${CONFIG.skew})" mask="url(#t-cut)" fill="none" stroke-width="${T}" stroke-linejoin="miter" stroke-miterlimit="4">
      <path d="${d}" stroke="url(#t-metal)"/>
      <path class="t-iris" d="${d}" stroke="url(#t-iris)" style="mix-blend-mode:screen"/>
      <path class="t-sheen" d="${d}" stroke="url(#t-sheen)" style="mix-blend-mode:screen"/>
    </g>`;
  el.appendChild(svg);

  const sheenGrad = svg.querySelector("#t-sheen");
  const irisGrad = svg.querySelector("#t-iris");
  const sheenPath = svg.querySelector(".t-sheen");
  const irisPath = svg.querySelector(".t-iris");

  // --- reação ao mouse ---
  const target = { x: 0.5, y: 0.5 }, cur = { x: 0.5, y: 0.5 };
  let hover = 0, hoverCur = 0;
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    target.x = e.clientX / innerWidth;
    target.y = e.clientY / innerHeight;
    const r = el.getBoundingClientRect();
    const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
    const dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
    hover = Math.exp(-Math.hypot(dx, dy) / 160);  // 1 em cima do nome, cai com a distância
  }, { passive: true });

  let last = performance.now();
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const k = 1 - Math.exp(-dt * 5);
    cur.x += (target.x - cur.x) * k;
    cur.y += (target.y - cur.y) * k;
    hoverCur += (hover - hoverCur) * (1 - Math.exp(-dt * 4));

    // reflexo: atravessa o nome conforme o mouse cruza a tela
    const cx = -260 + cur.x * (width + 520);
    sheenGrad.setAttribute("x1", cx - 120);
    sheenGrad.setAttribute("x2", cx + 120);
    irisGrad.setAttribute("x1", cx - 330);
    irisGrad.setAttribute("x2", cx + 90);
    sheenPath.style.opacity = Math.min(1, CONFIG.sheen * (0.55 + 0.45 * hoverCur));
    irisPath.style.opacity = Math.min(1, CONFIG.iris * (0.4 + 0.6 * hoverCur));

    // inclinação 3D suave na direção do mouse
    const ry = (cur.x - 0.5) * 2 * CONFIG.tilt;
    const rx = -(cur.y - 0.5) * 2 * CONFIG.tilt * 0.6;
    svg.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // --- aparição: só no zoom máximo; some ao rolar de volta ---
  const show = () => { el.classList.remove("is-off"); el.classList.add("is-on"); };
  const hide = () => { if (el.classList.contains("is-on")) { el.classList.remove("is-on"); el.classList.add("is-off"); } };
  addEventListener("spiral:arrive", show);
  addEventListener("spiral:leave", hide);

  // sem a espiral em linhas (sem WebGL ou ?modo=imagem) não há aviso da espiral: segue o scroll direto
  const noLines = () => document.documentElement.classList.contains("no-webgl")
    || new URLSearchParams(location.search).get("modo") === "imagem";
  addEventListener("scroll", () => {
    if (!noLines()) return;
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? scrollY / max : 0;
    if (p >= 0.98) show();
    else if (p < 0.9) hide();
  }, { passive: true });
}