// Caminho rapido do cerebro. Cada pedido vai para o recurso mais adequado:
//   1. Regras diretas (sem IA): musica, casa, clima, noticias, cotacoes, Biblia, rotinas, listas e briefing.
//   2. Groq (gpt-oss-20b, ~1000 tokens/s): perguntas e conversa livre, sem ferramentas.
//   3. Gemini + ferramentas (agent.mjs): o que sobrar e precisar de ferramenta (lembretes com data, planos...).
// Hora, data, volume, timers, alarmes simples e "parar" nem chegam aqui: o ESP32 responde sozinho.
import { getJSON } from "./store.mjs";
import { norm, zoned, WEEKDAYS, MONTHS, fetchJSON } from "./util.mjs";
import { spotify } from "./spotify.mjs";
import { smartDevices, smartControl } from "./tuya.mjs";
import { bible, verseOfDay } from "./youversion.mjs";
import { weatherSpoken, newsSpoken, quotesSpoken } from "./info.mjs";
import * as A from "./assistant.mjs";

export const DEFAULT_CHAT_MODEL = "openai/gpt-oss-20b";

/** Texto do Whisper -> forma comparavel: sem acento, sem pontuacao, sem "Jarvis" e "por favor". */
export function clean(text) {
  return norm(text).replace(/[^a-z0-9% ]+/g, " ").replace(/\b(jarvis|por favor|porfavor|ei|hey|ok)\b/g, " ").replace(/\s+/g, " ").trim();
}

const deviceWords = "(?:a |o |as |os )?(?:luz(?:es)?|lampada|abajur|led|fita|tomada|ar condicionado|ar|ventilador|tv|televisao)?";

/** Pedidos resolvidos por regra, sem IA. null = nao reconheceu (segue para o Groq ou o Gemini). */
export async function routeDirect(text, st = {}, ctx = {}) {
  const t = clean(text);
  if (!t) return null;
  const say = (reply, actions = []) => ({ reply, actions, via: "regra" });
  let m;

  // ---------------------------------------------------------------- Spotify
  // "pausa", "pausar a musica", "pode parar essa musica", "para de tocar", "desliga o som"... (antes so 6 frases exatas;
  // o resto caia no Groq, que respondia sem pausar)
  if (/^(?:(?:pode|voce pode|da|de) (?:uma )?)?(?:pausa|pause|pausar|pausei|para|pare|parar|interrompe|interromper)(?: (?:a|o|na|no|essa|esta|esse|este|nessa|nesta))?(?: (?:musica|som|playlist|faixa|cancao|louvor))?(?: (?:agora|ai|um pouco|pra mim|por enquanto))?$/.test(t)
      || /^(?:para|pare|parar) de tocar\b|^(?:desliga|desligar|desliga ai)(?: a| o)? (?:musica|som)$/.test(t)) return say((await spotify({ action: "pause" })).message);
  if (/^(continua|continuar|retoma|retomar|volta a tocar|despausa|play)( a musica)?$/.test(t)) return say((await spotify({ action: "resume" })).message);
  if (/^(proxima|pula|pular|passa|avanca)( musica| faixa| essa)?$/.test(t)) return say((await spotify({ action: "next" })).message);
  if (/^(volta|voltar|anterior)( a)?( musica| faixa)?( anterior)?$/.test(t)) return say((await spotify({ action: "previous" })).message);
  if (/^(que|qual) musica (e essa|esta tocando|ta tocando)$|^o que (esta|ta) tocando$/.test(t)) return say((await spotify({ action: "now_playing" })).message);
  if ((m = t.match(/^(?:toca|tocar|play|quero ouvir|(?:coloca|bota|poe)(?=.*\b(?:musica|playlist|album|som)\b))(?: a| o| as| os| uma| um)? (.{2,80}?)(?: no spotify)?$/))
      && !/\b(lista|alarme|timer|lembrete|despertador|volume)\b/.test(m[1])) {
    let q = m[1], type = "track";
    if (/\bplaylist\b/.test(q)) { type = "playlist"; q = q.replace(/\b(a |uma |minha |minhas |as )?playlists?( de| do| da| chamada)?\b/, "").replace(/^(minha|minhas)\b/, "").trim(); }
    else if ((m = q.match(/^(?:musicas?|som) (?:d[aoe]s?|da banda|do cantor|da cantora) (.+)$/))) { type = "artist"; q = m[1]; }
    else if ((m = q.match(/^(?:o )?album (.+)$/))) { type = "album"; q = m[1]; }
    if (q.length >= 2) return say((await spotify({ action: "play_query", q, type })).message);
  }

  // ---------------------------------------------------------------- casa (so com dispositivo cadastrado)
  if ((m = t.match(new RegExp(`^(liga|ligar|acende|acender|desliga|desligar|apaga|apagar) ${deviceWords}\\s*(?:d[aoe]s? )?(.{1,40})$`)))) {
    const on = /^(liga|ligar|acende|acender)$/.test(m[1]);
    const name = m[2].trim();
    const devs = await smartDevices();
    const hit = devs.find((d) => [d.name, ...String(d.aliases || "").split(",")].map(norm).filter(Boolean).some((x) => x === name || x.includes(name) || name.includes(x)));
    if (hit) return say(await smartControl(hit.name, on ? "on" : "off"));
  }

  // ---------------------------------------------------------------- informacoes
  if (/^(como (esta|ta) o |qual (e |a )?|e o |e a )?(clima|tempo|previsao( do tempo)?|temperatura)( hoje| agora| de hoje| la fora)?$|^vai chover( hoje)?$/.test(t)) return say(await weatherSpoken());
  if (/^(quais (sao )?as |me (da|de|conta|fala) as |ultimas )?noticias( de hoje| do dia)?$/.test(t)) return say(await newsSpoken("", 4));
  if (/^(cotacao|cotacoes)( do dia| de hoje)?$|^quanto (esta|ta) o (dolar|euro|bitcoin)( hoje)?$/.test(t)) return say(await quotesSpoken());

  // ---------------------------------------------------------------- Biblia (YouVersion)
  if (/^(qual (e )?o )?versiculo do dia$/.test(t)) { const v = await verseOfDay(); return say(`Versículo do dia, ${v.reference}: ${v.text}`); }
  if (/^(le |ler |leia )?(o |meu )?(devocional|plano( de leitura| biblico)?|leitura)( de hoje| do dia)?$/.test(t)) return say((await bible({ action: "read_plan_day" })).spoken);

  // ---------------------------------------------------------------- rotinas, briefing e listas
  if (/^(briefing|resumo do dia|meu dia|como esta meu dia)$/.test(t) && ctx.briefing) return say(await ctx.briefing(st));
  if ((m = t.match(/^(?:ativa |ativar |inicia |iniciar |roda |rodar |executa |executar )?(?:a |o )?(?:rotina|modo) (.{2,40})$/)) && ctx.runRoutine) {
    const r = A.findRoutine(await A.loadRoutines(), m[1]);
    if (r) { const out = await ctx.runRoutine(r, { st }); return say(out.spoken, out.actions); }
  }
  if ((m = t.match(/^(?:adiciona|adicionar|coloca|colocar|bota|poe|inclui|incluir|anota) (.{1,120}?) na lista(?: de| da| do)? ?([a-z ]{0,30})$/))) {
    return say((await A.listAdd(m[2] || "compras", m[1])).spoken);
  }
  if ((m = t.match(/^(?:o que tem|que tem|o que falta|le|ler|leia)(?: na| a) lista(?: de| da| do)? ?([a-z ]{0,30})$/))) return say((await A.listRead(m[1] || "compras")).spoken);
  return null;
}

