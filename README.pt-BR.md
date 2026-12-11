<p align="center">
  <img src="assets/icon.png" width="128" alt="Ícone do Almirante: um prompt de terminal sobre os galões da manga de um almirante">
</p>

<h1 align="center">Almirante</h1>

<p align="center"><a href="README.md">🇺🇸 English</a> · 🇧🇷 Português</p>

<p align="center">
  <strong>Gerencie todos os seus projetos, e os agentes de IA trabalhando neles, numa janela só.</strong><br>
  Cada repositório da sua máquina numa barra lateral, com o estado do git, os terminais, os servidores de desenvolvimento e os agentes de código.
</p>

<p align="center">
  <a href="https://github.com/LorhanMelo/almirante/releases/latest"><img src="https://img.shields.io/github/v/release/LorhanMelo/almirante?label=download" alt="Última versão"></a>
  <img src="https://img.shields.io/badge/macOS-11%2B-black" alt="macOS 11+">
  <img src="https://img.shields.io/badge/Windows-experimental-lightgrey" alt="Windows: experimental">
  <img src="https://img.shields.io/badge/Linux-experimental-lightgrey" alt="Linux: experimental">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="Licença MIT"></a>
</p>

<p align="center">
  <img src="assets/screenshot.png" alt="Almirante com a barra de projetos à esquerda e terminais divididos à direita">
  <br><sub><em>As infos dessa imagem são mock data pro print.</em></sub>
</p>

---

Você tem uma dúzia de repositórios. Um está com o servidor de desenvolvimento rodando em alguma aba, dois têm trabalho não commitado que você esqueceu, e o Claude Code está esperando sua resposta num terminal que você não acha. A IDE abre um projeto por vez, e o terminal mostra uma pilha de abas sem saber de qual projeto cada uma é.

**O Almirante é o lugar onde você gerencia tudo isso.** Aponte para as pastas onde você guarda código e ele lista cada projeto com o seu estado. Cada projeto tem os próprios terminais, servidores e agentes de IA, que continuam rodando enquanto você troca de projeto. Quando algo precisa de você, a barra lateral mostra qual projeto é.

> O editor é onde você trabalha em um projeto. O Almirante é onde você fica de olho em todos.

Ele não substitui o seu editor nem o seu agente. Ele abre os dois na pasta certa e acompanha o que cada um está fazendo.

## Para quem é

- Você trabalha em vários repositórios ao mesmo tempo: projetos de clientes, microsserviços, projetos pessoais.
- Você usa agentes de código (Claude Code, Codex, Gemini CLI, Aider…) e muitas vezes tem mais de um rodando.
- Você cansou de caçar, entre as abas do terminal, aquela que está com o servidor rodando.

## Como usar

1. **Escolha suas pastas de código.** Na primeira vez, o Almirante sugere as pastas da sua home que têm projetos; marque as suas ou adicione outras. Ele encontra todos os projetos dentro delas.
2. **Escolha um projeto** na barra lateral, ou aperte ⌘K e digite o nome. O cabeçalho mostra a branch, os arquivos não commitados e os commits à frente/atrás, com botões para abrir no editor e para rodar.
3. **Abra terminais nele.** ⌘T abre um shell já na pasta do projeto, ⌘⇧A inicia o seu agente de IA ali, e ⌘D divide o painel.
4. **Rode o projeto.** O Run (⌘R) inicia os comandos que o Almirante encontrou nos arquivos do projeto, como `npm run dev`, `docker compose up` ou `php artisan serve`, cada um na sua aba. ⌘. para tudo. O menu ao lado do botão roda qualquer comando encontrado e permite mudar o que o Run inicia ou escrever os seus. O Almirante lembra da escolha para aquele projeto.
5. **Troque à vontade.** Os terminais continuam rodando quando você muda de projeto. A barra lateral mostra o estado de cada um:
   - um número: quantos terminais estão abertos, em verde quando o projeto está rodando;
   - um indicador girando: um agente está trabalhando;
   - um ponto cheio: um terminal está chamando você, por exemplo um agente que terminou ou precisa de permissão;
   - um ponto vazado: um terminal imprimiu algo enquanto você estava fora e depois ficou quieto.

   Ao lado do indicador girando e do ponto cheio, um tempo diz há quanto tempo o agente está trabalhando, ou há quanto tempo está esperando por você. A aba de cada terminal mostra as mesmas marcas.
