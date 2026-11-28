# portfolio-lucas-calixto

Portfólio pessoal de Lucas Calixto.

## Adesivo

`assets/img/sticker-*.webp` (cor) e `sticker-normal-*.webp` (relevo) são gerados por `tools/build_sticker.py`
(requer `pip install pillow numpy`). A luz que segue o mouse é feita em WebGL por `assets/js/sticker.js`;
os ajustes ficam no objeto `CONFIG`. Para testar uma posição fixa da luz: `?light=x,y` (centro `0,0`, raio `1`).
As imagens-fonte de alta resolução ficam em `tools/_src/`, fora do git.

## Créditos e licenças

- **Foto da espiral** "A Night on the Town", Terry Kearney, Wikimedia Commons, CC0 (domínio público). Processada por `tools/build_spiral.py` em `assets/img/spiral-polar.webp`.

- **Texturas de papel** Paper001 e Paper003, [ambientCG](https://ambientcg.com), CC0.
- **three.js** 0.187.0, licença MIT (`assets/vendor/three/LICENSE`).
- **Fonte** Glacial Indifference, Hanken Design Co., SIL Open Font License 1.1 (`assets/fonts/OFL-GlacialIndifference.txt`).
- **Fonte** Simonetta, BrownFox, SIL Open Font License 1.1 (`assets/fonts/OFL-Simonetta.txt`).
