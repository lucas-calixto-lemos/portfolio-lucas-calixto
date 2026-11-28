"""Gera a textura polar da espiral a partir de uma foto noturna.

Saída: assets/img/spiral-polar.webp (eixo X = ângulo 0..360°, eixo Y = sqrt(raio) 0..1).
Num espaço polar, um borrão horizontal equivale a um borrão de rotação na foto,
então o efeito de "longa exposição girando a câmera" fica pré-calculado aqui
e o shader (assets/js/spiral.js) só precisa amostrar, girar e dar zoom.

Foto-fonte: "A Night on the Town", Terry Kearney, Wikimedia Commons, CC0 (domínio público).
Fica em tools/_src/night-street.jpg.

Uso: python tools/build_spiral.py   (requer pillow e numpy)
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools/_src/night-street.jpg"
OUT = ROOT / "assets/img/spiral-polar.webp"

W_THETA = 2048      # resolução angular (largura da textura)
H_RADIUS = 1024     # resolução radial (altura da textura)
CENTER = (0.26, 0.47)  # ponto de fuga da rua, em fração da imagem
R_MAX = 0.55        # raio máximo, em fração da diagonal da imagem
SEED = 7


def box_blur_wrap(a, length):
    """Borrão de caixa ao longo do eixo 1, com wrap (o ângulo é circular)."""
    length = max(1, int(length))
    pad = np.concatenate([a[:, -length:], a, a[:, :length]], axis=1)
    c = np.cumsum(pad, axis=1, dtype=np.float64)
    c = np.concatenate([np.zeros((a.shape[0], 1)), c], axis=1)
    half = length // 2
    n = a.shape[1]
    start = length - half
    out = (c[:, start + length:start + length + n] - c[:, start:start + n]) / length
    return out.astype(np.float32)


def bilinear(img, x, y):
    h, w = img.shape
    # espelha coordenadas fora da imagem, para não haver buracos nas bordas
    x = np.abs(x); y = np.abs(y)
    x = np.where(x > w - 1, 2 * (w - 1) - x, x).clip(0, w - 1)
    y = np.where(y > h - 1, 2 * (h - 1) - y, y).clip(0, h - 1)
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int)
    x1 = np.minimum(x0 + 1, w - 1); y1 = np.minimum(y0 + 1, h - 1)
    fx = x - x0; fy = y - y0
    return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x1] * fx * (1 - fy)
            + img[y1, x0] * (1 - fx) * fy + img[y1, x1] * fx * fy)


def main():
    rng = np.random.default_rng(SEED)
    im = Image.open(SRC).convert("RGB")
    im.thumbnail((2400, 2400), Image.LANCZOS)
    # tira o detalhe fino antes de tudo: sobram só as massas de luz e sombra
    small = im.resize((im.width // 6, im.height // 6), Image.LANCZOS)
    im = small.resize(im.size, Image.BICUBIC)
    rgb = np.asarray(im, dtype=np.float32) / 255.0
    lin = rgb ** 2.2
    lum = lin @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    h, w = lum.shape

    # coordenadas polares -> cartesianas
    cx, cy = CENTER[0] * w, CENTER[1] * h
    rmax = R_MAX * np.hypot(w, h)
    theta = np.linspace(0, 2 * np.pi, W_THETA, endpoint=False, dtype=np.float32)
    rad = (np.linspace(0, 1, H_RADIUS, dtype=np.float32) ** 2.0) * rmax  # v = sqrt(r): mais linhas perto do centro
    T, R = np.meshgrid(theta, rad)
    polar = bilinear(lum, cx + R * np.cos(T), cy + R * np.sin(T)).astype(np.float32)

    # longa exposição: realça as luzes antes do borrão, para virarem rastros
    polar = polar * 3.2 + np.maximum(polar - 0.2, 0) * 7.0

    # borrão de rotação: mistura de comprimentos dá rastros longos com "fragmentos"
    deg = W_THETA / 360.0
    streak = (0.65 * box_blur_wrap(polar, 70 * deg)
              + 0.35 * box_blur_wrap(polar, 28 * deg))

    # um pouco de borrão radial (poucas linhas), como o tremor da mão
    k = np.array([1, 2, 3, 2, 1], dtype=np.float32); k /= k.sum()
    streak = sum(np.roll(streak, i - 2, axis=0) * k[i] for i in range(5))

    # estrias concêntricas finas: variação de ganho linha a linha
    rows = rng.normal(0, 1, H_RADIUS).astype(np.float32)
    rows = np.convolve(rows, np.ones(2) / 2, mode="same")
    streak *= (1.0 + 0.10 * rows)[:, None]
    # e uma variação lenta ao longo do ângulo, para quebrar a uniformidade
    wob = rng.normal(0, 1, (H_RADIUS, W_THETA // 64)).astype(np.float32)
    wob = np.array(Image.fromarray(wob).resize((W_THETA, H_RADIUS), Image.BICUBIC))
    streak *= np.clip(1.0 + 0.10 * wob, 0.6, 1.4)

    # exposição alta + curva de alto contraste (preto e branco "estourado")
    exp = 1.0 - np.exp(-streak * 2.4)
    exp = np.clip((exp - 0.02) / 0.90, 0, 1)
    exp = 0.55 * (exp * exp * (3 - 2 * exp)) + 0.45 * exp   # curva em S suave
    exp = exp ** 1.05

    out = (exp * 255 + 0.5).clip(0, 255).astype(np.uint8)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out, "L").save(OUT, "WEBP", quality=88, method=6)
    print(f"{OUT.relative_to(ROOT)}  {out.shape[1]}x{out.shape[0]}  "
          f"média={out.mean():.0f}  {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