6. **Organize.** Clique com o botão direito num projeto para colocá-lo numa pasta ou escondê-lo. "Running" e "Recent", no topo, deixam à mão os projetos que você está usando.

## Feito para trabalhar com agentes de IA

Agentes de código trabalham por minutos e depois param esperando por você. Com alguns rodando em projetos diferentes, o difícil é saber qual está esperando.

- **Um clique para abrir o agente no lugar certo.** ⌘⇧A inicia o agente na pasta do projeto. O Almirante detecta Claude Code, Codex, Gemini, OpenCode, Amp, Cursor Agent, Copilot e Aider, e você pode configurar qualquer outro comando nas Configurações.
- **Vários ao mesmo tempo.** Dê um agente para cada projeto, ou coloque dois lado a lado em painéis divididos.
- **Veja quem está trabalhando e quem está esperando.** O Claude Code conta ao Almirante o que está fazendo pelo protocolo de status OSC 7501, sem configurar nada: um indicador girando marca o projeto enquanto ele trabalha, e um ponto mais um badge no ícone do app aparecem assim que ele termina ou pede permissão, mesmo que você esteja em outro projeto ou em outro app. Outros agentes ganham o mesmo ponto quando tocam o sino do terminal ou mandam uma notificação.
- **Fique sabendo mesmo em outro app.** Quando um agente termina ou pede algo com o Almirante em segundo plano, uma notificação do sistema diz qual é o projeto, e ao voltar para a janela você cai naquele terminal. O ícone na barra de menus (na área de notificação, no Windows; o Linux ainda não tem) lista todos os agentes trabalhando ou esperando; escolha um para ir direto a ele.
- **Revise o que ele mudou.** ⌘⇧G, ou um clique em "N uncommitted" no cabeçalho, abre o painel de mudanças: cada arquivo alterado desde o último commit, com o diff. Abra um arquivo no editor, descarte as mudanças dele ou faça commit de tudo. Se um agente trabalha no próprio git worktree (`claude -w`), escolha esse worktree no topo do painel.
- **Vá direto ao código citado.** ⌘-clique em qualquer `arquivo:linha` que o agente imprimir para abrir o editor naquela linha.
- **Servidor e agente lado a lado.** O Run inicia o projeto nas próprias abas, então você vê o app enquanto o agente mexe nele.

## Funcionalidades

**Encontra seus projetos sozinho.** Ele procura, nas pastas que você escolher, repositórios git e manifestos (`package.json`, `composer.json`, `Cargo.toml`, `go.mod`, `pyproject.toml`, `Gemfile`, `pom.xml`, `build.gradle`…). Não precisa de arquivo de configuração e nada é gravado nos seus repositórios.

**O estado do git num relance.** Cada projeto na barra lateral mostra a branch quando não é `main`/`master`, e um ponto quando há arquivos não commitados. O cabeçalho do projeto mostra também os commits à frente e atrás.

**Terminais que pertencem a um projeto.** Cada projeto tem as próprias abas e painéis divididos, que continuam rodando quando você muda de projeto. No macOS e no Windows eles sobrevivem também a fechar a janela, e só sair do app encerra tudo; no Windows o app fica na área de notificação, e um clique ali traz a janela de volta.

