# 🤖 J.A.R.V.I.S. — Assistente de voz com IA, feito do zero

Assistente de voz caseiro com **ESP32-S3**: você diz **“Jarvis”** e fala, sem apertar nada.
O ESP32 cuida da escuta, dos alarmes e dos comandos do dia a dia, que ele responde **sozinho, na hora**.
O resto vai para a nuvem, sempre pelo caminho mais rápido: regras diretas, Groq ou Gemini, num servidor **gratuito** no Netlify.
**R$ 0 por mês de servidor.**

<p align="center"><img src="docs/img/capa.jpg" width="270" alt="Jarvis"> &nbsp; <img src="hardware/caixa-3d/caixa_montada.png" width="420" alt="Caixa 3D"></p>

> 🎬 Este é o projeto da série **“Criando uma IA do zero”** no Instagram e no TikTok.

**Cada pessoa monta o próprio Jarvis**, com o próprio site grátis, a própria senha e as próprias chaves.
Nada passa pelo meu servidor, e você não precisa editar código: o painel grava o ESP32 pela USB e manda o Wi-Fi junto.

## O que ele faz
- 🗣️ **Acorda com “Jarvis”**: o reconhecimento roda no próprio chip, sem internet. Com o cancelamento de eco, dá para interromper o Jarvis no meio da fala.
- ⚡ **Respostas instantâneas** para hora, data, volume, timers e alarmes: o próprio ESP32 entende e responde com frases guardadas na memória.
- 🧠 **Conversa com IA**: o Groq (gpt-oss-20b) responde perguntas em menos tempo, e o Gemini entra só quando precisa de ferramentas. Voz neural em português.
- 🎵 **Músicas** nos alto-falantes, do seu servidor grátis (opcional): “toca Sublime”, “pausa”, “próxima”. O Spotify também pode ser controlado no celular ou no PC.
- 💡 **Casa inteligente** (SmartLife/Tuya): “liga a luz da sala”.
- ⏰ **Alarmes, lembretes e timers**, que tocam mesmo sem Wi-Fi.
- 📖 **Bíblia (YouVersion)**: lê o devocional e as passagens do dia do seu plano.
- 🌦️ Clima, notícias, cotações, Wikipédia, listas, rotinas e datas especiais.
- 📱 **Painel de controle** pelo celular, com **gravador de firmware** (Chrome/Edge no PC): Wi-Fi e chaves vão direto para o ESP32.

## Passo a passo
| | Guia | O que tem |
|---|---|---|
| 1 | [Lista de materiais](docs/01-materiais.md) | Tudo o que comprar |
| 2 | [Montagem e ligações](docs/02-montagem.md) | Diagrama dos fios e montagem na caixa |
| 3 | [Caixa em 3D](hardware/caixa-3d/) | Arquivos STL e configuração de impressão |
| 4 | [Seu site grátis (Netlify)](docs/03-netlify.md) | Site com 1 clique, senha do painel e chaves grátis de IA |
| 5 | [Gravar o Jarvis](docs/04-firmware.md) | Pelo painel, com o Wi-Fi junto (ou pela Arduino IDE, para mexer no código) |
| 6 | [Como usar](docs/05-como-usar.md) | Comandos de voz, botão, LED e painel |
| 7 | [Problemas comuns](docs/06-problemas.md) | O que fazer se algo não funcionar |
| 8 | [Músicas (opcional)](docs/07-musicas.md) | Servidor grátis com as suas músicas, tocando no Jarvis |

**Resumo rápido:** monte o hardware → clique no botão abaixo e crie a senha → cole as chaves do Groq e do Gemini no painel → aba **Firmware** → **Gravar**.

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/Carlos05125877/Assistente-de-Voz)

## Como funciona
```
 "Jarvis, ..."
     │
 ESP32-S3 ── palavra "Jarvis", eco, ruído e fim da fala (offline)
     │        alarmes · lembretes · timers · rotinas (offline)
     ├──► Groq Whisper ........ voz → texto (grátis)
     │
     ├─ hora, data, volume, timer, alarme, "para"
     │     └──► o próprio ESP32 responde (frases na flash, sem IA)      ⚡ mais rápido
     │
     └──► Netlify (grátis) escolhe o caminho:
           ├─ regra direta ...... música, casa, clima, notícias, Bíblia, rotinas, listas
           │     └─ música ──► seu servidor (opcional) ──► stream MP3 ──► ESP32
           ├─ Groq gpt-oss-20b .. perguntas e conversa
           └─ Gemini + ferramentas  lembretes com data e pedidos mais complexos
                 └──► resposta em voz (MP3), tocada enquanto chega
```

## Estrutura do repositório
```
firmware/jarvis_s3/           sketch da Arduino IDE (abra o jarvis_s3.ino)
firmware/srmodels_jarvis.bin  modelo de voz da palavra "Jarvis"
firmware/tests/               teste no PC dos comandos locais (g++)
hardware/caixa-3d/            STL e imagens da caixa
netlify/ e public/            servidor e painel (deploy no Netlify)
public/firmware/              firmware pronto (genérico, sem dados de ninguém) para o gravador do painel
servidor-musica/              servidor de músicas opcional (instalar-biblioteca.sh)
docs/                         tutoriais
tests/                        testes do servidor (npm test)
```

## Licença
[MIT](LICENSE): pode usar, modificar e compartilhar, desde que mantenha o aviso de autoria.
As bibliotecas de terceiros têm licenças próprias. Por exemplo, a arduino-libhelix é GPLv3 e o ESP-SR segue a licença da Espressif.

> ⚠️ As integrações com o YouVersion e com a voz do Edge (Microsoft) usam APIs **não oficiais** e podem mudar sem aviso. Use só com a sua própria conta.
