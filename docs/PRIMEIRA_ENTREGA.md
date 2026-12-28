# Caliber Horizon — Primeira Entrega Técnica

Estado: planejamento. Nenhum código de jogo existe ainda.
Data: 28/12/2026.

> **Revisão (28/12/2026):** para entregar o protótipo com APK Android instalável, a engine foi revista de Godot 4.8 .NET para TypeScript + canvas com casca Android (WebView). O núcleo de simulação continua puro e sem engine; o servidor previsto passa a rodar o mesmo núcleo em Node.js. Veja [docs/adr/0001-pilha-web-e-apk-android.md](adr/0001-pilha-web-e-apk-android.md). O restante deste documento descreve o plano original e continua válido como referência de produto, salvo a troca de engine/servidor indicada na ADR.

Este documento cobre: engine, arquitetura, diretórios, tecnologias, multiplayer, terreno destrutível, plano, riscos, dependências externas e critérios do primeiro protótipo.

## 1. Engine escolhida e justificativa

**Engine:** Godot 4.8, edição .NET (C#), com .NET 10 SDK.

Motivos:

- **Licença aberta (MIT):** sem royalties, sem taxa por instalação e sem risco de mudança de licença.
- **Leve para PC e celular:** o pacote exportado é pequeno. Isto ajuda em Android intermediário.
- **Renderização 2.5D:** câmera 3D ortográfica lateral. Veículos são modelos 3D estilizados. O cenário tem camadas de profundidade. A jogabilidade e a física ficam no plano 2D.
- **C# compartilhado:** o mesmo código de simulação roda no cliente Godot e no servidor .NET. Existe uma única implementação da física e das regras.
- **Servidor dedicado:** o Godot exporta modo headless. O servidor principal será .NET puro. A simulação não depende do Godot.

Alternativas consideradas:

- **Unity:** pipeline de console e celular maduro. Rejeitada por ser proprietária, mais pesada e sujeita a custo e mudança de licença. O núcleo C# continuaria reaproveitável se a decisão mudar.
- **Unreal:** forte em 3D, mas pesada para celular intermediário e para um jogo 2D lateral. Rejeitada.
- **Engine própria ou web:** custo alto de manutenção, ou limitações em lojas, controle e desempenho. Rejeitadas.

Limitações conhecidas do Godot 4.8 (fonte: documentação oficial, dez/2026):

- C# em Android e iOS é suportado desde a 4.2, mas ainda é **experimental**. O editor Android não compila C#; a exportação deve sair do PC.
- Exportar para iOS exige um Mac com Xcode.
- A tecnologia de portes para consoles foi doada à Godot Foundation. A disponibilidade geral está prevista para 2027, sujeita à aprovação de cada fabricante. Antes disso, o acesso é por NDA, com serviços da W4 Games ou middleware do portal do fabricante.
- Projetos C# não exportam para web. O jogo não tem alvo web.

Decisão de contenção: o núcleo de simulação não usa APIs do Godot. Se o C# móvel do Godot falhar, a camada de apresentação pode ser trocada sem reescrever a simulação.

## 2. Arquitetura proposta

Arquitetura modular. O jogo é **autoridade no servidor**. O cliente mostra o estado e envia pedidos de ação. O servidor valida e calcula o resultado.

### Peças principais

1. **Núcleo de simulação (`CaliberHorizon.Core`)**: biblioteca C# pura, sem Godot e sem banco. Contém balística, vento, terreno em grade, veículos, suporte e queda, turnos, pontos de ação, combustível, munição, iniciativa, ambiente, regras e validação de ações. Também contém a IA dos bots.
2. **Contratos (`CaliberHorizon.Contracts`)**: mensagens do protocolo e DTOs. Compartilhados entre cliente e servidor.
3. **Cliente Godot (C#)**: cenas, câmera 2.5D, HUD, entrada de mouse, toque e controle, áudio, partículas, adaptação de tela. Recebe eventos e instantâneos do servidor. Em partida offline contra bots, usa o mesmo núcleo em processo.
4. **Servidor (ASP.NET Core, .NET 10)**: monolito modular. Módulos: Contas, Perfis, Progressão, Economia, Inventário, Loja, Partidas, Matchmaking, Ranking e Temporadas, Eventos, Moderação e Chat, Administração.
5. **Banco de dados (PostgreSQL)**: contas, perfis, inventário, histórico, rankings, eventos. Migrações versionadas com EF Core.
6. **Configuração de conteúdo (`content/`)**: veículos, armas, mapas, custos, recompensas e fases de munição em arquivos de dados versionados. O servidor carrega e valida esses arquivos. Mudar balanceamento não exige recompilar os sistemas.
7. **Fila e presença (Redis)**: filas de matchmaking, presença e roteamento de sessões. Pode ser adiado até a etapa 6.

### Regra de ouro da simulação

- A partida roda em passos fixos de 1/60 s.
- O estado crítico usa aritmética de ponto fixo inteiro e tabelas de seno e cosseno. Isto evita diferenças entre processadores x64 e ARM.
- Toda ação passa por um único validador de regras no núcleo.
- O servidor resolve o tiro por inteiro no momento do disparo: calcula a trajetória, colisões, dano, cratera e queda. Depois envia os eventos para os clientes animarem. Assim, não existe divergência de física em tempo real.
- Clientes nunca decidem dano, morte, munição, moeda ou resultado.

### Fluxo de uma partida online

1. Cliente autentica e entra na fila ou em uma sala.
2. O matchmaking monta o grupo e reserva uma sessão na região escolhida.
3. A sessão roda o núcleo, controla o relógio de 60 s e a ordem de iniciativa.
4. O jogador envia um pedido de ação. O servidor valida e responde com o novo estado e os eventos.
5. Ao final, a sessão grava estatísticas, moedas, ranking e histórico.

## 3. Organização de diretórios

```
caliber-horizon/
  README.md
  docs/
    PRIMEIRA_ENTREGA.md
    adr/                      decisões registradas
  content/
    vehicles/                 atributos, armas, custos, desbloqueios
    weapons/
    maps/                     geometria, materiais, clima
    balance/                  PA, fases de munição, recompensas
    missions/  events/  cosmetics/
  src/
    Core/
      CaliberHorizon.Core/    simulação, regras, IA
        Ballistics/ Terrain/ Vehicles/ Turn/ Ammo/ Environment/ Ai/ Rules/
      CaliberHorizon.Contracts/
    Client/                   projeto Godot 4.8 .NET
      project.godot
      scenes/  scripts/  ui/  audio/  assets/
    Server/
      CaliberHorizon.Server/  host e módulos
        Modules/ Accounts/ Profiles/ Economy/ Inventory/ Store/
                 Matchmaking/ GameSessions/ Ranking/ Seasons/
                 Events/ Moderation/ Admin/
        Migrations/
      CaliberHorizon.Server.Tests/
  tests/
    CaliberHorizon.Core.Tests/
  tools/
    balance/                  validação dos arquivos de conteúdo
    ci/                       scripts de build e teste
```

## 4. Tecnologias necessárias

| Área | Tecnologia |
| --- | --- |
| Cliente | Godot 4.8 (.NET), C# |
| Núcleo e servidor | C# / .NET 10, ASP.NET Core |
| Comunicação | WebSocket seguro (WSS) para partidas; REST para contas, loja e perfis |
| Serialização | JSON no começo; formato binário compacto se necessário |
| Dados | PostgreSQL + EF Core migrations |
| Fila e presença | Redis |
| Autenticação | Senha com Argon2id; sessão com token de acesso e renovação |
| IA | Regras e busca de trajetória dentro do núcleo |
| Arte | Modelos 3D em glTF, feitos em Blender |
| Testes | xUnit no núcleo e no servidor |
| CI | GitHub Actions (build, testes, exportação PC e Android) |
| Observabilidade | Logs estruturados + serviço de erros (a escolher) |

## 5. Estratégia de multiplayer

- **Autoridade:** o servidor executa o núcleo. O cliente só pede ações.
- **Turnos:** relógio de 60 s medido no servidor. Ações recebidas depois do fim do turno são recusadas. Ações já confirmadas permanecem.
- **Baixa dependência de latência:** o tiro é resolvido de uma vez no servidor e transmitido como evento animado. O jogo tolera bem a rede por ser por turnos.
- **Instantâneos:** ao entrar ou reconectar, o cliente recebe o estado completo: veículos, turno, recursos, terreno comprimido e ambiente.
- **Terreno:** o servidor envia cada deformação como evento determinístico. O cliente aplica o mesmo algoritmo. O instantâneo completo corrige qualquer divergência.
- **Matchmaking automático:** filas por modo e região. A faixa de habilidade começa estreita e aumenta com o tempo de espera. Considera latência estimada, região, preferência de crossplay e formato de equipe. A habilidade usa classificação por modo (Glicko-2). O nível da conta não entra na conta.
- **Crossplay:** ligado por padrão e respeitado na fila. Contas, progresso e cosméticos ficam no servidor e valem em qualquer plataforma.
- **Regiões:** América do Sul, América do Norte, Europa, Ásia e Oceania. A escolha do provedor de hospedagem fica para a etapa 6. Sessões rodam na região mais próxima; se não houver partida possível, o servidor amplia a região com aviso de latência.
- **Desconexão:** a vaga fica reservada por 90 s (configurável). Um bot assume o veículo e segue as mesmas regras. O bot nunca preenche vaga em partida ranqueada; se o jogador não volta, a equipe decide por desistência. Ao reconectar, o jogador retoma o veículo no estado atual.
- **Abandono ranqueado:** sair de propósito gera banimento das filas ranqueadas até o fim da temporada. Quedas de rede não contam como abandono automático. O sistema grava eventos de desconexão, reconexão e saída para análise.
- **Segurança:** toda ação é validada no servidor: PA, combustível, munição, tempo, posição, alcance e estado. Limite de taxa por conexão. Nenhum valor de moeda, estatística ou ranking vem do cliente.

## 6. Estratégia para terreno destrutível

O terreno é uma **grade de células** de 2 × 2 unidades de mundo. Mapa médio: 2400 × 1350 unidades, ou 1200 × 675 células. Cada célula guarda um material: vazio, terra, areia, gelo, metal, concreto, rocha dura (indestrutível).

- **Destruição real:** uma explosão reduz a vida das células dentro do raio. A dureza do material e a distância reduzem o corte. Células indestrutíveis não somem. A grade resultante é a colisão e a linha de visão oficiais.
- **Persistência:** o servidor registra cada deformação como evento (posição, raio, força, material) e aplica na grade. O estado dura até o fim da partida. Nova partida começa do mapa original.
- **Efeitos no jogo:** projéteis colidem com células. A linha de visão muda. Veículos perdem apoio e podem cair, sofrer dano de queda e mudar de ângulo. Movimento respeita inclinação e terreno vazio.
- **Visual 2.5D:** o terreno é um plano 3D com textura de recorte por transparência. Um shader pinta o material, bordas e ruído. A grade visual é dividida em blocos de 64 × 64 células; só os blocos alterados são atualizados na placa de vídeo. O relevo 2.5D vem de camadas de fundo, luz e sombras, não de malha 3D.
- **Limites configuráveis:** raio máximo, células alteradas por explosão, partículas por efeito, efeitos simultâneos, blocos atualizados por quadro. Esses limites mudam só o visual e os valores altos, nunca as regras da partida.
- **Desempenho móvel:** a grade inteira ocupa cerca de 0,8 MB em bytes. Consultas de colisão e visão são O(1) por célula. A atualização visual é por blocos sujos. O custo por explosão é proporcional à área do raio.
- **Consistência:** o mesmo algoritmo de corte roda no servidor e no cliente, com inteiros. O cliente nunca calcula dano a partir da própria grade. Se houver divergência visual, o instantâneo do servidor prevalece.

## 7. Plano de desenvolvimento

Cada etapa só avança depois de a anterior passar nos seus critérios.

**Etapa 1 — Fundação.** Projeto Godot, solução .NET, repositório, cena de teste, câmera com zoom, um veículo de teste, um mapa de teste em grade, exportação simples para Windows. Teste de fumaça de exportação Android com C# nesta etapa.

**Etapa 2 — Combate.** Mira por ângulo (0°–180° com limites do veículo), potência contínua 0%–100%, disparo, física balística, vento, colisão, explosão, dano, vida, morte, destruição persistente do terreno, queda de veículo, câmera de acompanhamento. Resultado: partida local jogável entre dois controles locais.

**Etapa 3 — Economia de turnos.** Pontos de ação, combustível, munição com fases, iniciativa, cronômetro de 60 s, ordem de turnos na tela. Resultado: primeiro protótipo contra bot.

**Etapa 4 — Veículos.** 12 veículos, 24 armas, atributos, habilidades, dados em `content/`, testes de equilíbrio.

**Etapa 5 — Inteligência artificial.** Quatro dificuldades, personalidades, gestão de recursos, eventos ambientais, completo de partidas.

**Etapa 6 — Multiplayer.** Servidor, protocolo, sessões, matchmaking, salas personalizadas, reconexão, bot substituto, regiões.

**Etapa 7 — Progressão.** Contas e visitantes, vínculo sem perda de progresso, níveis, moedas, desbloqueios, estatísticas, inventário, personalização.

**Etapa 8 — Competitivo.** Ranking por modo, divisões, temporadas de dois meses, recompensas, penalidade de abandono, fila ranqueada.

**Etapa 9 — Conteúdo.** Mapas adicionais, eventos, loja, passe, cosméticos, compras reais diretas.

**Etapa 10 — Polimento.** Interface final, áudio, animações, acessibilidade, otimização, testes em dispositivos, preparação para lojas.

## 8. Riscos técnicos

| Risco | Efeito | Mitigação |
| --- | --- | --- |
| C# em Android/iOS ainda é experimental no Godot | Pode travar o alvo móvel | Teste de fumaça Android já na etapa 1. Núcleo sem dependência do Godot permite trocar só a apresentação. |
| Consoles só em 2027 e com aprovação do fabricante | Console fora do lançamento inicial | Planejar PC e Android primeiro. Não prometer data de console. |
| Divergência entre cliente e servidor | Trapaça ou resultados diferentes | Servidor autoritativo, ponto fixo, tiro resolvido de uma vez, testes de replay com hash. |
| Custo de terreno e partículas em celular | Queda de quadros | Blocos visuais, limites configuráveis, teste em aparelho intermediário. |
| Volume de arte 3D (12 veículos, mapas, cosméticos) | Atraso | Guia de estilo e biblioteca de peças reutilizáveis. Protótipo com dois veículos de teste. |
| População pequena no lançamento | Filas ranqueadas vazias | Preenchimento com bots só em casual. Ampliar faixa e região na fila. |
| Exploração de recompensas com bots | Economia quebrada | Recompensas de bot limitadas e sem duplicação. Moedas de ranked e eventos dependem de contas e regras no servidor. |
| Escopo muito grande | Projeto inacabado | Etapas com critérios. Nada da etapa seguinte antes de fechar a atual. |
| Propriedade intelectual | Risco legal | Universo, nomes, arte e som originais. Nenhum arquivo de GunBound. Revisão de originalidade. |
| Privacidade (LGPD) e políticas de lojas | Bloqueio de publicação | Dados mínimos, conta de visitante, política de privacidade antes do beta. |

## 9. Dependências externas

Nada abaixo está contratado ou configurado, exceto o repositório GitHub.

- **Godot 4.8 .NET e .NET 10 SDK** — gratuitos.
- **Android SDK e JDK** — gratuitos, para exportar Android.
- **macOS com Xcode** — necessário para iOS.
- **SDKs e aprovação dos fabricantes de console** (Sony, Microsoft, Nintendo) — exigem cadastro, NDA e aprovação. Portes do Godot para console: disponibilidade geral prevista para 2027.
- **Hospedagem regional de servidores** — a escolher na etapa 6. Inclui PostgreSQL e Redis gerenciados.
- **Serviço de envio de e-mail** — para confirmação de conta e recuperação de senha.
- **Serviço de monitoramento de erros** — a escolher.
- **Lojas e pagamentos:** Steam, Google Play e App Store, mais meio de pagamento direto no PC, se houver compra cosmética no launcher. Exigem contas de desenvolvedor e contratos.
- **Ferramentas de arte e som:** Blender e ferramentas de áudio. Produção própria.
- **GitHub Actions** — CI.

## 10. Critérios de sucesso do primeiro protótipo

O protótipo corresponde ao fim da etapa 3. Ele está aprovado quando todos os itens forem demonstrados:

1. Build Windows abre e permite jogar uma partida completa 1 contra 1 contra um bot, com dois veículos de teste vindos de `content/`.
2. Um disparo percorre trajetória calculada com gravidade e vento. Vento diferente muda o ponto de queda; isto é provado por teste automático.
3. O projétil colide com terreno e veículos. A explosão causa dano por distância e reduz a vida até a eliminação.
4. A explosão remove células do terreno. O buraco permanece até o fim da partida. Uma nova partida restaura o mapa.
5. Um veículo sem apoio cai e sofre dano de queda. O terreno alterado muda trajetórias e linha de visão.
6. Ângulo de 0° a 180° dentro dos limites do veículo e potência contínua de 0% a 100%, com ajuste preciso.
7. Turno de 60 s encerra sozinho no servidor de partida local. PA, combustível e munição são consumidos e não podem ficar negativos. A iniciativa define a ordem e é mostrada na tela.
8. O bot completa a partida usando só ações legais e os mesmos recursos do jogador.
9. O HUD mostra vida, vento, ângulo, potência, combustível, PA, munição, cronômetro, ordem de iniciativa e minimapa.
10. Testes unitários do núcleo passam: balística, colisão, corte de terreno, dano, economia de turno e determinismo por repetição com hash.
11. Exportação Android com C# foi testada em um aparelho intermediário. Se falhar, a decisão de engine é revista antes de seguir.

Fora do primeiro protótipo: 12 veículos, 24 armas, multiplayer online, contas, economia, ranking, eventos e loja.
