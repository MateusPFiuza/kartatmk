# Corrida Atomika

Mini game de kart em pixel art do **Geração Atomika 2026** (Colo de Deus, 11 a 13 de dezembro). Vertical, para celular,
jogado com um dedo. Site estático: o app do evento só abre o link.

- 9 pilotos (4 santos e 5 da line-up), cada um com 14 pontos em 4 atributos.
- 4 fases: Aparecida (fácil, com trechos de rio e de voo), Órbita (fácil), Nebulosa (média) e Cinturão de Asteroides (difícil). 8 karts por corrida.
- 8 itens: Turbo Foguete, Escudo de Luz, Cometa, Mini Buraco Negro, Pulso Solar, Trio de Cometas, Ímã de Plasma e Núcleo Atômico.
- 9 poderes, um por piloto, cada um com regra e efeito visual próprios, e um combo que premia manobras em sequência.
- Pontos por posição somam na classificação geral e definem o pódio final.
- Tudo original: arte gerada por script (com retratos e fundos pintados pelo Codex a partir de descrições originais),
  música e efeitos sintetizados com Web Audio. De fora vêm só peças da arte oficial do evento e o desenho das letras (ver Arte).

## Jogar no computador

```bash
npm start
```

Abra http://127.0.0.1:8080/. Teclado: setas para dirigir, espaço para o item, seta para cima para o poder, Esc para pausar.

Tudo com um dedo; o kart acelera sozinho:

| Gesto | O que faz |
| --- | --- |
| Arrastar para os lados | o kart vai para onde o dedo vai |
| Arrastar para dentro da curva e segurar | derrapa e carrega: faísca azul, laranja e rosa |
| Soltar o dedo na derrapagem | turbo, maior quanto mais carga |
| Ficar atrás de alguém e sair para o lado | vácuo: ganha velocidade |
| Toque rápido, ou botão da direita | usa o item |
| Toque no ar, depois de uma rampa | manobra, que vira turbo ao aterrissar |
| Deslizar para cima, ou botão da esquerda | poder do piloto, quando o medidor de luz enche |

**Vácuo**: atrás de outro kart a velocidade sobe na hora (até 13%); com o vácuo cheio, sair para o lado solta um impulso. Só vale 5 s depois da largada.
**Itens por posição**: quanto mais atrás, melhor o item. A distância até o líder conta como posições a mais (`gapSteps` em `items.json`).
**Trechos especiais** (`zones` em `phases.json`): `water` (o kart boia, ondas viram rampas) e `air` (asas abertas, aros de luz dão turbo, sem borda de pista).

**Direção no toque**: o kart anda para o lado o quanto o dedo anda e para quando ele para. A curva não empurra o jogador que usa o toque. As luzes da pista, a derrapagem e passar raspando num asteroide enchem o
medidor.

**Combo**: derrapagem, manobra, vácuo, raspão e acertar alguém com um cometa somam se vierem em até 4 s uma da outra. Em 3, 5, 7 e 9 sai um turbo.

| Piloto | Poder | O que faz |
| --- | --- | --- |
| Santa Faustina | Raios da Misericórdia | escudo e dois raios que desfazem os perigos e abrem caminho |
| Madre Teresa | Mãos que Servem | puxa luzes e caixas próximas, ganha um turbo |
| São João Paulo II | Não Tenhais Medo | o kart cresce, fica invencível e quebra asteroides |
| São Francisco | Irmão Vento | voa com as pombas por cima de tudo |
| Thayná | Onda Rosa | três anéis de energia que freiam quem alcançam |
| Guilherme | Foguete Rubro | velocidade máxima e rastro de fogo |
| Charles | Vento Laranja | três redemoinhos para a frente |
| Emerson | Força Violeta | três átomos em órbita protegem e derrubam |
| João Cláudio | Maré Verde | uma onda empurra todos para os lados |

## Publicar

É um site estático (sem build): publique a pasta inteira (por exemplo GitHub Pages ou Firebase Hosting) e cadastre o link
no admin do app do evento. Não há chaves nem segredos no repositório.

## Estrutura

