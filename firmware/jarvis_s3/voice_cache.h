#pragma once
// ============================================================================
// FRASES NA FLASH — respostas faladas sem esperar a internet.
// Na primeira vez (e quando voce troca a voz no painel), o ESP32 baixa do Netlify ~380 frases
// curtas na MESMA voz do Jarvis ("Agora sao quinze horas", "e trinta e dois minutos." ...)
// e guarda na particao de arquivos (LittleFS, ~1,5 MB). Depois, hora, data, volume, timer
// e alarme sao respondidos juntando essas frases, na hora.
// ============================================================================
#include <Arduino.h>
#include <LittleFS.h>
#include <ArduinoJson.h>
#include "config.h"
#include "speaker.h"
#include "net_link.h"

#define CLIP_SET_VERSION "c1"      // mude se alterar os textos abaixo: o ESP32 baixa tudo de novo
#define CLIP_DIR         "/c"
#define CLIP_BATCH       12        // frases por chamada ao Netlify

namespace vc {

/** Numero por extenso (0-99). fem = "uma", "duas" (horas). */
static void words(int n, bool fem, char* out, size_t cap) {
  static const char* U[] = {"zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze",
                            "catorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"};
  static const char* T[] = {"", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"};
  auto unit = [&](int u) -> const char* { if (fem && u == 1) return "uma"; if (fem && u == 2) return "duas"; return U[u]; };
  if (n < 20) snprintf(out, cap, "%s", unit(n));
  else if (n % 10 == 0) snprintf(out, cap, "%s", T[n / 10]);
  else snprintf(out, cap, "%s e %s", T[n / 10], unit(n % 10));
}

static const char* WD[] = {"domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"};
static const char* MO[] = {"janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"};

struct Group { const char* prefix; int from, to; };
// ordem fixa: o indice global de cada frase nunca muda dentro de uma versao
static const Group GROUPS[] = {
  {"h", 0, 23},   // Agora sao quinze horas
  {"m", 0, 59},   // e trinta e dois minutos. | em ponto.
  {"w", 0, 6},    // Hoje e sabado,
  {"d", 1, 31},   // dia vinte e nove de
  {"o", 1, 12},   // novembro.
  {"v", 0, 10},   // Volume em 70 por cento.
  {"tm", 1, 59},  // cinco minutos
  {"th", 1, 23},  // duas horas
  {"ts", 1, 59},  // trinta segundos
  {"ah", 0, 23},  // as sete | ao meio-dia
  {"am", 1, 59},  // e trinta
  {"x", 0, 9},    // frases soltas (abaixo)
};
static const char* MISC[] = {
  "Pronto.", "Timer de", "e", "iniciado.", "Alarme marcado", "todos os dias.", "Timers cancelados.",
  "Todos os alarmes foram apagados.", "Microfone desligado. Para religar, segure o botão por dois segundos.", "Um momento.",
};
enum Misc { X_PRONTO,  // X_PRONTO, nao X_OK: X_OK e macro do unistd.h
            X_TIMER_DE, X_E, X_INICIADO, X_ALARME, X_DIARIO, X_TIMERS_OFF, X_ALARMS_OFF, X_MIC_OFF, X_UM_MOMENTO };

static int total() { int n = 0; for (auto& g : GROUPS) n += g.to - g.from + 1; return n; }

/** id e texto da frase de indice global `idx`. */
static bool clip(int idx, char* id, size_t idCap, char* text, size_t textCap) {
  for (auto& g : GROUPS) {
    int count = g.to - g.from + 1;
    if (idx >= count) { idx -= count; continue; }
    int n = g.from + idx;
    snprintf(id, idCap, "%s%d", g.prefix, n);
    char w[40];
    const char* p = g.prefix;
    if (!strcmp(p, "h")) {
      if (n == 0) snprintf(text, textCap, "Agora é meia-noite");
      else if (n == 12) snprintf(text, textCap, "Agora é meio-dia");
      else if (n == 1) snprintf(text, textCap, "Agora é uma hora");
      else { words(n, true, w, sizeof(w)); snprintf(text, textCap, "Agora são %s horas", w); }
    } else if (!strcmp(p, "m")) {
      if (n == 0) snprintf(text, textCap, "em ponto.");
      else if (n == 1) snprintf(text, textCap, "e um minuto.");
      else { words(n, false, w, sizeof(w)); snprintf(text, textCap, "e %s minutos.", w); }
    } else if (!strcmp(p, "w")) snprintf(text, textCap, "Hoje é %s,", WD[n]);
    else if (!strcmp(p, "d")) {
      if (n == 1) snprintf(text, textCap, "dia primeiro de");
      else { words(n, false, w, sizeof(w)); snprintf(text, textCap, "dia %s de", w); }
    } else if (!strcmp(p, "o")) snprintf(text, textCap, "%s.", MO[n - 1]);
    else if (!strcmp(p, "v")) snprintf(text, textCap, "Volume em %d por cento.", n * 10);
    else if (!strcmp(p, "tm")) { if (n == 1) snprintf(text, textCap, "um minuto"); else { words(n, false, w, sizeof(w)); snprintf(text, textCap, "%s minutos", w); } }
    else if (!strcmp(p, "th")) { if (n == 1) snprintf(text, textCap, "uma hora"); else { words(n, true, w, sizeof(w)); snprintf(text, textCap, "%s horas", w); } }
    else if (!strcmp(p, "ts")) { if (n == 1) snprintf(text, textCap, "um segundo"); else { words(n, false, w, sizeof(w)); snprintf(text, textCap, "%s segundos", w); } }
    else if (!strcmp(p, "ah")) {
      if (n == 0) snprintf(text, textCap, "à meia-noite");
      else if (n == 12) snprintf(text, textCap, "ao meio-dia");
      else if (n == 1) snprintf(text, textCap, "à uma");
      else { words(n, true, w, sizeof(w)); snprintf(text, textCap, "às %s", w); }
    } else if (!strcmp(p, "am")) { words(n, false, w, sizeof(w)); snprintf(text, textCap, "e %s", w); }
    else if (!strcmp(p, "x")) snprintf(text, textCap, "%s", MISC[n]);
    return true;
  }
  return false;
}

}  // namespace vc

class VoiceCache {
public:
  bool ready = false;          // todas as frases baixadas para a voz atual
  String voiceVersion;         // "voz|velocidade" (vem do painel pelo sync)

