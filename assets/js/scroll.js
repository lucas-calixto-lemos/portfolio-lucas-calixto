/*
 * Progresso do scroll no trecho inicial (.intro-scroll), exposto ao CSS.
 *
 *   --p     0 no topo da página -> 1 quando o adesivo termina de colar (suavizado)
 *   --ps    o mesmo progresso, com suavização mais lenta (a estrela sobe com atraso)
 *   --rise  distância (px) que o bloco do nome sobe até sair da tela
 *
 * O adesivo (sticker.js) lê a mesma trilha, com a mesma suavização,
 * então nome e adesivo andam juntos.
 *
 * Depuração: ?p=0..1 fixa o progresso (combine com ?peel=1-p no adesivo);
 *            ?y=N rola a página até N alturas de tela ao carregar.
 */
{
  const y = new URLSearchParams(location.search).get("y");
  if (y !== null) {
    history.scrollRestoration = "manual";
    window.addEventListener("load", () => window.scrollTo(0, window.innerHeight * Number(y)));
  }
}
const SMOOTH = 0.09;          // mesma suavização do adesivo (scrollSmooth)
const STAR_SMOOTH = 0.045;    // estrela: menor = mais atraso em relação ao nome

const track = document.querySelector(".scroll-track");
const stage = document.querySelector(".stage");
const title = document.querySelector(".title");
const intro = document.querySelector(".intro-scroll");

if (track && stage && title && intro) {
  const clamp01 = (x) => Math.min(Math.max(x, 0), 1);
  const ease = (t) => t * t * (3 - 2 * t);

  let target = 0;
  let current = 0;
  let star = 0;
  let running = false;

  // Depuração: ?p=0..1 fixa o progresso
  const fixed = new URLSearchParams(location.search).get("p");

  const read = () => {
    if (fixed !== null) { target = clamp01(Number(fixed)); return; }
    const range = intro.offsetHeight;
    target = range > 0 ? ease(clamp01(-track.getBoundingClientRect().top / range)) : 0;
  };

  const measure = () => {
    // offsetTop ignora transforms: posição "de repouso" do nome dentro do palco.
    // Sobe a altura dele + a estrela (que fica abaixo da linha) + uma folga.
    const fontPx = parseFloat(getComputedStyle(title).fontSize);
    // No mínimo a distância do scroll de entrada: assim o nome sobe pelo menos
    // na velocidade da página e o texto que vem de baixo nunca o alcança.
    const rise = Math.max(title.offsetTop + title.offsetHeight + fontPx * 1.2, intro.offsetHeight);
    stage.style.setProperty("--rise", `${rise}px`);
  };

  const approach = (from, to, k) => (Math.abs(to - from) < 1e-4 ? to : from + (to - from) * k);

  const tick = () => {
    current = approach(current, target, SMOOTH);
    star = approach(star, current, STAR_SMOOTH);
    stage.style.setProperty("--p", current.toFixed(4));
    stage.style.setProperty("--ps", star.toFixed(4));
    window.dispatchEvent(new Event("intro:tick")); // o texto acompanha o crescimento do adesivo
    if (current !== target || star !== current) requestAnimationFrame(tick);
    else running = false;
  };
  const kick = () => {
    if (!running) { running = true; requestAnimationFrame(tick); }
  };

  window.addEventListener("scroll", () => { read(); kick(); }, { passive: true });
  window.addEventListener("resize", () => { measure(); read(); kick(); });
  document.fonts?.ready.then(measure);

  measure();
  read();
  current = star = target;        // começa já na posição certa ao recarregar no meio
  stage.style.setProperty("--p", current.toFixed(4));
  stage.style.setProperty("--ps", star.toFixed(4));
}
