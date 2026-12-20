#pragma once
// ============================================================================
// COMANDOS LOCAIS — o ESP32 entende sozinho os pedidos do dia a dia, sem IA e sem Netlify:
//   hora, data, volume, timer, alarme, cancelar timers/alarmes, desligar o microfone e "para".
// Entrada: o texto do Whisper (Groq). Saida: um LocalIntent (LI_NONE = manda para a nuvem).
// As regras sao conservadoras de proposito: na duvida, a frase vai para a IA.
// C++ puro (sem Arduino) para poder ser testado no PC: veja firmware/tests/local_intents_test.cpp.
// ============================================================================
#include <string.h>
#include <stdlib.h>
#include <stdint.h>

enum LocalKind {
  LI_NONE, LI_TIME, LI_DATE, LI_VOL_SET, LI_VOL_UP, LI_VOL_DOWN,
  LI_TIMER, LI_TIMER_CANCEL, LI_ALARM, LI_ALARM_CLEAR, LI_MIC_OFF, LI_STOP
};

struct LocalIntent {
  LocalKind kind = LI_NONE;
  int a = 0;           // VOL_SET: volume | TIMER: segundos | ALARM: hora
  int b = 0;           // ALARM: minuto
  bool daily = false;  // ALARM: todo dia
  char label[31] = ""; // TIMER: rotulo ("arroz")
};

