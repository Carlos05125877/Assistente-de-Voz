#pragma once
// ============================================================================
// J.A.R.V.I.S. — ESP32-S3 (N16R8) + Netlify, 100% gratis
// ============================================================================
// No ESP32-S3 (24 h): palavra "Jarvis" (WakeNet, offline), cancelamento de eco, supressao de ruido,
//   deteccao de fim de fala, alarmes, lembretes, timers, horarios das rotinas, voz -> texto direto
//   no Groq, player MP3 e COMANDOS LOCAIS (hora, data, volume, timer, alarme) com frases na flash.
// No Netlify (sob demanda, plano free): regras diretas (musica, casa, clima, Biblia...), conversa
//   no Groq (gpt-oss-20b), Gemini + ferramentas, voz neural (Edge TTS), YouVersion, Spotify, painel.
// WiFi, URL, token e musica: grave pelo GRAVADOR DO PAINEL (aba Firmware), que manda tudo pela USB
// e guarda na memoria do aparelho (devcfg.h). Compilando na Arduino IDE, ainda da para usar o
// secrets_local.h (copie o secrets_local.example.h). JARVIS_GENERIC = firmware sem segredos (o do painel).
// ============================================================================
#if !defined(JARVIS_GENERIC) && __has_include("secrets_local.h")
#include "secrets_local.h"
#endif

#ifndef WIFI_SSID
#define WIFI_SSID "MinhaRede"
#endif
#ifndef WIFI_PASSWORD
#define WIFI_PASSWORD "minha-senha"
#endif
#ifndef NETLIFY_URL
#define NETLIFY_URL "https://SEU-SITE.netlify.app"
#endif
#ifndef DEVICE_TOKEN
#define DEVICE_TOKEN ""
#endif
#ifndef GROQ_API_KEY
#define GROQ_API_KEY ""
#endif
#ifndef OTA_PASSWORD
#define OTA_PASSWORD "troque-esta-senha"
#endif
#ifndef MUSIC_STREAM_URL
#define MUSIC_STREAM_URL ""                // o Netlify tambem manda pelo sync (servidor de musicas)
#endif
#define GROQ_STT_MODEL_DEFAULT "whisper-large-v3-turbo"
#define HOSTNAME_MDNS        "jarvis"
#define JARVIS_FW_VERSION    "6.1-s3"
#define NTP_TZ               "<-03>3"   // Brasilia (GMT-3)

// ==== Pinos (ESP32-S3-DevKitC-1). Evite 19/20 (USB), 26-37 (flash/PSRAM octal), 43/44 (UART0) ====
#define MIC_PIN_BCLK         4          // INMP441 SCK
#define MIC_PIN_WS           5          // INMP441 WS
#define MIC_PIN_DIN          6          // INMP441 SD (L/R no GND = canal esquerdo)
#define SPK_PIN_BCLK         15         // 2x MAX98357A BCLK
#define SPK_PIN_WS           16         // 2x MAX98357A LRC
#define SPK_PIN_DOUT         7          // 2x MAX98357A DIN (SD de um no 3V3 via resistor = esquerdo / outro = direito)
#define PIN_WAKE_BUTTON      0          // BOOT
#define PIN_EXTERNAL_BTN     21         // botao externo para o GND
#define PIN_RGB_LED          48         // LED RGB da placa (DevKitC-1 v1.1 usa o 38)

// ==== Audio ====
#define MIC_SAMPLE_RATE      16000      // WakeNet / AFE / Whisper
#define MIC_SHIFT_BITS       16         // INMP441 24-bit em slot de 32 -> 16-bit. Maior = menos ganho (era 14: cortava a fala)
#ifndef MIC_DEBUG
#define MIC_DEBUG            0          // 1 = mostra o nivel do microfone no Serial a cada 1 s (teste); 0 = desliga
#endif
#define SPK_SAMPLE_RATE      24000      // MP3 do Edge TTS
#define MP3_RING_BYTES       (256 * 1024)   // ~42 s de MP3 48 kbps na PSRAM: troca de partes sem pausa
#define CAPTURE_RING_BYTES   (MIC_SAMPLE_RATE * 2 * 14)  // 14 s de fala limpa na PSRAM
#define MAX_RECORD_SECONDS   12
#define END_SILENCE_MS       750        // fim da fala: 0,75 s de silencio (VAD do AFE). Corta voce? suba para 900
#define FILLER_MS            1300       // a nuvem demorou mais que isso: o Jarvis diz "Um momento."
#define NO_SPEECH_MS         5000       // desiste se ninguem falar em 5 s
#define DEFAULT_VOLUME_PCT   70
#define MUSIC_GAIN_PCT       100        // musica em relacao a voz (o servidor ja deixa as musicas na altura da voz)
#define WAKE_THRESHOLD_MUSIC 0.80f      // com musica tocando, o "Jarvis" precisa ser mais claro (menos falso acionamento)

// ==== Agenda local ====
#define MAX_ALARMS           12
#define MAX_REMINDERS        24
#define MAX_TIMERS           6
#define MAX_ROUTINES         12
#define SYNC_IDLE_S          180        // sync normal: 3 min (~15 mil chamadas/mes)
