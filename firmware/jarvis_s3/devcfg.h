#pragma once
// ============================================================================
// CONFIGURACAO DO APARELHO — Wi-Fi, endereco do Netlify, token, senha OTA e musica.
// Fica na NVS (namespace "cfg") e e gravada pelo GRAVADOR DO PAINEL pela USB:
//   /config {"ws":"rede","wp":"senha","nu":"https://site","dt":"token","op":"ota","mu":"http://..."}
// Campos ausentes mantem o valor atual; "" apaga. O aparelho responde "CFG_OK" e reinicia.
// Sem nada na NVS, usa o que estiver em secrets_local.h (compilacao local) e ja salva na NVS,
// para que um firmware generico gravado depois continue funcionando.
// ============================================================================
#include <Arduino.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include "config.h"

struct DevCfg {
  String ssid, pass, url, token, ota, music;

  static bool placeholder(const char* v) {
    return !v || !*v || !strcmp(v, "MinhaRede") || !strcmp(v, "minha-senha") || strstr(v, "SEU-SITE") || !strcmp(v, "troque-esta-senha");
  }
  static String def(const char* v) { return placeholder(v) ? String() : String(v); }

  void load() {
    Preferences p;
    p.begin("cfg", false);
    bool fresh = !p.isKey("nu");
    ssid  = p.getString("ws", def(WIFI_SSID));
    pass  = p.getString("wp", placeholder(WIFI_SSID) ? String() : String(WIFI_PASSWORD));
    url   = p.getString("nu", def(NETLIFY_URL));
    token = p.getString("dt", def(DEVICE_TOKEN));
    ota   = p.getString("op", def(OTA_PASSWORD));
    music = p.getString("mu", def(MUSIC_STREAM_URL));
    if (fresh && url.length()) save(p);                    // primeira vez com secrets_local.h: guarda na NVS
    p.end();
    if (!ota.length()) ota = "jarvis-" + String((uint32_t)ESP.getEfuseMac(), HEX);   // nunca OTA sem senha
  }

  void save(Preferences& p) {
    p.putString("ws", ssid); p.putString("wp", pass); p.putString("nu", url);
    p.putString("dt", token); p.putString("op", ota); p.putString("mu", music);
  }

  bool ready() const { return ssid.length() && url.startsWith("https://") && token.length(); }

  /** Aplica um JSON vindo do gravador. false = JSON invalido. */
  bool apply(const char* json) {
    DynamicJsonDocument d(1024);
    if (deserializeJson(d, json)) return false;
    auto set = [&](const char* k, String& dst) { if (d.containsKey(k)) { dst = d[k].as<String>(); dst.trim(); } };
    set("ws", ssid); set("wp", pass); set("nu", url); set("dt", token); set("op", ota); set("mu", music);
    while (url.endsWith("/")) url.remove(url.length() - 1);
    Preferences p;
    p.begin("cfg", false);
    save(p);
    p.end();
    return true;
  }

  /** Para o gravador conferir (sem mostrar senhas). */
  void print() const {
    Serial.printf("CFG wifi=\"%s\" senha=%s netlify=%s token=%s ota=%s musica=%s\n", ssid.c_str(), pass.length() ? "sim" : "nao",
                  url.c_str(), token.length() ? "sim" : "nao", ota.length() ? "sim" : "nao", music.length() ? "sim" : "nao");
  }
};
