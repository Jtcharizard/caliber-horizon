# Caliber Horizon

Jogo de artilharia por turnos: veículos, ângulo e potência, vento, terreno destrutível e partidas de até 8 participantes. Universo, nomes, arte e som originais.

## Estado

Versão **0.2.0**: todo o conteúdo de lançamento jogável offline (etapas 1 a 5 do plano) e APK Android instalável.

- Documento técnico: [docs/PRIMEIRA_ENTREGA.md](docs/PRIMEIRA_ENTREGA.md)
- Decisão de engine e empacotamento: [docs/adr/0001-pilha-web-e-apk-android.md](docs/adr/0001-pilha-web-e-apk-android.md)

A pilha é TypeScript + Canvas 2D no cliente, núcleo puro em TypeScript e casca Android (WebView). O núcleo de simulação não depende de engine, canvas nem Android.

## O que já funciona

**Conteúdo**

- 12 veículos originais: Lince, Baluarte, Corsel, Vespa, Muralha, Trovão, Tatu, Falcão, Pantera, Titã, Lontra e Fênix. Cada um tem vida, raio, faixa de mira, combustível, escalada e 2 armas próprias.
- 24 armas (2 por veículo): a primeira tem uso livre (∞); a segunda tem 1 a 3 cargas por partida, com mais dano e/ou cratera.
- 5 mapas de 2400 × 1350 unidades, cada um com bioma, materiais e vento próprios: Vale do Horizonte, Dunas de Cobre, Geleira Uivante, Complexo Ferro (com pontes de metal e concreto) e Cânion Rubro.
- Todo o balanceamento vem de `content/` (JSON validado): veículos, armas, mapas e economia.

**Regras e combate**

- Física balística em ponto fixo, passo fixo de 1/60 s, arco com gravidade e vento sorteado por turno (vento por mapa em `windPercent`).
- Mira por ângulo (0,5°) e potência (0,5%), com limites por veículo.
- Disparo, impacto em terreno ou veículo, explosão, dano por distância e cratera persistente com 7 materiais.
- **Queda de veículos**: depois de uma explosão, o veículo sem apoio cai até o solo seguinte e sofre dano de queda (pode ser destruído).
- **Economia de turno**: 2 pontos de ação por turno; mover custa 1 PA e combustível pela distância percorrida (limitado por escalada, borda do mapa e combustível); disparar custa 1 PA e encerra o turno; passar a vez encerra sem tiro. Nada fica negativo.
- **Munição**: cargas por partida, arma vazia não pode ser selecionada e o veículo volta para a arma livre.
- **Iniciativa**: ordem sorteada por semente, mostrada na tela; o jogador começa.
- Relógio de 60 s por turno; tempo esgotado passa a vez.
- Modos: duelo 1v1, equipes 2v2/3v3/4v4 e todos contra todos com 2 a 8 participantes. Vitória por equipe (ou último veículo vivo), derrota e empate.
- Bots com 4 níveis (Fácil, Normal, Difícil, Especialista): testam candidatos na mesma simulação da partida, escolhem arma/ângulo/potência, economizam munição limitada, evitam dano em aliados e têm ruído de mira menor conforme o nível.

**Cliente**

- Menu com modo, dificuldade dos bots, mapa e os 12 veículos em cartões com miniatura desenhada pelo próprio renderizador.
- HUD com escalação dos dois lados (você e aliados à esquerda, oponentes à direita), vida, cronômetro, vento, turno, ordem de iniciativa, munição das duas armas, ângulo, potência, combustível, PA e botão de passar.
- Câmera com zoom que segue o veículo da vez, o projétil em voo e a explosão.
- Minimapa com terreno, crateras e posição dos veículos.
- Arte procedural: 12 silhuetas de veículos com esteiras, casco, torre, canhão, antena e aletas; cenários por bioma (vale ao pôr do sol, dunas, aurora na geleira, indústria com chaminés, mesas do cânion); clima animado (brasas, neve, poeira, faíscas); crateras com textura, borda iluminada e estratos; explosões com clarão, ondas de choque, detritos, fumaça, tremor de tela e números de dano; destroços fumegantes.
- Sons sintetizados em tempo real (WebAudio), sem arquivos externos; botão de ligar/desligar.

**Progressão (offline, local)**

