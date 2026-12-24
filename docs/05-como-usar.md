# 5. Como usar

Diga **“Jarvis”**, espere o bipe curto (cerca de meio segundo) e faça o pedido.
Se a resposta terminar com uma pergunta, responda direto, sem repetir “Jarvis”.
Para interromper enquanto ele fala, diga “Jarvis” de novo ou toque no botão.

## Respostas instantâneas (sem nuvem)
Estes pedidos o próprio ESP32 entende e responde na hora, com frases guardadas na memória dele:

| Pedido | Exemplos |
|---|---|
| Hora e data | “que horas são?”, “que dia é hoje?” |
| Volume | “aumenta o volume”, “abaixa a música”, “volume 60”, “fala mais alto” |
| Timer | “timer de 5 minutos”, “timer de 10 minutos para o arroz”, “cancela o timer” |
| Alarme | “me acorda às 7”, “alarme às 6 e meia todo dia”, “apaga todos os alarmes” |
| Outros | “desliga o microfone”, “para”, “obrigado” |

> As frases são baixadas sozinhas no primeiro uso (leva alguns minutos) e de novo se você trocar a voz no painel.
> O painel mostra o andamento em **Frases locais**. Enquanto não terminar, o Jarvis responde pela nuvem.
> No alarme, diga **“todo dia”** para repetir. Sem isso, ele toca uma vez só.

## Exemplos de comandos
| Área | Diga |
|---|---|
| Conversa | “Jarvis, explica como funciona um buraco negro” |
| Bíblia | “leia meu plano de hoje”, “avance para o próximo dia”, “liste meus planos”, “leia Salmos 23” |
| Briefing | “me dá o briefing” (clima, alarmes, lembretes, aniversários e devocional) |
| Música | “toca Sublime”, “toca tudo”, “pausa”, “próxima”, “abaixa a música” ([servidor próprio](07-musicas.md)) |
| Casa | “liga a luz da sala”, “fita LED em azul” |
| Alarmes e timers | “alarme às 6 e meia”, “timer de 10 minutos” |
| Lembretes | “me lembra amanhã às 9 de pagar a conta”, “daqui a 20 minutos tirar o bolo” |
| Listas | “adiciona leite e café na lista de compras”, “o que tem na lista de tarefas?” |
| Rotinas | “ativa a rotina boa noite”, “modo foco” |
| Informação | “notícias de hoje”, “quanto está o dólar?”, “quem foi Santos Dumont?”, “quantos dias faltam pro Natal?” |
| Privacidade | “desliga o microfone” |

> 💡 Se o nome do alarme tiver **“devocional”** ou **“briefing”**, quando você desligar o alarme o Jarvis já lê o briefing do dia.

## Botão
| Ação | Resultado |
|---|---|
| Toque | Fala (ou interrompe e já escuta) |
| Segurar 2 s | Microfone mudo / ativo (privacidade) |

## Cores do LED
| Cor | Estado |
|---|---|
| Azul fraco | Esperando “Jarvis” |
| Ciano | Ouvindo |
| Roxo | Pensando |
| Verde | Falando |
| Âmbar | Microfone mudo |
| Amarelo | Sem Wi-Fi |
| Vermelho | Erro |

## Sem internet
A palavra “Jarvis” continua funcionando, mas o pedido não; nesse caso ele avisa com um som.
**Alarmes, lembretes e timers tocam normalmente.**
Para parar um alarme, use o botão ou diga “Jarvis”.

## Painel de controle
Abra o endereço do seu site no Netlify e entre com a `PANEL_PASSWORD`.

![Painel](img/painel.jpg)

| Aba | Para quê |
|---|---|
| Visão geral | Estado do ESP32, clima, plano do dia, alarmes, cotações e notícias |
| Comandos & voz | Fazer o Jarvis falar, testar vozes e ver o histórico |
| Bíblia | Adicionar planos do YouVersion pelo link, seus planos e leitor |
| Música | Ver as músicas do servidor, tocar, pausar e enviar MP3 novos |
| Assistente | Lembretes, listas, rotinas e datas especiais |
| Alarmes & notas | Alarmes e timers |
| Sistema | Configurações, palavra “Jarvis”, chaves de API e casa inteligente |

Próximo: [6. Problemas comuns →](06-problemas.md)