  void begin(const String& vv) {
    voiceVersion = vv;
    if (!LittleFS.begin(true)) { Serial.println("⚠️ LittleFS indisponível: respostas locais usarão a nuvem"); fsOk = false; return; }
    fsOk = true;
    LittleFS.mkdir(CLIP_DIR);
    ready = readVersion() == wantedVersion();
    Serial.printf("🗂️ Frases locais: %s (%u KB usados de %u KB)\n", ready ? "prontas" : "serão baixadas",
                  (unsigned)(LittleFS.usedBytes() / 1024), (unsigned)(LittleFS.totalBytes() / 1024));
  }

  /** O painel trocou a voz: apaga as frases e baixa de novo. */
  void setVoice(const String& vv) {
    if (vv == voiceVersion || !vv.length()) return;
    voiceVersion = vv;
    if (!fsOk) return;
    wipe();
    ready = false; cursor = 0; retryAt = 0;
  }

  bool has(const char* id) { return fsOk && LittleFS.exists(path(id)); }

  /** Toca frases em sequencia. false = falta alguma frase (quem chamou usa a nuvem). */
  bool say(const char* const* ids, int n, Speaker& spk) {
    if (!fsOk) return false;
    for (int i = 0; i < n; ++i) if (!has(ids[i])) return false;
    spk.startSpeech();
    static uint8_t buf[1024];
    for (int i = 0; i < n; ++i) {
      File f = LittleFS.open(path(ids[i]), "r");
      if (!f) continue;
      int k;
      while ((k = f.read(buf, sizeof(buf))) > 0) {
        if (!spk.push(buf, k)) { f.close(); spk.flush(); return true; }   // interrompido ("Jarvis" ou botao)
      }
      f.close();
    }
    if (!spk.drain()) spk.flush();
    return true;
  }
  /** So enfileira (nao espera terminar): usado no "Um momento." enquanto a nuvem pensa. */
  bool queue(const char* id, Speaker& spk) {
    if (!has(id)) return false;
    File f = LittleFS.open(path(id), "r");
    if (!f) return false;
    spk.startSpeech();
    static uint8_t buf[1024];
    int k;
    while ((k = f.read(buf, sizeof(buf))) > 0) if (!spk.push(buf, k)) break;
    f.close();
    return true;
  }