namespace li {

static const int MAXT = 32;
struct Toks { char w[MAXT][20]; int n = 0; };

/** Minusculas, sem acento, pontuacao vira espaco; "7h30", "7:30", "10%" e "5min" sao separados. */
static void normalize(const char* in, char* out, size_t cap) {
  size_t o = 0;
  auto put = [&](char c) { if (o + 1 < cap) out[o++] = c; };
  char prev = ' ';
  for (const unsigned char* p = (const unsigned char*)in; *p && o + 2 < cap; ++p) {
    char c = 0;
    if (*p == 0xC3 && p[1]) {                                  // UTF-8 latin-1: letras acentuadas
      unsigned char x = p[1] | 0x20; ++p;                       // maiuscula -> minuscula
      if (x >= 0xA0 && x <= 0xA5) c = 'a'; else if (x == 0xA7) c = 'c';
      else if (x >= 0xA8 && x <= 0xAB) c = 'e'; else if (x >= 0xAC && x <= 0xAF) c = 'i';
      else if (x >= 0xB2 && x <= 0xB6) c = 'o'; else if (x >= 0xB9 && x <= 0xBC) c = 'u';
      else c = ' ';
    } else if (*p >= 'A' && *p <= 'Z') c = *p + 32;
    else if ((*p >= 'a' && *p <= 'z') || (*p >= '0' && *p <= '9') || *p == '%') c = *p;
    else if (*p == ':') c = 'h';                                // 7:30 -> 7h30
    else if (*p >= 0x80) { while ((p[1] & 0xC0) == 0x80) ++p; c = ' '; }   // outro UTF-8: ignora
    else c = ' ';
    bool dig = c >= '0' && c <= '9', pdig = prev >= '0' && prev <= '9';
    if (c != ' ' && prev != ' ' && dig != pdig) put(' ');      // 7h30 -> 7 h 30 | 10% -> 10 %
    if (c == '%' && prev != ' ') put(' ');
    if (c == ' ' && prev == ' ') continue;
    put(c);
    prev = c;
  }
  while (o && out[o - 1] == ' ') --o;
  out[o] = 0;
}

static bool isFiller(const char* w) {
  static const char* F[] = {"jarvis", "ei", "hey", "ok", "okay", "favor", "porfavor", "ai", "entao", "tipo", "beleza"};
  for (const char* f : F) if (!strcmp(w, f)) return true;
  return false;
}

static void tokenize(const char* s, Toks& t) {
  t.n = 0;
  char buf[200];
  normalize(s, buf, sizeof(buf));
  char* save = nullptr;
  for (char* w = strtok_r(buf, " ", &save); w && t.n < MAXT; w = strtok_r(nullptr, " ", &save)) {
    if (isFiller(w)) continue;
    if (!strcmp(w, "por") && t.n == 0) continue;               // "por favor" no comeco
    strncpy(t.w[t.n], w, 19); t.w[t.n][19] = 0; t.n++;
  }
  if (t.n && !strcmp(t.w[t.n - 1], "por")) t.n--;              // "... por favor" no fim
}

static bool eq(const Toks& t, int i, const char* w) { return i >= 0 && i < t.n && !strcmp(t.w[i], w); }
static bool any(const Toks& t, int i, const char* const* ws) { for (; *ws; ++ws) if (eq(t, i, *ws)) return true; return false; }
static int find(const Toks& t, const char* const* ws, int from = 0) { for (int i = from; i < t.n; ++i) if (any(t, i, ws)) return i; return -1; }

/** Frase inteira (sem as palavras "ignoradas") e igual a uma das opcoes? */
static bool phrase(const Toks& t, const char* const* opts, const char* const* ignore) {
  char joined[160] = "";
  for (int i = 0; i < t.n; ++i) {
    if (ignore && any(t, i, ignore)) continue;
    if (joined[0]) strncat(joined, " ", sizeof(joined) - strlen(joined) - 1);
    strncat(joined, t.w[i], sizeof(joined) - strlen(joined) - 1);
  }
  for (; *opts; ++opts) if (!strcmp(joined, *opts)) return true;
  return false;
}

/** Todas as palavras estao no vocabulario permitido (ou sao numeros)? */

static int unitWord(const char* w) {
  static const char* U[] = {"zero", "um", "dois", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze",
                            "catorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"};
  for (int i = 0; i < 20; ++i) if (!strcmp(w, U[i])) return i;
  if (!strcmp(w, "uma")) return 1;
  if (!strcmp(w, "duas")) return 2;
  if (!strcmp(w, "quatorze")) return 14;
  return -1;
}
static int tensWord(const char* w) {
  static const char* T[] = {"vinte", "trinta", "quarenta", "cinquenta", "sessenta"};
  for (int i = 0; i < 5; ++i) if (!strcmp(w, T[i])) return 20 + i * 10;
  if (!strcmp(w, "cem")) return 100;
  return -1;
}

/** Todas as palavras estao no vocabulario permitido (ou sao numeros)? */
static bool onlyFrom(const Toks& t, const char* const* vocab) {
  for (int i = 0; i < t.n; ++i) {
    if (t.w[i][0] >= '0' && t.w[i][0] <= '9') continue;
    if (unitWord(t.w[i]) >= 0 || tensWord(t.w[i]) >= 0) continue;
    if (!any(t, i, vocab)) return false;
  }
  return true;
}

/** Numero em t[i] (digitos ou por extenso ate 100, "vinte e cinco"). Retorna -1 se nao for numero. */
static int number(const Toks& t, int i, int* used) {
  *used = 0;
  if (i >= t.n) return -1;
  const char* w = t.w[i];
  if (w[0] >= '0' && w[0] <= '9') { *used = 1; return atoi(w); }
  int v = unitWord(w);
  if (v >= 0) { *used = 1; return v; }
  v = tensWord(w);
  if (v < 0) return -1;
  *used = 1;
  int u, k;
  if (v < 100 && eq(t, i + 1, "e") && (u = number(t, i + 2, &k)) > 0 && u < 10 && k == 1) { *used = 3; v += u; }
  return v;
}

// ---------------------------------------------------------------- cada comando
static const char* const ASK[] = {"me", "diz", "diga", "fala", "fale", "voce", "sabe", "sabe", "poderia", "pode", "agora", "atual", nullptr};

static bool timeQ(const Toks& t) {
  static const char* const O[] = {"que horas sao", "que hora e", "que horas e", "que horas", "horas", "as horas", "que horas que sao",
                                  "quantas horas", "qual a hora", "qual e a hora", "hora certa", "a hora certa",
                                  "qual o horario", "qual e o horario", "o horario", "horario", "que horario e", nullptr};
  return phrase(t, O, ASK);
}
static bool dateQ(const Toks& t) {
  static const char* const O[] = {"que dia e hoje", "que dia hoje", "hoje e que dia", "que dia e", "qual a data de hoje", "qual e a data de hoje",
                                  "qual a data", "qual e a data", "que data e hoje", "a data de hoje", "data de hoje", "dia de hoje",
                                  "que dia da semana e hoje", "que dia do mes e hoje", nullptr};
  return phrase(t, O, ASK);
}

static bool volume(const Toks& t, LocalIntent& r) {
  static const char* const UP[] = {"aumenta", "aumente", "aumentar", "sobe", "suba", "subir", nullptr};
  static const char* const DOWN[] = {"abaixa", "abaixe", "abaixar", "diminui", "diminua", "diminuir", "baixa", "baixe", "desce", "desca", nullptr};
  static const char* const V[] = {"volume", "aumenta", "aumente", "aumentar", "sobe", "suba", "subir", "abaixa", "abaixe", "abaixar", "diminui", "diminua",
                                  "diminuir", "baixa", "baixe", "desce", "desca", "som", "musica", "da", "do", "a", "o", "no", "em", "para", "pra", "pro", "por", "cento", "%", "um", "pouco",
                                  "mais", "alto", "baixo", "coloca", "poe", "bota", "deixa", "muda", "ajusta", "maximo", "minimo", "fala", "fale",
                                  "e", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa", "cem", "dez", "quinze", nullptr};
  static const char* const VW[] = {"volume", "som", "musica", nullptr};   // "abaixa a musica", "aumenta o som"
  static const char* const MAIS[] = {"mais", nullptr};
  static const char* const MAX[] = {"maximo", nullptr};
  static const char* const MIN[] = {"minimo", nullptr};
  static const char* const PCT[] = {"%", "cento", nullptr};
  if (!onlyFrom(t, V)) return false;
  bool hasVol = find(t, VW) >= 0;
  int iMais = find(t, MAIS);
  bool louder = iMais >= 0 && eq(t, iMais + 1, "alto"), softer = iMais >= 0 && eq(t, iMais + 1, "baixo");
  if (!hasVol && !louder && !softer) return false;
  for (int i = 0; i < t.n; ++i) {                                  // "volume 60", "volume em sessenta por cento"
    int used, v = number(t, i, &used);
    static const char* const TENS[] = {"setenta", "oitenta", "noventa", nullptr};
    if (v < 0 && any(t, i, TENS)) v = eq(t, i, "setenta") ? 70 : eq(t, i, "oitenta") ? 80 : 90;
    if (v >= 0 && !(v == 1 && eq(t, i + 1, "pouco"))) {
      if (v <= 10 && find(t, PCT) < 0) v *= 10;                // "volume 7" = 70%
      r.kind = LI_VOL_SET; r.a = v > 100 ? 100 : v; return true;
    }
  }
  if (find(t, MAX) >= 0) { r.kind = LI_VOL_SET; r.a = 100; return true; }
  if (find(t, MIN) >= 0) { r.kind = LI_VOL_SET; r.a = 10; return true; }
  if (find(t, UP) >= 0 || louder) { r.kind = LI_VOL_UP; return true; }
  if (find(t, DOWN) >= 0 || softer) { r.kind = LI_VOL_DOWN; return true; }
  return false;
}

static const char* const TIMERW[] = {"timer", "timers", "temporizador", "temporizadores", "cronometro", "cronometros", nullptr};
static const char* const CANCEL[] = {"cancela", "cancele", "cancelar", "para", "pare", "parar", "desliga", "desligue", "desligar", "apaga", "apague",
                                     "apagar", "tira", "tire", "remove", "remova", "zera", "zere", "limpa", nullptr};

static bool timer(const Toks& t, LocalIntent& r) {
  int it = find(t, TIMERW);
  if (it < 0) return false;
  static const char* const NO[] = {"quanto", "quantos", "falta", "faltam", "lista", "quais", "tem", "restante", "daqui", nullptr};
  if (find(t, NO) >= 0) return false;
  int ic = find(t, CANCEL);
  if (ic >= 0 && ic < it) {                                      // "cancela o timer" (o verbo vem antes)
    int u; for (int i = 0; i < t.n; ++i) if (number(t, i, &u) >= 0) return false;   // "cancela o timer de 5 min": deixa a IA escolher
    r.kind = LI_TIMER_CANCEL; return true;
  }
  long secs = 0;
  int labelFrom = -1;
  for (int i = it + 1; i < t.n;) {
    int used, v = number(t, i, &used);
    if (eq(t, i, "meia") && (eq(t, i + 1, "hora"))) { secs += 1800; i += 2; labelFrom = i; continue; }
    if (v < 0) {
      if (eq(t, i, "e") && eq(t, i + 1, "meio") && secs) { secs += secs >= 3600 ? 1800 : 30; i += 2; labelFrom = i; continue; }
      if (eq(t, i, "e") && eq(t, i + 1, "meia") && secs) { secs += 1800; i += 2; labelFrom = i; continue; }
      ++i; continue;
    }
    const char* u = i + used < t.n ? t.w[i + used] : "";
    long mul = 0;
    if (!strncmp(u, "hora", 4) || !strcmp(u, "h")) mul = 3600;
    else if (!strncmp(u, "minuto", 6) || !strcmp(u, "min") || !strcmp(u, "mim")) mul = 60;
    else if (!strncmp(u, "segundo", 7) || !strcmp(u, "seg") || !strcmp(u, "s")) mul = 1;
    if (!mul) return false;                                       // numero sem unidade: deixa a IA decidir
    secs += v * mul;
    i += used + 1;
    labelFrom = i;
  }
  if (secs <= 0 || secs > 24L * 3600) return false;
  r.kind = LI_TIMER; r.a = (int)secs;
  // rotulo: "timer de 10 minutos para o arroz" -> "arroz"
  if (labelFrom >= 0 && labelFrom < t.n && (eq(t, labelFrom, "para") || eq(t, labelFrom, "pra") || eq(t, labelFrom, "pro") || eq(t, labelFrom, "do") || eq(t, labelFrom, "da"))) {
    int i = labelFrom + 1;
    if (eq(t, i, "o") || eq(t, i, "a") || eq(t, i, "os") || eq(t, i, "as")) ++i;
    for (; i < t.n; ++i) {
      if (r.label[0]) strncat(r.label, " ", sizeof(r.label) - strlen(r.label) - 1);
      strncat(r.label, t.w[i], sizeof(r.label) - strlen(r.label) - 1);
    }
  }
  return true;
}

static bool alarm(const Toks& t, LocalIntent& r) {
  static const char* const AW[] = {"alarme", "alarmes", "despertador", "despertadores", nullptr};
  static const char* const NO[] = {"daqui", "segunda", "terca", "quarta", "quinta", "sexta", "sabado", "domingo", "semana", "dia", "uteis",
                                   "quais", "lista", "tenho", "tem", "quantos", "proximo", "muda", "mudar", "troca", "trocar", "nome", "chamado", nullptr};
  int ia = find(t, AW);
  int iac = -1;
  for (int i = 0; i + 1 < t.n; ++i)
    if (eq(t, i, "me") && (eq(t, i + 1, "acorda") || eq(t, i + 1, "acorde") || eq(t, i + 1, "acordar") || eq(t, i + 1, "desperta"))) iac = i;
  if (ia < 0 && iac < 0) return false;
  // "apaga todos os alarmes"
  static const char* const TODOS[] = {"todos", nullptr};
  int ic = find(t, CANCEL);
  if (ia >= 0 && ic >= 0 && ic < ia) {                           // o verbo vem antes: "apaga todos os alarmes"
    if (find(t, TODOS) >= 0) { r.kind = LI_ALARM_CLEAR; return true; }
    return false;                                                // um alarme especifico: a IA escolhe qual
  }
  bool daily = false;
  for (int i = 0; i < t.n; ++i) {
    if ((eq(t, i, "todo") && eq(t, i + 1, "dia")) || (eq(t, i, "todos") && eq(t, i + 1, "os") && eq(t, i + 2, "dias")) || eq(t, i, "diario") || eq(t, i, "diariamente"))
      daily = true;
  }
  // tira "todo dia" antes de checar as palavras proibidas ("dia")
  Toks c; c.n = 0;
  for (int i = 0; i < t.n; ++i) {
    if (eq(t, i, "todo") && eq(t, i + 1, "dia")) { ++i; continue; }
    if (eq(t, i, "todos") && eq(t, i + 1, "os") && eq(t, i + 2, "dias")) { i += 2; continue; }
    if (eq(t, i, "meio") && eq(t, i + 1, "dia")) { strcpy(c.w[c.n++], "meiodia"); ++i; continue; }
    if (eq(t, i, "meia") && eq(t, i + 1, "noite")) { strcpy(c.w[c.n++], "meianoite"); ++i; continue; }
    memcpy(c.w[c.n++], t.w[i], 20);
  }
  if (find(c, NO) >= 0) return false;
  // hora
  int h = -1, m = 0, pos = -1;
  for (int i = 0; i < c.n && h < 0; ++i) {
    if (eq(c, i, "meiodia")) { h = 12; pos = i + 1; break; }
    if (eq(c, i, "meianoite")) { h = 0; pos = i + 1; break; }
    int used, v = number(c, i, &used);
    if (v < 0 || v > 23) continue;
    bool after = i > 0 && (eq(c, i - 1, "as") || eq(c, i - 1, "a") || eq(c, i - 1, "para") || eq(c, i - 1, "pra") || eq(c, i - 1, "pras"));
    bool unit = eq(c, i + used, "h") || eq(c, i + used, "hora") || eq(c, i + used, "horas");
    if (!after && !unit) continue;
    h = v; pos = i + used;
    if (unit) ++pos;
  }
  if (h < 0) return false;
  // minutos: "e trinta", "30", "e meia", "e quinze"
  int i = pos;
  if (eq(c, i, "e")) ++i;
  int used;
  if (eq(c, i, "meia")) { m = 30; ++i; }
  else { int v = number(c, i, &used); if (v >= 0 && v < 60) { m = v; i += used; if (eq(c, i, "minuto") || eq(c, i, "minutos") || eq(c, i, "min")) ++i; } }
  // periodo
  for (int k = i; k < c.n; ++k) {
    if ((eq(c, k, "tarde") || eq(c, k, "noite")) && h < 12 && h > 0) h += 12;
  }
  r.kind = LI_ALARM; r.a = h; r.b = m; r.daily = daily;
  return true;
}

static bool micOff(const Toks& t) {
  static const char* const O[] = {"desliga o microfone", "desligar o microfone", "desligue o microfone", "desliga microfone", "desligar microfone",
                                  "modo privacidade", "ativa o modo privacidade", "ativar modo privacidade", nullptr};
  return phrase(t, O, nullptr);
}

static bool stop(const Toks& t) {
  static const char* const O[] = {"para", "pare", "parar", "cancela", "cancelar", "esquece", "esqueca", "deixa", "deixa pra la", "deixa para la",
                                  "nada", "nao", "nao nada", "nao obrigado", "obrigado", "obrigada", "valeu", "tchau", "silencio", "chega",
                                  "era so isso", "so isso", "e so isso", "nao precisa", "tudo bem", "certo obrigado", "muito obrigado", nullptr};
  return phrase(t, O, nullptr);
}

}  // namespace li

/** Texto do Whisper -> comando local (ou LI_NONE para mandar a nuvem). */
static LocalIntent parseLocal(const char* text) {
  LocalIntent r;
  li::Toks t;
  li::tokenize(text, t);
  if (t.n == 0) return r;
  if (li::stop(t)) { r.kind = LI_STOP; return r; }
  if (li::timeQ(t)) { r.kind = LI_TIME; return r; }
  if (li::dateQ(t)) { r.kind = LI_DATE; return r; }
  if (li::micOff(t)) { r.kind = LI_MIC_OFF; return r; }
  if (li::timer(t, r)) return r;
  r = LocalIntent();
  if (li::alarm(t, r)) return r;
  r = LocalIntent();
  if (li::volume(t, r)) return r;
  return LocalIntent();
}