/** Pedidos que precisam de ferramenta (vao para o Gemini). O resto e conversa: Groq responde. */
const TOOLISH = new RegExp("\\b(" + [
  "lembr\\w*", "alarme\\w*", "despert\\w*", "acorda", "timer\\w*", "temporizador", "cronometro", "lista\\w*", "anot\\w*", "nota\\w*",
  "spotify", "musica\\w*", "toca\\w*", "playlist", "album", "pausa\\w*", "biblia", "versiculo\\w*", "devocional", "plano\\w*", "salmo\\w*",
  "capitulo", "luz\\w*", "lampada\\w*", "liga\\w*", "desliga\\w*", "acende", "apaga", "ar condicionado", "tomada", "ventilador",
  "rotina\\w*", "modo", "noticia\\w*", "cotac\\w*", "dolar", "euro", "bitcoin", "clima", "previsao", "chov\\w*", "chuva", "temperatura",
  "aniversari\\w*", "data especial", "quantos dias faltam", "briefing", "volume", "microfone", "status",
].join("|") + ")\\b");
export const needsTools = (text) => TOOLISH.test(clean(text));

async function chatPrompt(st) {
  const s = { user_name: "", ...(await getJSON("settings", {})) }, now = zoned();
  return "Voce e o J.A.R.V.I.S., assistente de voz pessoal. Responda SEMPRE em portugues do Brasil, em texto puro para ser falado " +
    `(sem markdown, sem listas, sem emojis), elegante e direto: no maximo 3 frases curtas. Trate o usuario por ${s.user_name || "senhor"}. ` +
    `Agora: ${WEEKDAYS[now.wd]}, ${now.d} de ${MONTHS[now.mo - 1]} de ${now.y}, ${now.h}:${String(now.mi).padStart(2, "0")}. ` +
    "Escreva numeros e siglas como devem ser falados quando ajudar a pronuncia. Se nao souber, diga que nao sabe.";
}

/** Conversa livre no Groq. Retorna { reply } ou { error }. `history` = [[usuario, jarvis], ...]. */
export async function groqChat(text, history = [], st = {}) {
  const sec = await getJSON("secrets", {});
  const key = sec.groq_api_key || process.env.GROQ_API_KEY;
  if (!key) return { error: "sem chave do Groq" };
  const model = sec.chat_model || process.env.GROQ_CHAT_MODEL || DEFAULT_CHAT_MODEL;
  const messages = [{ role: "system", content: await chatPrompt(st) }];
  for (const [u, a] of history.slice(-4)) messages.push({ role: "user", content: u }, { role: "assistant", content: a });
  messages.push({ role: "user", content: text });
  const body = { model, messages, temperature: 0.5, max_completion_tokens: 500 };
  if (/gpt-oss/.test(model)) Object.assign(body, { reasoning_effort: "low", include_reasoning: false });
  const r = await fetchJSON("https://api.groq.com/openai/v1/chat/completions",
    { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify(body) }, 8000);
  const reply = r.status === 200 ? String(r.json?.choices?.[0]?.message?.content || "").trim() : "";
  return reply ? { reply, model } : { error: `Groq HTTP ${r.status}: ${String(r.text || "").slice(0, 150)}` };
}
