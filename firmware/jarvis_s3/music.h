#pragma once
// ============================================================================
// MUSICA — toca nos alto-falantes o stream MP3 do servidor de musica (servidor-musica/):
//   jarvis-player.py (musicas do servidor) -> Icecast -> este ESP32.
// - Uma tarefa no nucleo 0 le o stream HTTP e entrega o MP3 ao mesmo player da voz (speaker.h).
// - Guarda so ~2 s de musica no anel: pausar no app para o som rapido.
// - Qualquer som do Jarvis (bip, fala, alarme) chama hold(): a musica para na hora e
//   volta sozinha uns segundos depois que o Jarvis fica livre.
// - Player pausado/parado: o stream sai do ar (404) e o ESP32 tenta de novo a cada 3 s.
// ============================================================================
#include <Arduino.h>
#include <WiFi.h>
#include "speaker.h"

#ifndef MUSIC_STREAM_URL
#define MUSIC_STREAM_URL ""            // defina em secrets_local.h: "http://IP:8000/codigo.mp3"
#endif
#define MUSIC_BUFFER_BYTES   (32 * 1024)   // ~2 s de MP3 128 kbps
#define MUSIC_RESUME_MS      2500          // espera depois do Jarvis ficar livre para voltar a tocar

class Radio {
public:
  volatile bool enabled = true;
  bool (*allowed)() = nullptr;          // false enquanto o Jarvis escuta / fala / esta ocupado

  bool begin(Speaker* s) {
    spk = s;
    if (!parseUrl(MUSIC_STREAM_URL)) { Serial.println("🎵 Música: sem MUSIC_STREAM_URL em secrets_local.h"); return false; }
    xTaskCreatePinnedToCore(task, "radio", 6144, this, 2, nullptr, 0);
    Serial.printf("🎵 Música: %s:%u (biblioteca do servidor)\n", host.c_str(), port);
    return true;
  }
  bool configured() const { return port != 0; }
  bool playing() const { return state == PLAYING; }
  /** A musica tocou nos ultimos segundos (para saber se "para" e para pausar o Spotify). */
  bool recentlyPlaying() const { return lastAudioAt && millis() - lastAudioAt < 5000; }

  /** Para a musica agora (antes de um som do Jarvis). Chamado na tarefa principal. */
  void hold() {
    holdUntil = millis() + MUSIC_RESUME_MS;
    if (!configured()) return;
    uint32_t t = millis();
    while (state == PLAYING && millis() - t < 600) delay(5);   // espera a tarefa largar o player
    if (spk->music) { spk->flush(); spk->music = false; }
  }

private:
  enum State { OFF, CONNECTING, PLAYING };
  Speaker* spk = nullptr;
  String host, path;
  uint16_t port = 0;
  volatile State state = OFF;
  volatile uint32_t holdUntil = 0, lastAudioAt = 0;

  bool parseUrl(const char* url) {
    String u = url;
    if (!u.startsWith("http://")) return false;
    u = u.substring(7);
    int slash = u.indexOf('/');
    if (slash < 0) return false;
    path = u.substring(slash);
    String hp = u.substring(0, slash);
    int colon = hp.indexOf(':');
    host = colon < 0 ? hp : hp.substring(0, colon);
    port = colon < 0 ? 80 : hp.substring(colon + 1).toInt();
    return host.length() && port;
  }

  bool mayPlay() {
    if (allowed && !allowed()) holdUntil = millis() + MUSIC_RESUME_MS;   // conta a espera a partir de quando o Jarvis fica livre
    return enabled && WiFi.status() == WL_CONNECTED && (int32_t)(millis() - holdUntil) >= 0;
  }

  /** Abre o stream e pula o cabecalho HTTP. false = sem musica no servidor agora. */
  bool open(WiFiClient& c) {
    c.setTimeout(5000);                           // core 3.x: milissegundos (5 = 5 ms e a resposta nunca chegava)
    if (!c.connect(host.c_str(), port, 4000)) return false;
    c.printf("GET %s HTTP/1.0\r\nHost: %s\r\nUser-Agent: jarvis-esp32\r\nIcy-MetaData: 0\r\n\r\n", path.c_str(), host.c_str());
    String status = c.readStringUntil('\n');
    bool ok = status.indexOf(" 200") > 0;
    while (c.connected()) {                       // cabecalhos ate a linha vazia
      String line = c.readStringUntil('\n');
      if (line.length() <= 1) break;
    }
    if (!ok) c.stop();
    return ok;
  }

  static void task(void* arg) {
    Radio* r = (Radio*)arg;
    WiFiClient c;
    static uint8_t buf[2048];
    uint32_t retryAt = 0, lastData = 0;
    for (;;) {
      if (!r->mayPlay()) {
        if (r->state != OFF) { c.stop(); r->state = OFF; }
        delay(50);
        continue;
      }
      if (r->state == OFF) {
        if ((int32_t)(millis() - retryAt) < 0) { delay(100); continue; }
        r->state = CONNECTING;
        if (!r->open(c)) { r->state = OFF; retryAt = millis() + 3000; continue; }    // 404 = player pausado/parado
        lastData = millis();
      }
      if (!c.connected() || millis() - lastData > 60000) { c.stop(); r->state = OFF; retryAt = millis() + 3000; continue; }
      int avail = c.available();
      if (avail <= 0) { delay(10); continue; }
      if (r->spk->buffered() > MUSIC_BUFFER_BYTES) { delay(20); continue; }   // o som dita o ritmo
      int n = c.read(buf, min(avail, (int)sizeof(buf)));
      if (n <= 0) continue;
      lastData = millis();
      if (!r->mayPlay()) continue;               // hold() chegou durante a leitura: descarta
      r->state = PLAYING;
      r->spk->music = true;
      r->spk->pushMusic(buf, n);
      r->lastAudioAt = millis();
    }
  }
};
