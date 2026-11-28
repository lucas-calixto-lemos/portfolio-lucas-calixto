# portfolio-lucas-calixto

Portfólio pessoal de Lucas Calixto.

## Desenvolvimento

Site estático, sem build. Para ver localmente, na pasta do projeto:

```
python -m http.server 8000
```

e abra http://localhost:8000/. Depois de salvar uma alteração, recarregue (Ctrl+F5 se o cache segurar CSS/JS).

Fluxo de branches: `main` (publicado) ← `develop` (integração) ← uma `feature/<nome>` por funcionalidade,
criada a partir da `develop` e juntada de volta nela quando aprovada.

## Hero: espiral e nome

- **Espiral** (`assets/js/spiral-lines.js`, WebGL): o scroll leva a câmera para dentro das camadas até o
  enquadramento máximo (`zoomMax`), enquanto o centro escuro desliza na horizontal até `centerEndX` (30% da largura).
  A chegada é amortecida (`endSmoothing` e a curva `landing`). Ao atingir o zoom máximo dispara o evento
  `spiral:arrive`; ao voltar abaixo de `leaveAt`, `spiral:leave`. `?modo=imagem` abre a versão antiga, com a foto.
- **Nome** (`assets/js/title.js`): letras retrofuturistas desenhadas como caminhos SVG, em metal (`metal: "bronze"`
  ou `"prata"`), com reflexo e inclinação que seguem o mouse. Aparece com `spiral:arrive`, centralizado no centro escuro.
- **Ponteiro**: bolinha branca de 8 px, definida em CSS no `index.html`.
- **Depuração**: `?p=0.5` fixa o progresso do scroll (0 a 1); `?p=1` mostra o estado final, com o nome.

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