**Um botão Run.** O Almirante lê o projeto e sugere como iniciá-lo: scripts de npm/pnpm/yarn/bun, tasks do Deno, scripts do Composer e `artisan serve`, Docker Compose, targets do Make, receitas do `just`, Procfiles, `cargo`, `go`, Django, Rails e os wrappers do Gradle/Maven. ⌘R inicia os comandos cada um na sua aba e ⌘. para todos. Mude a seleção uma vez e o Almirante lembra dela para aquele projeto.

**Sabe quando você é necessário.** Programas que informam o próprio estado (OSC 7501, como o Claude Code) mostram um indicador girando enquanto trabalham e uma marca quando terminam. Um terminal que toca o sino ou manda uma notificação marca o projeto na barra lateral e coloca um badge no ícone do app. Um terminal escondido que imprimiu algo e depois ficou quieto ganha uma marca de "não lido".

**Um link para o servidor de desenvolvimento.** Quando um terminal imprime um endereço local, como o `http://localhost:5173/` do Vite ou o `http://127.0.0.1:8000` do `php artisan serve`, aparece no cabeçalho do projeto um botão com esse endereço, que abre no navegador.

**Busca no terminal.** ⌘F procura na saída do terminal da frente e destaca todos os resultados.

**⌘-clique para abrir no editor.** Caminhos como `src/app.ts:42:7` em qualquer saída abrem o editor naquela linha. Caminhos de dentro de um container Docker (`/var/www/html/app/User.php`) são mapeados de volta para o projeto.

**Seu editor, seu agente.** Ele detecta VS Code, Cursor, Windsurf, Zed, as IDEs da JetBrains, Sublime Text e Nova, e você pode definir um editor diferente por projeto. O botão de agente inicia Claude Code, Codex, Gemini, OpenCode, Amp, Cursor Agent, Copilot ou Aider, ou qualquer comando que você configurar.

**Organize do seu jeito.** A seção "Running" mostra o que está ativo, "Recent" guarda os últimos projetos abertos, e você pode arrastar projetos para pastas suas. Arraste as abas para mudar a ordem. Escolha a fonte do terminal nas Configurações (uma Nerd Font, por exemplo, para os ícones do seu prompt) e mude o tamanho com ⌘+ e ⌘−. Projetos que você quase não usa podem ser escondidos: eles ficam numa seção Hidden no fundo em vez de sumir.

