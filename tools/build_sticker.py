"""Gera as texturas do adesivo: círculo preto em vinil + logo off-white.

Uso:  python tools/build_sticker.py
Saída em assets/img/:
  sticker-{2048,1024}.webp         cor do adesivo (com um leve sombreamento do relevo já aplicado);
                                   é também a imagem exibida quando não há WebGL
  sticker-normal-{2048,1024}.webp  normal map (convenção OpenGL, +Y para cima) usado pela luz
                                   dinâmica em assets/js/sticker.js

Fontes em tools/_src (fora do git, são grandes):
  Paper001_* / Paper003_*  ambientCG.com, licença CC0
  logo-white-2048.png      assets/logo/logo.svg rasterizado em branco, 2048 px
Requer: pip install pillow numpy
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).parent.parent
SRC = Path(__file__).parent / "_src"
OUT = ROOT / "assets" / "img"
S = 2048

# ---------------- Parâmetros ajustáveis ----------------
INK_BLACK = np.array([0x0E, 0x0E, 0x0F], dtype=np.float32) / 255  # preto de tinta (não 100% preto, para o relevo aparecer)
LOGO_FRAC = 0.46                                   # largura do logo / diâmetro do adesivo

WAVE_CROP = (1100, 900, 1100 + 1800, 900 + 1800)   # recorte da textura amassada: menor = ondas maiores
WAVE_BLUR = 7.0                                    # suaviza vincos em ondulações
WAVE_STRENGTH = 0.40                               # inclinação das ondulações
GRAIN_STRENGTH = 0.06                              # microtextura de impressão/verniz
BEVEL_WIDTH = 0.018                                # largura do chanfro da borda (fração do raio)
BEVEL_STRENGTH = 0.9

BAKED_SHADE = 0.22                                 # quanto do relevo já vem sombreado na cor
LIGHT = np.array([-0.45, -0.55, 0.70])             # luz ambiente fixa (cima/esquerda)
EDGE_PX = 6                                        # margem transparente em volta do círculo (px a 2048)
# --------------------------------------------------------


def load(p, mode="RGB"):
    return Image.open(p).convert(mode)


def to_f(im):
    return np.asarray(im, dtype=np.float32) / 255.0


def normal_xy(path, crop, blur):
    """Lê um normal map GL e devolve as derivadas (x/z, y/z) em espaço +Y para cima."""
    im = load(path).crop(crop).resize((S, S), Image.LANCZOS)
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur))
    n = to_f(im) * 2 - 1
    z = np.clip(n[..., 2], 0.2, 1)
    return n[..., 0] / z, n[..., 1] / z


# ---------- Geometria do círculo ----------
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
R = S / 2 - EDGE_PX
dx, dy = (xx - S / 2 + 0.5) / R, (yy - S / 2 + 0.5) / R
r = np.hypot(dx, dy)

SS = 4
m = Image.new("L", (S * SS, S * SS), 0)
ImageDraw.Draw(m).ellipse((SS * EDGE_PX, SS * EDGE_PX, S * SS - SS * EDGE_PX, S * SS - SS * EDGE_PX), fill=255)
alpha = to_f(m.resize((S, S), Image.LANCZOS))

# ---------- Normal map ----------
wx, wy = normal_xy(SRC / "Paper003_4K-JPG_NormalGL.jpg", WAVE_CROP, WAVE_BLUR)
gx, gy = normal_xy(SRC / "Paper001_4K-JPG_NormalGL.jpg", (0, 0, S, S), 0.6)
nx = wx * WAVE_STRENGTH + gx * GRAIN_STRENGTH
ny = wy * WAVE_STRENGTH + gy * GRAIN_STRENGTH

# Chanfro: na borda a superfície inclina para fora (imagem: +y para baixo -> GL: -dy)
t = np.clip((r - (1 - BEVEL_WIDTH)) / BEVEL_WIDTH, 0, 1) ** 2 * BEVEL_STRENGTH
rr = np.maximum(r, 1e-6)
nx += (dx / rr) * t
ny += (-dy / rr) * t

nz = np.ones_like(nx)
nlen = np.sqrt(nx * nx + ny * ny + nz * nz)
N = np.dstack([nx / nlen, ny / nlen, nz / nlen])

# ---------- Cor (vinil impresso) ----------
art = np.broadcast_to(INK_BLACK, (S, S, 3)).astype(np.float32)

logo = load(SRC / "logo-white-2048.png", "RGBA")
logo = logo.crop(logo.getchannel("A").getbbox())
lw = int(S * LOGO_FRAC)
lh = int(lw * logo.height / logo.width)
logo = logo.resize((lw, lh), Image.LANCZOS)
la = Image.new("L", (S, S), 0)
la.paste(logo.getchannel("A"), ((S - lw) // 2, (S - lh) // 2))
la = to_f(la)[..., None]
vinyl_white = np.array([0xF6, 0xF0, 0xE1], dtype=np.float32) / 255  # off-white levemente amarelado
color = art * (1 - la) + vinyl_white * la

# Sombreamento fixo e sutil do relevo (luz ambiente), sem brilho especular:
# o brilho é dinâmico, feito no navegador.
L = LIGHT / np.linalg.norm(LIGHT)
lambert = np.clip((N * L).sum(axis=2), 0, 1)
shade = 1 + (lambert / L[2] - 1) * BAKED_SHADE
color = np.clip(color * shade[..., None], 0, 1)

# ---------- Saída ----------
OUT.mkdir(parents=True, exist_ok=True)
col_img = Image.fromarray((np.dstack([color, alpha]) * 255 + 0.5).astype(np.uint8), "RGBA")
nrm_img = Image.fromarray(((N * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8), "RGB")

for size in (2048, 1024):
    c = col_img if size == S else col_img.resize((size, size), Image.LANCZOS)
    n = nrm_img if size == S else nrm_img.resize((size, size), Image.LANCZOS)
    c.save(OUT / f"sticker-{size}.webp", quality=90, method=6)
    n.save(OUT / f"sticker-normal-{size}.webp", quality=92, method=6)
    print("ok", size)