```
index.html                         página única
src/games/corrida-atomika/
  engine/    lógica pura, sem DOM: pista, física, IA, itens, pontos, campeonato (testável no Node); moves.js tem derrapagem, salto e vácuo; powers.js tem os poderes, os itens especiais e o combo
  render/    Canvas 2D em tela cheia (view.js): câmera baixa atrás do kart, relevo, cenário, HUD, pódio, letreiro; power-fx.js desenha os poderes
  audio/     chiptune e efeitos com Web Audio (só depois do primeiro toque)
  ui/        telas, controle por toque e teclado, ranking, carregamento de dados e assets
  data/      characters.json, phases.json, items.json, points.json (editáveis)
  assets/    manifest.json lista os atlas (nome repetido: vale o último); bg-<fase>.png (gerados)
tools/       generate_assets.py, generate_world.py (cenários), generate_sprites.py (pilotos, efeitos e ícones), generate_ui.py (letreiro, abertura e ícones; precisa das fontes, ver Arte), balance.mjs (equilíbrio), serve.mjs (servidor local)
tests/       unit/ (node --test), e2e/ (Playwright: fluxo e desempenho)
supabase/    migração proposta para o ranking online (não aplicada)
```

## Como adicionar ou trocar um personagem

1. Em `src/games/corrida-atomika/data/characters.json`, adicione um objeto com `id` (minúsculas e hífens), `name`,
   `shortName`, `initials`, `kind` (`saint` ou `lineup`), `enabled`, `kartColor`, `accentColor` e `stats`.
2. Os 4 stats vão de 1 a 5 e **somam 14** (o teste unitário confere).
3. Coloque três folhas em `assets/source/sprites/`: `<id>-race.png` (8 quadros), `<id>-podium.png` (4 poses) e
   `<id>-portrait.png`, com fundo magenta ou verde puro, no mesmo arranjo das que já estão lá. Rode
   `python3 tools/generate_sprites.py` (uns 10 s).
4. Para tirar alguém do jogo sem apagar, use `"enabled": false`. O jogo precisa de pelo menos 8 pilotos ativos.
5. Rode `npm test` (inclui o teste de equilíbrio).

## Pessoas reais

Os 5 da line-up foram desenhados em pixel art a partir de fotos enviadas pela organização. As fotos **não** entram no repositório,
que é público no site: só o desenho entra. Use a imagem de alguém apenas com autorização. Para tirar uma pessoa do jogo, `"enabled": false`.

## Arte

A arte sai de `npm run assets` (Python 3 com Pillow e numpy); a interface, de `npm run assets:ui`. A direção é a dos jogos de kart dos
anos 90: karts "gordinhos" com cara de pré-renderizados, cores vivas, piloto grande e cenários com profundidade, sem copiar
nenhum personagem, kart, item, pista ou HUD de jogo existente.

- **Sprites 3D em pixel art** (`tools/sprite3d.py`): cada kart, piloto, caixa, asteroide, ícone de item e planeta é um
  conjunto de primitivas 3D (esferas, caixas, cilindros). Um raio por pixel acha a superfície e a luz vira 4 tons de uma
  rampa de cores (sombra puxando para roxo, luz para amarelo) mais um brilho nas peças lisas. Depois vêm o contorno de 1 px
  e o limite de 16 cores por sprite (o gerador falha se passar disso).
- **Modelos** (`tools/pilots3d.py`): o kart e as roupas dos 4 santos (Santa Faustina: hábito preto, véu preto e touca
  branca; Santa Teresa: sári branco com 3 faixas azuis; São João Paulo II: batina branca, murça e solidéu; São Francisco:
  hábito marrom com cordão, tonsura e barba). Objetos em `tools/props3d.py`.
- **Quadros**: corrida 30x32 (`c`, `l`, `r`, `spin0` a `spin3`), pódio 48x64 (4 poses de comemoração), caixa de item e
  asteroide com 4 quadros girando, buraco negro com 4 quadros, cometa e chamas do turbo com 2.
- **Pilotos, efeitos e ícones** (`python3 tools/generate_sprites.py`): lê as folhas de `assets/source/sprites/`, tira o fundo,
  reduz cada desenho à grade de pixels do jogo sem borrar, limita as cores, aplica o contorno de 1 px e monta `assets/chars.png`, que
  substitui o atlas antigo. O lado direito é o espelho do esquerdo. Quadros: corrida 124x116 com o kart de 80 px, o tamanho dele na
  tela (`c`, `l1`, `lm`, `l2`, `r1`, `rm`, `r2`, `air`, `b` do turbo, `spin0` a `spin7`), pódio 92x118, retrato 112x112, `fx_*`, `item_*` e `emote_*`.
- **Interface** (`tools/generate_ui.py`, peças em `assets/source/ui/`): a identidade oficial do Geração Atomika na grade de pixels do
  jogo. Três faixas (amarelo `#EAB857`, laranja `#E66131`, vermelho `#C92131`), creme `#FFF0E1` e verde quase preto `#1A211D`, tudo
  chapado e com cortes inclinados. O foguete, o peixe no anel, a plaqueta, o 26 de contorno e o desenho do capacete vêm da arte oficial;
  os ícones de item, a luva e o kart foram gerados com o Codex nessa mesma linguagem. As faixas aparecem na abertura, no botão
  principal, na linha de progresso, nas palavras da corrida, na troca de tela e no pódio. A plaqueta é o medidor do poder.
