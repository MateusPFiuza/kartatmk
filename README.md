# Corrida Atômika

Mini game de kart em pixel art do **Geração Atômika 2026** (Colo de Deus, 11 a 13 de dezembro). Vertical, para celular,
jogado com um dedo. Site estático: o app do evento só abre o link.

- 9 pilotos (4 santos e 5 da line-up), cada um com 14 pontos em 4 atributos.
- 3 fases: Órbita (fácil), Nebulosa (média) e Cinturão de Asteroides (difícil). 8 karts por corrida.
- 5 power-ups: Turbo Foguete, Escudo de Luz, Cometa, Mini Buraco Negro e Pulso Solar.
- Pontos por posição somam na classificação geral e definem o pódio final.
- Tudo original: arte gerada por script (com retratos e fundos pintados pelo Codex a partir de descrições originais),
  música e efeitos sintetizados com Web Audio. Nenhum asset de terceiros.

## Jogar no computador

```bash
npm start
```

Abra http://127.0.0.1:8080/. Teclado: setas para dirigir, espaço para usar o item, Esc para pausar.
No celular: arraste o dedo para os lados (o movimento é relativo ao ponto onde o dedo tocou), o kart acelera sozinho e o
botão grande "Item" fica no canto inferior direito (dá para dirigir com um dedo e usar o item com outro).

## Publicar

É um site estático (sem build): publique a pasta inteira (por exemplo GitHub Pages ou Firebase Hosting) e cadastre o link
no admin do app do evento. Não há chaves nem segredos no repositório.

## Estrutura

```
index.html                         página única
src/games/corrida-atomika/
  engine/    lógica pura, sem DOM: pista, física, IA, itens, pontos, campeonato (testável no Node)
  render/    Canvas 2D 180x320: pista pseudo-3D por linha, sprites, HUD, pódio, fonte de pixels
  audio/     chiptune e efeitos com Web Audio (só depois do primeiro toque)
  ui/        telas, controle por toque e teclado, ranking, carregamento de dados e assets
  data/      characters.json, phases.json, items.json, points.json (editáveis)
  assets/    atlas.png + atlas.json, bg-<fase>.png, icon.png (gerados)
tools/       generate_assets.py (arte), balance.mjs (equilíbrio), serve.mjs (servidor local)
tests/       unit/ (node --test), e2e/ (Playwright: fluxo e desempenho)
supabase/    migração proposta para o ranking online (não aplicada)
```

## Como adicionar ou trocar um personagem

1. Em `src/games/corrida-atomika/data/characters.json`, adicione um objeto com `id` (minúsculas e hífens), `name`,
   `shortName`, `initials`, `kind` (`saint` ou `lineup`), `enabled`, `kartColor`, `accentColor` e `stats`.
2. Os 4 stats vão de 1 a 5 e **somam 14** (o teste unitário confere).
3. Rode `npm run assets` para gerar os sprites. Para um santo novo: coloque o retrato pintado em
   `assets/source/portraits/<id>.png` (fundo magenta) e descreva a roupa dele em `head_parts()` de `tools/pilots3d.py`
   e, para os sprites grandes, o kart e a cabeça dele em `tools/chars3d.py`
   (depois rode `python3 tools/generate_chars.py`).
4. Para tirar alguém do jogo sem apagar, use `"enabled": false`. O jogo precisa de pelo menos 8 pilotos ativos.
5. Rode `npm test` (inclui o teste de equilíbrio).

## Como trocar a foto de alguém da line-up

1. Coloque a foto em `assets/source/photos/<id>.jpg` (exemplo: `thayna-azevedo.jpg`), com rosto de frente no alto da foto.
2. Rode `npm run assets` (Python 3 com Pillow e numpy). O script recorta, reduz por vizinho mais próximo, limita a 16 cores dentro
   da paleta global e aplica o contorno de 1 px. O resultado vai para o atlas.
3. Sem foto, o personagem aparece com um capacete com as iniciais. Se o atlas faltar, o jogo mostra as iniciais.

As fotos só devem entrar com autorização da pessoa. Só o retrato de 64x64 é publicado.

## Arte

Toda a arte sai de `python3 tools/generate_assets.py` (Python 3 com Pillow e numpy). A direção é a dos jogos de kart dos
anos 90: karts "gordinhos" com cara de pré-renderizados, cores vivas, piloto grande e cenários com profundidade, sem copiar
nenhum personagem, kart, item, pista ou HUD de jogo existente.

