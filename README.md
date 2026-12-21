# Relatório de Set

App de set de gravação da Mooverama:
- projetos com vários vídeos (roteiros .docx da agência);
- diárias com local, GPS e equipe por função;
- plano de filmagem e ordem do dia;
- notas de voz transcritas com pontuação;
- fotos e vídeos;
- relatórios em PDF;
- sincronização com o Google Drive.

Instalação e configuração: veja [GUIA-DE-INSTALACAO.md](GUIA-DE-INSTALACAO.md).

Estrutura:
- `site/`: o app (HTML, CSS e JavaScript, sem build)
- `site/vendor/pdfjs/`: leitor de PDF (pdf.js 3.11.174, Mozilla, licença Apache 2.0), usado para importar roteiros em PDF
- `netlify/functions/transcribe.mjs`: ponte privada com a OpenAI para transcrever áudio
- `netlify.toml`: configuração do Netlify

## Teleprompter (arquivo `teleprompter.html`)

Software separado, entregue como **um único arquivo** (`site/downloads/teleprompter.html`): o operador abre no Chrome com dois cliques, sem entrar em site nenhum e sem login. Tudo vai dentro do arquivo (leitor de .docx/.pdf, leitor de QR code). O Relatório tem o link "Baixar o arquivo do Teleprompter" em **Ativar Teleprompter**.

- **Sozinho:** roteiros `.docx`/`.pdf` ou texto colado, salvos no navegador daquele computador. Espelho, girar, fonte, velocidade, segundo monitor (Chrome/Edge) com controle remoto no notebook, pedal/controle Bluetooth.
- **Com o Relatório de Set:** textos ao vivo nos dois sentidos (no Relatório os ajustes entram como "alterado no set", com Desfazer); o TP segue a cena aberta quando o texto está parado.
- **Pareamento, duas formas:**
  - *Com internet:* código de 6 dígitos. Só o "aperto de mão" passa pela função `netlify/functions/tp-signal.mjs` (Netlify Blobs, expira em 10 min, nenhum texto passa por ela). Por isso o `package.json` na raiz tem `@netlify/blobs`.
  - *Sem internet:* QR code. O TP mostra um QR, o celular lê; o celular mostra outro, a webcam do TP lê. Sem servidor nenhum. Se a conexão cair, refaz os QR codes.
- Depois de pareados, os dados vão direto entre os navegadores (WebRTC) pela rede local/hotspot.
- **Código-fonte:** `tp-src/` (usa os módulos de `site/js/`). Para gerar o arquivo: `npm i -g esbuild` e `node tp-src/build.mjs`.
- Bibliotecas dentro do arquivo: pdf.js (Apache 2.0), jsQR (Apache 2.0), qrcode-generator (MIT) — licenças em `site/vendor/`.
