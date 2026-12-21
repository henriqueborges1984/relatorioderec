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

## Teleprompter (`/tp`)

App separado, no mesmo site: `https://relatorio-set-mooverama.netlify.app/tp/`. Não pede login nem código de acesso.

- **Sozinho:** abre roteiros `.docx`/`.pdf` ou texto colado, salvos no navegador daquele computador. Tem espelho, girar, fonte, velocidade, segundo monitor (Chrome/Edge) com controle remoto no notebook, e pedal/controle Bluetooth.
- **Com o Relatório de Set:** no projeto, **Ativar Teleprompter** e digitar o código de 6 dígitos que aparece no TP. Os textos do projeto vão ao vivo para o TP; ajustes feitos de qualquer lado aparecem no outro (no Relatório, entram como "alterado no set", com Desfazer). O TP segue a cena aberta no Relatório quando o texto está parado.
- **Conexão:** WebRTC direto entre os navegadores (rede local ou hotspot). Só o pareamento passa pela função `netlify/functions/tp-signal.mjs` (Netlify Blobs, entradas expiram em 10 min, nenhum texto do roteiro passa por ela). Por isso o `package.json` na raiz tem `@netlify/blobs`; o site em si continua sem build.