- **Sprites 3D em pixel art** (`tools/sprite3d.py`): cada kart, piloto, caixa, asteroide, ícone de item e planeta é um
  conjunto de primitivas 3D (esferas, caixas, cilindros). Um raio por pixel acha a superfície e a luz vira 4 tons de uma
  rampa de cores (sombra puxando para roxo, luz para amarelo) mais um brilho nas peças lisas. Depois vêm o contorno de 1 px
  e o limite de 16 cores por sprite (o gerador falha se passar disso).
- **Modelos** (`tools/pilots3d.py`): o kart e as roupas dos 4 santos (Santa Faustina: hábito preto, véu preto e touca
  branca; Santa Teresa: sári branco com 3 faixas azuis; São João Paulo II: batina branca, murça e solidéu; São Francisco:
  hábito marrom com cordão, tonsura e barba). A line-up usa capacete com as cores do kart. Objetos em `tools/props3d.py`.
- **Quadros**: corrida 30x32 (`c`, `l`, `r`, `spin0` a `spin3`), pódio 48x64 (4 poses de comemoração), caixa de item e
  asteroide com 4 quadros girando, buraco negro com 4 quadros, cometa e chamas do turbo com 2.
- **Personagens grandes** (`python3 tools/generate_chars.py`, uns 3 minutos): gera `assets/chars.png`, que substitui no jogo
  os karts, o pódio e os retratos do atlas antigo. Cada piloto tem carroceria e acessórios próprios em `tools/chars3d.py`
  (`kart_*` e `head_*`/`helmet_*`), desenhados por `tools/splat3d.py` (sombra, oclusão, brilho e 6 tons por material).
  Quadros: corrida 72x72 (`c`, `l1`, `l2`, `r1`, `r2`, `air`, `spin0` a `spin7`), pódio 72x96, retrato 96x96 (de
  `assets/source/portraits-v2/`) e balões `emote_*` 20x20.
- **Fontes pintadas** em `assets/source/` (geradas com o Codex a partir de descrições originais, uma imagem por pedido):
  `portraits/<id>.png` (retratos dos santos, fundo magenta) e `backgrounds/bg-<fase>.png` (fundos das 3 fases e do pódio).
  O gerador recorta, reduz por BOX, limita as cores sem pontilhado, aplica o contorno e faz os fundos emendarem na
  horizontal. Se uma fonte faltar, entra o desenho procedural.
- **Folha para aprovação**: `python3 tools/art_sheet.py` gera `docs/screenshots/pilotos.png` (os 9 pilotos); com
  `quadros` ou `silhueta` mostra todos os quadros ou só as sombras. Comparação com a versão anterior em `docs/screenshots/antes-depois.png`.

## Como ajustar stats, pontos e itens

- **Stats**: `characters.json`. Efeito: `valor = a + b × stat`, com os coeficientes em `phases.json > physics.formulas`
  (e `phases[].physics.formulas` para mudar só numa fase). Padrão da especificação: velocidade 0,94 + 0,02, aceleração
  0,8 + 0,1, controle 0,85 + 0,07, velocidade mantida ao bater 0,45 + 0,07, atordoamento 1,2 − 0,12 s.
- **Pontos**: `points.json > byPosition` (1º ao 8º). Desempate pelo menor tempo total.
- **Itens**: `items.json`. `brackets` define os pesos por faixa de posição; `items` define duração, força e alcance.
  O Pulso Solar nunca sai antes de `minPosition` (6º).
- **Pistas**: `phases.json`. Cada fase tem `segments` (comprimento e curvatura), largura, faixas de turbo, poeira, asteroides,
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
`?tutorial=0` (nunca mostra as dicas da primeira corrida) e `?tutorial=1` (sempre mostra).

Dicas da primeira corrida: aparecem na pista na fase 1 (largada turbo, arrastar, caixas, botão do item). O jogador pode
pular a qualquer momento; isso fica salvo em `localStorage` (`corrida-atomika:tutorial`). O botão "Como jogar" do título
mostra o resumo e liga as dicas de novo.

## Ranking

Hoje o ranking fica no aparelho (o jogo não tem login). A integração com o Supabase está pronta e desligada: veja
[docs/RANKING.md](docs/RANKING.md).
