# ADR 0001 — Pilha web (TypeScript + canvas) e APK Android por WebView

Data: 28/12/2026
Estado: aceita (revê a engine da primeira entrega)

## Contexto

A primeira entrega escolheu Godot 4.8 .NET (C#). Na sequência, o pedido passou a ser uma
primeira versão jogável **com APK instalável**. O ambiente de desenvolvimento permite
baixar JDK e Android SDK, mas não tem Godot, templates de exportação .NET nem editor
para gerar o APK. Além disso, a exportação C# para Android do Godot é experimental e não
pode ser verificada aqui.

## Decisão

1. **Núcleo de simulação** continua sendo uma biblioteca pura, sem engine e sem UI, agora em
   **TypeScript** (`src/core`). Mantém o que já estava definido: passos fixos de 1/60 s,
   aritmética de ponto fixo inteira com tabela de seno e cosseno, tiro resolvido por inteiro
   no momento do disparo, terreno em grade e configuração vinda de `content/` em JSON.
   Como o núcleo é puro e sem dependências, o servidor futuro poderá rodá-lo em Node.js
   (mesma linguagem, mesmo código) — a autoridade continua no servidor.
2. **Cliente** em TypeScript + Canvas 2D (`src/client`), sem bibliotecas de UI. Roda no
   navegador (PC e pré-visualização) e dentro de um WebView no Android.
3. **Android**: casca própria em Java (`android/`) com um WebView que carrega o cliente
   empacotado em `assets/www` (funciona offline, sem permissão de internet). APK montado
   por `tools/build-apk.sh` com aapt2 + javac + d8 + zipalign + apksigner, sem Gradle.
4. O servidor .NET/ASP.NET Core da primeira entrega **não** foi mantido; se e quando a
   etapa 6 começar, o núcleo TypeScript roda em Node.js e os módulos de contas/economia
   podem ser um monólito modular Node + PostgreSQL + Redis.

## Motivos

- Entrega o APK instalável agora, com ferramentas verificadas neste ambiente.
- Um só idioma e um só núcleo entre cliente e servidor; testes rodam com `node --test`.
- O cliente web também roda no PC sem empacotamento extra (navegador), cobrindo o alvo PC.
- O núcleo não depende de canvas, DOM nem Android: trocar a apresentação continua barato.

## Trade-offs aceitos

- Perde-se o 3D ortográfico do Godot; o visual 2.5D vem de camadas de fundo, luz e sombras
  no canvas. Para artilharia 2D lateral isso não limita a jogabilidade.
- Desempenho no Android depende do WebView do aparelho (Chrome atual em Android 8+).
- Publicação em lojas exigirá empacotamento AAB e chave de release próprios; o APK atual é
  de depuração, assinado com chave local.
- Godot continua uma alternativa se, mais adiante, o projeto precisar de 3D real ou de
  portes nativos para console; o núcleo teria de ser reescrito em C# nesse caso.