- Perfil salvo no aparelho: nível, XP, créditos, vitórias, batalhas, dano total.
- Recompensas ao fim da partida: créditos (base + dano causado) e XP; sobe de nível ao completar XP.
- Garagem com 7 pinturas cosméticas (Padrão e 6 temas). Só mudam a aparência. Compra com créditos ganhos jogando; não há moeda premium nem compra real.
- Nível e créditos não dão vantagem de combate.

## O que ainda não existe

- Multiplayer online, contas em servidor, matchmaking, salas, reconexão de 90 s, ranking, divisões e temporadas. Dependem de servidor hospedado (Node + PostgreSQL + Redis, conforme o plano) e não foram implementados.
- Compras reais, publicação nas lojas e políticas de privacidade.
- Seleção de idioma (só pt-BR) e suporte a controle.
- Ajuste de sensibilidade/balanço com base em muitos jogadores reais.

## Rodar

Requisitos: Node.js 24+ (executa TypeScript direto nos testes).

```bash
npm install
npm test              # 21 testes do núcleo
npm run typecheck     # checagem de tipos
npm run build:web     # gera build/web (cliente empacotado)
npm run serve         # http://localhost:3000
```

## Gerar o APK

Requisitos: JDK 17+ e Android SDK com `build-tools;34.0.0` e `platforms;android-34`.

```bash
ANDROID_HOME=/caminho/do/sdk JAVA_HOME=/caminho/do/jdk npm run build:apk
# saída: dist/caliber-horizon-0.2.0-debug.apk
```

O APK é de depuração, assinado com chave local (`android/debug.keystore`, fora do git). Não pede internet: o jogo roda offline. Para instalar, ative "instalar de fontes desconhecidas" no aparelho.

## Teste no emulador Android e correções de WebView

O APK foi instalado e jogado num emulador Android 9 (API 28, x86_64, sem aceleração por hardware) com WebView 66. As correções de compatibilidade continuam no projeto:

- `game.js` sai em ES2015 (`tools/build-web.mjs`), porque o WebView 66 não entende `??` nem `?.`.
- O CSS não depende de `inset` nem de `gap` em flex; usa `top/right/bottom/left` e margens.
- A `MainActivity` usa camada de software (`LAYER_TYPE_SOFTWARE`) e armazenamento DOM ligado (`setDomStorageEnabled(true)`), necessário para o perfil local.
- O terreno é pintado por pixels com `putImageData`.
- Erros de script aparecem na tela (`#fatal`) em vez de tela em branco.
- O áudio é opcional e protegido: se o WebView não tiver WebAudio, o jogo segue em silêncio.

## Baixar o APK

Página de download: https://caliber-horizon-apk-0k6dpg-preview.freebuff.site

Link direto do arquivo: https://caliber-horizon-apk-0k6dpg-preview.freebuff.site/caliber-horizon-0.2.0-debug.apk

A página fica em `site/` e é publicada como site estático. O APK em `site/assets/` precisa ser recopiado de `dist/` a cada versão nova.

## Estrutura

```
content/            dados versionados: balance.json, vehicles.json, weapons.json, cosmetics.json, maps/
src/core/           núcleo puro: fixed, rng, content, terrain, ballistics, ai, match
src/client/         cliente web: index.html, style.css, main.ts, renderer.ts, art.ts, profile.ts, audio.ts
android/            casca Android: manifesto, MainActivity.java, ícone e tema
tests/core/         testes do núcleo (node --test)
tools/              build-web.mjs, serve.mjs, build-apk.sh
site/               página pública de download do APK
docs/               PRIMEIRA_ENTREGA.md, adr/
```

## Escopo do lançamento (plano mestre)

- 12 veículos originais, cada um com 2 armas exclusivas (24 armas) — feito.
- Modos: duelo 1v1, equipes 2v2/3v3/4v4, todos contra todos — feito offline contra bots.
- Física autoritativa no servidor, crossplay ligado por padrão, 5 regiões — pendente de servidor online.
- Progressão apenas cosmética; moeda única, sem moeda premium — feito localmente.
- Plataformas: Windows PC (navegador) e Android primeiro.

## Propriedade intelectual

Todos os nomes, veículos, armas, mapas, arte e som são originais deste projeto. Nenhum arquivo, nome ou personagem de outros jogos é usado.

Este repositório tem licença proprietária: **todos os direitos reservados** (veja [LICENSE](LICENSE)). O código ficou público apenas para visualização. Não é permitido copiar, modificar, redistribuir ou usar em outros projetos sem permissão por escrito do autor.