**Pequeno e nativo.** Feito com [Tauri](https://tauri.app), então o app de macOS tem uns 5 MB. Ele roda o seu shell de login de verdade, então seus aliases, o `PATH` e o prompt funcionam.

## Download

Não precisa clonar nem compilar nada. Abra a **[versão mais recente](https://github.com/LorhanMelo/almirante/releases/latest)**, desça até **Assets** e baixe o arquivo do seu sistema:

| Plataforma | Arquivo |
| --- | --- |
| macOS 11+ (Apple silicon e Intel) | `Almirante_x.y.z_universal.dmg` |
| Windows 10/11 (experimental) | `Almirante_x.y.z_x64-setup.exe` (ou o `.msi`) |
| Linux (experimental) | `Almirante_x.y.z_amd64.AppImage` (ou o `.deb`) |

As builds ainda não são assinadas, então cada sistema pede uma confirmação na primeira vez.

**macOS**

1. Abra o `.dmg` e arraste o Almirante para Aplicativos.
2. No Terminal, tire a quarentena do download uma vez (senão o macOS diz que o app "está danificado" ou "não pode ser aberto"):
   ```sh
   xattr -dr com.apple.quarantine /Applications/Almirante.app
   ```
3. Abra o Almirante em Aplicativos e adicione a pasta onde ficam seus projetos.

**Windows**

1. Rode o `-setup.exe`.
2. Se o SmartScreen avisar sobre um editor desconhecido, escolha *Mais informações → Executar assim mesmo*.

**Linux**

- AppImage: `chmod +x Almirante_*.AppImage` e depois rode o arquivo.
- Debian ou Ubuntu: `sudo apt install ./Almirante_*.deb`.

Para conferir se o arquivo veio mesmo deste repositório (vale a pena se você o pegou em outro lugar que não a página de Releases), use o arquivo `SHA256SUMS` e o atestado de procedência da build que cada versão traz:

```sh
shasum -a 256 -c SHA256SUMS --ignore-missing          # o arquivo bate com o da versão
gh attestation verify Almirante_*.dmg --repo LorhanMelo/almirante  # e foi gerado pelo workflow deste repo
```

## Compilar a partir do código

Você precisa do [Node.js](https://nodejs.org) 20+ e do [Rust](https://rustup.rs). No Windows e no Linux também são necessários os [pré-requisitos do Tauri](https://tauri.app/start/prerequisites/) (WebView2 no Windows, WebKitGTK no Linux).

```sh
git clone https://github.com/LorhanMelo/almirante.git
cd almirante
npm install
npm run tauri dev                    # roda em modo de desenvolvimento
npm run tauri build -- --bundles app # gera o app em src-tauri/target/release/bundle
```

## Atalhos de teclado

No Windows e no Linux, use Ctrl+Shift no lugar do ⌘ (Ctrl+Shift+T, Ctrl+Shift+R…), assim as teclas com Ctrl sozinho ficam para o shell. As exceções são Ctrl+, para as Configurações, Ctrl+Tab para o próximo terminal e F5 para atualizar. Copiar e colar no terminal é Ctrl+Shift+C e Ctrl+Shift+V.

| Atalho | Ação |
| --- | --- |
| ⌘K | Ir para um projeto |
| ⌘T | Novo terminal |
| ⌘⇧A | Novo terminal com agente |
| ⌘D | Dividir painel |
| ⌘W | Fechar terminal (pergunta antes se ainda houver um programa rodando) |
| ⌘⇧] / ⌘⇧[ | Próximo / anterior terminal |
| ⌘R | Rodar o projeto |
| ⌘. | Parar o projeto |
| ⌘O | Abrir no editor |
| ⌘F | Buscar no terminal |
| ⌘⇧G | Mostrar mudanças |
| ⌘+ / ⌘− / ⌘0 | Texto maior / menor / tamanho padrão |
| ⌘⇧R | Atualizar projetos |
| ⌘, | Configurações |

## Perguntas frequentes

**Ele substitui minha IDE ou meu app de terminal?** Ele fica ao lado da IDE, que continua sendo onde você edita código; ⌘O abre o projeto nela. Para trabalhar nos projetos, ele toma o lugar de um terminal genérico, porque cada shell que ele abre pertence a um projeto.

**Ele roda alguma coisa de um repositório sem perguntar?** Não. Ele só lê os manifestos para *sugerir* comandos. Nada roda até você apertar Run, e você pode editar os comandos antes.

**Onde ficam minhas configurações?** Num único arquivo JSON, nunca dentro dos seus projetos:
- macOS: `~/Library/Application Support/dev.lorhanmelo.almirante/settings.json`
- Windows: `%APPDATA%\dev.lorhanmelo.almirante\settings.json`
- Linux: `~/.config/dev.lorhanmelo.almirante/settings.json`

**Funciona no Windows e no Linux?** O código é multiplataforma e cada versão sai com builds para os dois. Eles são menos testados que o macOS, então relatos de bugs são bem-vindos.

## Por que "Almirante"?

O almirante é quem comanda a frota inteira, não um navio só. Aqui a frota são os seus projetos. O ícone é um prompt de terminal sobre os galões da manga de um almirante, e os galões também lembram linhas de saída do terminal.

## Como contribuir

Issues e pull requests são bem-vindos. Antes de abrir um PR, rode:

```sh
npm run build                               # checa os tipos e gera o frontend
cargo test --manifest-path src-tauri/Cargo.toml
```

O código se divide num núcleo em Rust em `src-tauri/src` (descoberta de projetos, git, terminais, detecção de tasks, menus) e numa interface em React + xterm.js em `src`.

## Licença

[MIT](LICENSE) © Lorhan Melo
