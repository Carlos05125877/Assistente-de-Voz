// Teste no PC dos comandos locais:  g++ -std=c++17 -Wall -I../jarvis_s3 local_intents_test.cpp -o t && ./t
#include <cstdio>
#include <cstring>
#include "local_intents.h"

static int fails = 0, total = 0;
static void check(const char* text, LocalKind k, int a = -1, int b = -1, int daily = -1, const char* label = nullptr) {
  ++total;
  LocalIntent r = parseLocal(text);
  bool ok = r.kind == k && (a < 0 || r.a == a) && (b < 0 || r.b == b) && (daily < 0 || r.daily == (bool)daily) && (!label || !strcmp(r.label, label));
  if (!ok) { ++fails; printf("FALHOU: \"%s\" -> kind=%d a=%d b=%d daily=%d label='%s' (esperado kind=%d a=%d b=%d)\n", text, r.kind, r.a, r.b, r.daily, r.label, k, a, b); }
}

int main() {
  // hora e data
  check("Que horas são?", LI_TIME);
  check("Jarvis, que horas são agora?", LI_TIME);
  check("Você sabe que horas são?", LI_TIME);
  check("Me diz as horas, por favor.", LI_TIME);
  check("Qual o horário?", LI_TIME);
  check("Qual é o horário agora?", LI_TIME);
  check("Que horas são em Tóquio?", LI_NONE);
  check("Que dia é hoje?", LI_DATE);
  check("Qual é a data de hoje?", LI_DATE);
  check("Que dia é hoje o aniversário da Maria?", LI_NONE);
  // volume
  check("Aumenta o volume.", LI_VOL_UP);
  check("Abaixa o volume um pouco.", LI_VOL_DOWN);
  check("Fala mais alto.", LI_VOL_UP);
  check("Volume 60.", LI_VOL_SET, 60);
  check("Abaixa a música.", LI_VOL_DOWN);
  check("Aumenta o som.", LI_VOL_UP);
  check("Abaixa um pouco o volume da música.", LI_VOL_DOWN);
  check("Toca a música Sublime.", LI_NONE);
  check("Para a música.", LI_NONE);
  check("Volume em 35%.", LI_VOL_SET, 35);
  check("Coloca o volume em sete.", LI_VOL_SET, 70);
  check("Volume no máximo.", LI_VOL_SET, 100);
  check("Aumenta o volume do Spotify.", LI_NONE);
  // timer
  check("Coloca um timer de 5 minutos.", LI_TIMER, 300);
  check("Timer de um minuto e meio.", LI_TIMER, 90);
  check("Timer de 1 hora e 30 minutos.", LI_TIMER, 5400);
  check("Cria um temporizador de meia hora.", LI_TIMER, 1800);
  check("Timer de dez minutos para o arroz.", LI_TIMER, 600, -1, -1, "arroz");
  check("Timer de 30 segundos", LI_TIMER, 30);
  check("Cancela o timer.", LI_TIMER_CANCEL);
  check("Para os timers.", LI_TIMER_CANCEL);
  check("Quanto falta no timer?", LI_NONE);
  check("Timer de 5", LI_NONE);
  // alarme
  check("Me acorda às 7.", LI_ALARM, 7, 0, 0);
  check("Coloca um alarme para 6:30.", LI_ALARM, 6, 30, 0);
  check("Alarme às sete e meia todo dia.", LI_ALARM, 7, 30, 1);
  check("Alarme para as 7 da noite.", LI_ALARM, 19, 0);
  check("Cria um despertador às 5h45 todos os dias.", LI_ALARM, 5, 45, 1);
  check("Alarme ao meio-dia.", LI_ALARM, 12, 0);
  check("Me acorda daqui a 8 horas.", LI_NONE);
  check("Alarme segunda às 7.", LI_NONE);
  check("Quais alarmes eu tenho?", LI_NONE);
  check("Apaga todos os alarmes.", LI_ALARM_CLEAR);
  check("Apaga o alarme das 7.", LI_NONE);
  // outros
  check("Desliga o microfone.", LI_MIC_OFF);
  check("Para.", LI_STOP);
  check("Obrigado, Jarvis.", LI_STOP);
  check("Deixa pra lá.", LI_STOP);
  check("Quem descobriu o Brasil?", LI_NONE);
  check("Toca Legião Urbana.", LI_NONE);
  check("Liga a luz da sala.", LI_NONE);
  check("", LI_NONE);
  printf("%d/%d ok\n", total - fails, total);
  return fails ? 1 : 0;
}
