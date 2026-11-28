/*
 * Texto "Sobre" repelido pelo adesivo.
 *
 * O texto (em .about-source) é quebrado em linhas numa coluna centralizada e
 * cada linha vira duas metades (divididas entre palavras; uma palavra sozinha
 * é dividida ao meio, ex.: "Port" | "fólio.").
 *
 * A cada quadro, cada linha tem um "quanto separar" (0 = junta, 1 = metades
 * encostadas nas laterais do adesivo):
 *   - o alvo depende da distância vertical até o adesivo: perto dele a linha
 *     já começa a abrir, como se fosse repelida por um ímã;
 *   - o valor real persegue o alvo com desaceleração (rápido no começo,
 *     devagar no fim), o que dá o efeito de "dash";
 *   - por cima disso há uma regra rígida: as metades nunca entram no círculo
 *     do adesivo (+ uma folga). Elas contornam a curva, sem atraso.
 *
 * Em telas estreitas, onde as metades não cabem dos lados, a linha some
 * enquanto passa pelo adesivo.
 *
 * O texto original continua no HTML para leitores de tela e buscadores.
 */
(() => {
  const CONFIG = {
    columnEm: 29,        // largura da coluna de texto (em "em")
    columnMaxVw: 0.88,   // ...limitada a esta fração da tela
    gapEm: 1.1,          // distância mínima entre o texto e o adesivo
    reach: 0.6,          // até que distância (em raios do adesivo) a linha já começa a abrir
    follow: 0.08,        // velocidade com que a abertura persegue o alvo (0–1)
    speed: 0.55,         // velocidade do texto em relação ao scroll (1 = normal; menor = mais lento)
    endVh: 0.7,          // espaço no fim (em alturas de tela) para a última linha passar pelo adesivo
  };

  const section = document.querySelector(".about");
  const source = section?.querySelector(".about-source");
  const box = section?.querySelector(".about-lines");
  const figure = document.querySelector(".sticker");
  const stage = document.querySelector(".stage");
  const anchor = document.querySelector(".label");
  if (!section || !source || !box || !figure) return;

  let lines = [];      // { el, left, right, wL, wR, s }
  let spaceW = 0;
  let fontPx = 16;
  let lineH = 22;

  const clamp01 = (x) => Math.min(Math.max(x, 0), 1);
  const smoothstep = (a, b, x) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

  /* ---------- 1. Quebra em linhas ---------- */
  function measureLines() {
    const colW = Math.min(fontPx * CONFIG.columnEm, window.innerWidth * CONFIG.columnMaxVw);
    const meas = document.createElement("div");
    meas.className = "about-measure";
    meas.style.width = `${colW}px`;
    box.appendChild(meas);

    const out = [];
    const paras = [...source.querySelectorAll("p")];
    paras.forEach((p, i) => {
      const para = document.createElement("p");
      meas.appendChild(para);
      const spans = p.textContent.trim().split(/\s+/).map((w) => {
        const s = document.createElement("span");
        s.textContent = w;
        para.append(s, " ");
        return s;
      });
      let top = null;
      let cur = null;
      spans.forEach((s) => {
        if (s.offsetTop !== top) { top = s.offsetTop; cur = []; out.push(cur); }
        cur.push(s.textContent);
      });
      // espaço depois do parágrafo (em linhas): data-gap, ou 1 linha entre parágrafos
      if (i < paras.length - 1) out.push({ gap: parseFloat(p.dataset.gap ?? "1") });
    });

    const sp = document.createElement("span");
    sp.textContent = " ";
    meas.appendChild(sp);
    spaceW = sp.getBoundingClientRect().width;

    meas.remove();
    return out;
  }

  /* ---------- 2. Divide cada linha em duas metades ---------- */
  function splitWords(words) {
    if (words.length === 1) {
      // uma palavra só: divide ao meio (sílaba aproximada)
      const w = words[0];
      const k = Math.ceil(w.replace(/[.,;:!?]$/, "").length / 2) - (w.length > 6 ? 1 : 0);
      return [w.slice(0, k), w.slice(k), true];
    }
    const total = words.join(" ").length;
    let best = 1;
    let bestDiff = Infinity;
    for (let k = 1; k < words.length; k++) {
      const diff = Math.abs(words.slice(0, k).join(" ").length * 2 - total);
      if (diff < bestDiff) { bestDiff = diff; best = k; }
    }
    return [words.slice(0, best).join(" "), words.slice(best).join(" "), false];
  }

  function build() {
    const cs = getComputedStyle(box);
    fontPx = parseFloat(cs.fontSize);
    lineH = parseFloat(cs.lineHeight) || fontPx * 1.4;
    const rows = measureLines();
    box.textContent = "";
    lines = [];
    rows.forEach((row) => {
      const el = document.createElement("div");
      el.className = "about-line";
      if (!Array.isArray(row)) {
        el.classList.add("is-gap");
        el.style.height = `${row.gap * lineH}px`;
        box.appendChild(el);
        return;
      }
      const [a, b, inWord] = splitWords(row);
      const left = document.createElement("span");
      const right = document.createElement("span");
      left.className = "about-half about-half--l";
      right.className = "about-half about-half--r";
      left.textContent = a;
      right.textContent = b;
      el.append(left, right);
      box.appendChild(el);
      lines.push({ el, left, right, inWord, wL: 0, wR: 0, s: 0 });
    });
    lines.forEach((l) => {
      l.wL = l.left.getBoundingClientRect().width;
      l.wR = l.right.getBoundingClientRect().width;
    });

    // "Portfólio." começa exatamente onde fica a marca .label, logo abaixo do adesivo
    if (anchor && stage) {
      section.style.marginTop = `${anchor.offsetTop - stage.offsetHeight}px`;
    }
    // Texto mais lento que o scroll: compensa o deslocamento com translateY e
    // estica a página na mesma proporção, para o texto ter tempo de passar inteiro
    const travel = box.offsetHeight + window.innerHeight * CONFIG.endVh;
    section.style.paddingBottom = `${travel / CONFIG.speed - box.offsetHeight}px`;
    section.classList.add("is-built");

    // começa já no estado certo (sem animar a partir de "junto")
    frame(true);
  }

  /* ---------- 3. Posição de cada metade, a cada quadro ---------- */
  let settled = false;

  function frame(snap = false) {
    // paralaxe: o texto anda a CONFIG.speed da velocidade da página
    box.style.transform = `translateY(${window.scrollY * (1 - CONFIG.speed)}px)`;
    const boxRect = box.getBoundingClientRect();
    const fig = figure.getBoundingClientRect();
    const cx = (fig.left + fig.right) / 2 - boxRect.left;
    const cy = (fig.top + fig.bottom) / 2;
    const R = (fig.width / 2) * 0.994;            // borda do círculo dentro da imagem
    const gap = fontPx * CONFIG.gapEm;
    // A repulsão "liga" junto com o scroll de entrada (--p): em repouso,
    // "Portfólio." fica inteiro logo abaixo do adesivo
    const pIntro = stage ? parseFloat(stage.style.getPropertyValue("--p")) || 0 : 1;
    const reach = Math.max(1, R * CONFIG.reach * pIntro);
    const width = boxRect.width;
    const edge = 8;
    const center = width / 2;
    let moving = false;

    for (const l of lines) {
      const r = l.el.getBoundingClientRect();
      const top = r.top, bottom = r.top + lineH;

      // distância vertical entre a linha e o círculo (0 se encostando)
      const dist = Math.max(0, top - (cy + R), (cy - R) - bottom);
      const target = dist <= 0 ? 1 : 1 - smoothstep(0, reach, dist);
      const d = target - l.s;
      if (snap || Math.abs(d) < 0.001) l.s = target;
      else { l.s += d * CONFIG.follow; moving = true; }

      // posições "junta"
      const sep = l.wR > 0 && !l.inWord ? spaceW : 0;
      const total = l.wL + sep + l.wR;
      const joinL = center - total / 2 + l.wL;      // borda direita da metade esquerda
      const joinR = joinL + sep;                     // borda esquerda da metade direita

      // posições "separada" (encostadas nas laterais do adesivo)
      const splitL = cx - R - gap;
      const splitR = cx + R + gap;

      let eL = joinL + (Math.min(splitL, joinL) - joinL) * l.s;
      let eR = joinR + (Math.max(splitR, joinR) - joinR) * l.s;

      // regra rígida: nunca dentro do círculo (corda na altura da linha)
      const nearest = Math.min(Math.max(cy, top), bottom); // ponto da linha mais perto do centro
      const dy = Math.abs(nearest - cy);
      const blocked = dy < R + gap * 0.25;
      if (blocked) {
        const chord = Math.sqrt(Math.max(0, (R + gap * 0.25) ** 2 - dy * dy));
        eL = Math.min(eL, cx - chord - gap * 0.75);
        eR = Math.max(eR, cx + chord + gap * 0.75);
      }

      const fits = eL - l.wL >= edge && eR + l.wR <= width - edge;
      if (fits) {
        l.left.style.transform = `translateX(${eL - l.wL}px)`;
        l.right.style.transform = `translateX(${eR}px)`;
        l.el.style.opacity = "";
      } else {
        // tela estreita: fica junta e some enquanto passa pelo adesivo
        l.left.style.transform = `translateX(${joinL - l.wL}px)`;
        l.right.style.transform = `translateX(${joinR}px)`;
        l.el.style.opacity = blocked ? "0" : String(1 - l.s);
      }
    }
    settled = !moving;
  }

  let running = false;
  const loop = () => {
    frame();
    if (!settled) requestAnimationFrame(loop);
    else running = false;
  };
  const kick = () => {
    settled = false;
    if (!running) { running = true; requestAnimationFrame(loop); }
  };

  let resizeTimer;
  window.addEventListener("scroll", kick, { passive: true });
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(build, 120);
  });

  build();
  document.fonts?.ready.then(build);

  // O adesivo cresce com o scroll (transform, suavizado em scroll.js): acompanha
  window.addEventListener("intro:tick", kick);
})();
