# 6. Problemas comuns

| Sintoma | O que fazer |
|---|---|
| Erro de compilação `MP3DecoderHelix.h: No such file` | Instale a biblioteca **arduino-libhelix** pelo ZIP ([guia 4](04-firmware.md)) |
| Erros com `DynamicJsonDocument` | Use a **ArduinoJson 6.21.5** |
| Monitor serial: `Modelos do ESP-SR ausentes` | Escolha o Partition Scheme **ESP SR 16M** e grave de novo |
| A palavra configurada é `wn9_hiesp` e não “Jarvis” | Gravou pela Arduino IDE? Faça o passo **4.2.4** do [guia do firmware](04-firmware.md). Pelo painel, o “Jarvis” já vai junto |
| Não reage ao “Jarvis” | Confira o microfone (L/R no GND, SCK 4, WS 5, SD 6). No painel, em *Sistema*, marque **Palavra mais sensível** |
| Dispara sozinho | Desmarque **Palavra mais sensível** no painel |
| Ouve, mas não entende (som de erro) | Confira a chave do **Groq** no painel. Ajuste `MIC_SHIFT_BITS` em `config.h` |
| `Token recusado pelo Netlify` | Grave **Só a configuração** de novo pela aba **Firmware** do painel. Se você criou ou trocou `DEVICE_TOKEN` no Netlify, faça um novo deploy antes |
| `Netlify inacessível` | Confira o Wi-Fi e se o site abre no navegador. Grave **Só a configuração** de novo pelo painel |
| `Sem Wi-Fi configurado` ou `CFG_NEED` | O ESP32 ainda não recebeu a configuração: use a aba **Firmware** do painel |
| Gravador: “A porta está em uso” | Feche o Monitor Serial da Arduino IDE (ou outro programa usando a porta) |
| Gravador: não conecta no ESP32 | Segure **BOOT**, aperte e solte **RESET**, solte **BOOT** e tente de novo. Use a porta **USB** da placa e um cabo de dados |
| Gravou, mas não conectou no Wi-Fi | Confira nome e senha (maiúsculas contam) e se a rede é **2,4 GHz**. Grave **Só a configuração** de novo |
| Só sai som de um lado | Confira o pino **SD** de cada amplificador ([guia 2](02-montagem.md)) |
| Som baixo ou distorcido | Ajuste o volume no painel. Use alto-falantes de 4–8 Ω e fonte de 2 A |
| ESP32 reinicia ao falar alto | A fonte é fraca: use 5 V / 2 A e um cabo curto |
| LED não acende | Na DevKitC-1 v1.1, mude `PIN_RGB_LED` para 38 |
| Painel diz “ESP32 nunca conectou” | Grave pela aba **Firmware**: no fim ela mostra se conectou no Wi-Fi. Ele sincroniza em até 3 min depois de ligar |
| A IA responde “chave do Gemini não configurada” | Cole a chave em **Sistema → Chaves de API** |
| Ele corta a sua frase no meio | Aumente `END_SILENCE_MS` em `config.h` (750 → 900) e grave de novo |
| Diz “Um momento” com frequência | A nuvem está lenta. Confira o Wi-Fi; no painel, deixe **Respostas rápidas** ligado |
| “Frases locais” parado em ⏳ | Veja o monitor serial (`Frases locais: lote falhou`). Ele tenta de novo a cada minuto |
| Música não toca | Veja o [guia de músicas](07-musicas.md): o painel precisa do endereço do servidor e as portas 8000 e 8001 liberadas |
| O botão “Escolher MP3” está apagado | O servidor de músicas está fora do ar ou é de uma versão antiga: atualize como mostra o [guia de músicas](07-musicas.md) |
| Volume da música varia muito | O servidor iguala a altura de cada música depois de medir (alguns minutos por música nova) |
| Entendeu “timer” ou “alarme” errado | Os comandos locais estão em `local_intents.h`. Na dúvida, ele manda o pedido para a IA |

Não achou o seu problema? Abra uma **Issue** aqui no GitHub com o que aparece no monitor serial.