  /** Baixa o proximo lote de frases que faltam. Chame com o Jarvis parado. true = baixou algo. */
  bool step(Netlify& net) {
    if (!fsOk || ready || millis() < retryAt) return false;
    const int N = vc::total();
    char ids[CLIP_BATCH][8];
    DynamicJsonDocument doc(3072);
    JsonArray texts = doc.createNestedArray("texts");
    int n = 0;
    while (cursor < N && n < CLIP_BATCH) {
      char id[8], text[120];
      vc::clip(cursor++, id, sizeof(id), text, sizeof(text));
      if (LittleFS.exists(path(id))) continue;
      strcpy(ids[n++], id);
      texts.add(text);
    }
    if (n == 0) {                                          // ate o fim nao falta nada: confere desde o comeco
      cursor = 0;
      if (allPresent()) { writeVersion(); ready = true; Serial.println("🗂️ Frases locais prontas"); }
      return false;
    }
    String body;
    serializeJson(doc, body);
    Head h;
    if (!net.request("POST", "/api/clips", "application/json", &body) || !net.readHead(h, 30000) || h.status != 200) {
      if (h.status) net.finish();
      Serial.printf("⚠️ Frases locais: lote falhou (HTTP %d); tento de novo em 1 min\n", h.status);
      cursor = 0; retryAt = millis() + 60000;
      return false;
    }
    static uint8_t buf[1024];
    const char* s = h.clipSizes.c_str();
    for (int i = 0; i < n; ++i) {
      long size = strtol(s, (char**)&s, 10);
      if (*s == ',') ++s;
      if (size <= 0) continue;                             // essa falhou no servidor: fica para a proxima volta
      File f = LittleFS.open(path(ids[i]), "w");
      long left = size;
      while (left > 0) {
        int k = net.read(buf, left < (long)sizeof(buf) ? left : sizeof(buf));
        if (k <= 0) break;
        if (f) f.write(buf, k);
        left -= k;
      }
      if (f) f.close();
      if (left == 0) ++passGot;
      if (left > 0) { LittleFS.remove(path(ids[i])); net.close(); cursor = 0; retryAt = millis() + 30000; return false; }
    }
    net.finish();
    if (cursor >= N) {                                     // fim de uma volta: confere de novo o que ficou faltando
      if (!passGot) { retryAt = millis() + 600000; Serial.println("⚠️ Frases locais: servidor nao gerou algumas; tento em 10 min"); }
      passGot = 0; cursor = 0;
    }
    return true;
  }

  int progress() { return ready ? 100 : (int)(cursor * 100L / vc::total()); }

private:
  bool fsOk = false;
  int cursor = 0, passGot = 0;
  uint32_t retryAt = 0;

  bool allPresent() {
    char id[8], text[120];
    for (int i = 0, N = vc::total(); i < N; ++i) { vc::clip(i, id, sizeof(id), text, sizeof(text)); if (!LittleFS.exists(path(id))) return false; }
    return true;
  }
  static String path(const char* id) { return String(CLIP_DIR "/") + id + ".mp3"; }
  String wantedVersion() { return String(CLIP_SET_VERSION "|") + voiceVersion; }
  String readVersion() {
    File f = LittleFS.open(CLIP_DIR "/_ver", "r");
    if (!f) return "";
    String v = f.readString();
    f.close();
    return v;
  }
  void writeVersion() {
    File f = LittleFS.open(CLIP_DIR "/_ver", "w");
    if (f) { f.print(wantedVersion()); f.close(); }
  }
  void wipe() {
    File dir = LittleFS.open(CLIP_DIR);
    if (!dir) return;
    String names[48];
    for (;;) {                                             // apaga em levas (nao da para apagar enquanto lista)
      int k = 0;
      dir.rewindDirectory();
      for (File f = dir.openNextFile(); f && k < 48; f = dir.openNextFile()) { names[k++] = String(CLIP_DIR "/") + f.name(); f.close(); }
      if (!k) break;
      for (int i = 0; i < k; ++i) LittleFS.remove(names[i]);
    }
    dir.close();
  }
};