- **Letras**: Sansgeo (tudo) e Andale Mono (etiquetas técnicas). As duas são comerciais e a licença não deixa guardar o arquivo em
  servidor público: **nunca coloque .otf ou .ttf no repositório**. Só entram as letras já desenhadas em pixels no `ui.png`. Para gerar de novo:
  `ATMK_FONT=/caminho/Sansgeo.otf ATMK_FONT_MONO=/caminho/AndaleMono.ttf npm run assets:ui` (Pillow, numpy e fontTools).
  Sem as variáveis o gerador para com um aviso e o `ui.png` atual continua valendo. `npm run assets` gera o resto e não precisa das fontes.
- **Fontes pintadas** em `assets/source/` (geradas com o Codex a partir de descrições originais, uma imagem por pedido):
  `sprites/` (pilotos, efeitos e ícones), `portraits/<id>.png` (retratos do atlas antigo), `backgrounds/bg-podio.png` e `world/` (panorama e objetos de
  cada fase, objetos da pista).
  O gerador recorta, reduz por BOX, limita as cores sem pontilhado, aplica o contorno e faz os fundos emendarem na
  horizontal. Se uma fonte faltar, entra o desenho procedural.
- **Imagem do link compartilhado**: `node tools/share_image.mjs` gera `share.jpg` (1200x630). Texto e endereço ficam nas metas `og:` do `index.html`; ao trocar a imagem, aumente o `?v=`.
- **Folha para aprovação**: `python3 tools/art_sheet.py` gera `docs/screenshots/pilotos.png` (os 9 pilotos); com
  `quadros` ou `silhueta` mostra todos os quadros ou só as sombras. Comparação com a versão anterior em `docs/screenshots/antes-depois.png`.

## Como ajustar stats, pontos e itens

- **Stats**: `characters.json`. Efeito: `valor = a + b × stat`, com os coeficientes em `phases.json > physics.formulas`
  (e `phases[].physics.formulas` para mudar só numa fase). Padrão da especificação: velocidade 0,94 + 0,02, aceleração
  0,8 + 0,1, controle 0,85 + 0,07, velocidade mantida ao bater 0,45 + 0,07, atordoamento 1,2 − 0,12 s.
- **Poderes**: `characters.json > power` (nome, cores e `effect`: rays, serve, giant, flight, wave, rocket, tornado, orbit ou tide).
  A duração fica em `engine/powers.js` (`POWER_SECONDS`) e é o que calibra o equilíbrio.
- **Pontos**: `points.json > byPosition` (1º ao 8º). Desempate pelo menor tempo total.
- **Itens**: `items.json`. `brackets` define os pesos por faixa de posição; `items` define duração, força e alcance.
  O Pulso Solar nunca sai antes de `minPosition` (6º).
- **Pistas**: `phases.json`. Cada fase tem `segments` (comprimento, curvatura e `h`, o relevo), rampas, luzes, cenário (`scenery`), largura, faixas de turbo, poeira, asteroides,
  fileiras de caixas, paleta, música e dica. `cpuSkills` define a força das CPUs por dificuldade.

Depois de qualquer ajuste, rode `npm run balance`: a posição média de cada piloto precisa ficar a até 0,6 da média geral.

## Testes

```bash
npm test          # unitários + equilíbrio (300 corridas por fase, ~10 s)
npm run e2e       # fluxo completo no Pixel 5 emulado, capturas em tests/e2e/output/
npm run perf      # fps com CPU 4x mais lenta
npm run balance   # relatório detalhado do equilíbrio
```

Os testes de navegador usam Playwright (`npm i` instala; o Chromium vem com `npx playwright install chromium`).
Parâmetros de teste na URL: `?autopilot=1` (o kart do jogador dirige sozinho), `?speed=8` (simulação mais rápida), `?seed=N`,
`?phase=0..2` (começa nessa fase), `?tutorial=0` (nunca mostra as dicas da primeira corrida) e `?tutorial=1` (sempre mostra).

Dicas da primeira corrida: aparecem na pista na fase 1 com uma mão animada e no máximo 3 palavras, no
momento em que cada gesto serve. Ficam salvas em `localStorage` (`corrida-atomika:tutorial`). Para rever: Ajuda e depois Jogar.

## Ranking

Hoje o ranking fica no aparelho (o jogo não tem login). A integração com o Supabase está pronta e desligada: veja
[docs/RANKING.md](docs/RANKING.md).
