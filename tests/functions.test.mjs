// Testes offline das funcoes do Netlify: Blobs, TTS, Gemini e APIs externas sao simulados.
// Rode com: npm test
import test from "node:test";
import assert from "node:assert/strict";

// ---- simuladores
const mem = new Map();
globalThis.__JARVIS_STORE__ = {
  async get(k) { return mem.has(k) ? JSON.parse(mem.get(k)) : null; },
  async setJSON(k, v) { mem.set(k, JSON.stringify(v)); },
  async delete(k) { mem.delete(k); },
};
globalThis.__JARVIS_TTS__ = async function* (text) { yield new TextEncoder().encode(`MP3[${text.length}]`); };
globalThis.__JARVIS_ENV__ = { PANEL_PASSWORD: "segredo", DEVICE_TOKEN: "tok123" };
let geminiReply = null, groqReply = null;
const spotifyPlays = [];
const calls = [];
globalThis.fetch = async (url, opts = {}) => {
  url = String(url); calls.push(url);
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
  if (url.includes("generativelanguage")) return J(geminiReply);
  if (url.includes("api.groq.com/openai/v1/chat")) {
    if (!groqReply) return J({ error: { message: "fora do ar" } }, 503);
    const b = JSON.parse(opts.body);
    calls.push("groq:" + b.model + ":" + (b.reasoning_effort || ""));
    return J({ choices: [{ message: { content: groqReply } }] });
  }
  if (url.includes("view.json?id=404")) return J({ response: { code: 404 } }, 404);
  if (url.includes("view.json?id=888")) return J({ response: { data: { name: { default: "Esperança" }, total_days: 3 } } });
  if (url.includes("reading-plans.youversionapi.com/3.1/view.json")) return J({ response: { data: { name: { default: "Ansiedade" }, total_days: 7 } } });
  if (url.includes("references.json")) return J({ response: { data: { additional_content: { html: { default: "<p>Não andem ansiosos.</p>" } }, references: ["PHP.4.6-7"] } } });
  if (url.includes("bible.youversionapi.com/3.1/chapter.json"))
    return J({ response: { data: { content: '<div><span class="verse" data-usfm="PHP.4.6"><span class="label">6</span><span class="content">Não andem ansiosos por coisa alguma.</span></span><span class="verse" data-usfm="PHP.4.7"><span class="content">E a paz de Deus guardará.</span></span></div>' } } });
  if (url.includes("open-meteo")) return J({ current: { temperature_2m: 25, apparent_temperature: 26, relative_humidity_2m: 60, wind_speed_10m: 8, weather_code: 1 }, daily: { time: ["2026-11-21"], temperature_2m_max: [30], temperature_2m_min: [18], precipitation_probability_max: [10], weather_code: [1] } });
  if (url.startsWith("https://api.spotify.com/v1/me/playlists"))
    return J({ items: [{ name: "Treino Pesado", uri: "spotify:playlist:abc", images: [{ url: "https://i/1.jpg" }], tracks: { total: 12 } },
                       { name: "Rock Nacional", uri: "spotify:playlist:def", images: [], tracks: { total: 30 } }], next: null });
  if (url.startsWith("https://api.spotify.com/v1/me/player/play")) { spotifyPlays.push(JSON.parse(opts.body || "{}")); return new Response(null, { status: 204 }); }
  if (url.startsWith("https://api.spotify.com/v1/search")) { spotifyPlays.push({ search: url }); return J({ playlists: { items: [] }, tracks: { items: [] } }); }
  return new Response("", { status: 404 });
};

const { default: api } = await import("../netlify/functions/api.mjs");
const { default: voice } = await import("../netlify/functions/voice.mjs");
const DEV = { "X-Device-Token": "tok123", "Content-Type": "application/json" };
const req = (path, { method = "GET", headers = {}, body } = {}) => new Request("https://jarvis.netlify.app" + path, { method, headers, body: body && typeof body !== "string" ? JSON.stringify(body) : body });
const fnCall = (name, args) => ({ candidates: [{ content: { parts: [{ functionCall: { name, args } }] } }] });
let cookie = "";

test("painel exige login e aceita a senha", async () => {
  assert.equal((await api(req("/api/state"))).status, 401);
  assert.equal((await api(req("/login", { method: "POST", body: "password=errada", headers: { "Content-Type": "application/x-www-form-urlencoded" } }))).status, 401);
  const ok = await api(req("/login", { method: "POST", body: "password=segredo", headers: { "Content-Type": "application/x-www-form-urlencoded" } }));
  assert.equal(ok.status, 302);
  cookie = ok.headers.get("set-cookie").split(";")[0];
  const st = await (await api(req("/api/state", { headers: { cookie } }))).json();
  assert.equal(st.device.online, false);
  assert.ok(Array.isArray(st.voices));
});

test("ESP32: token invalido e recusado", async () => {
  assert.equal((await api(req("/api/sync", { method: "POST", headers: { "X-Device-Token": "x" }, body: {} }))).status, 401);
  assert.equal((await voice(req("/api/turn", { method: "POST", headers: { "X-Device-Token": "x" }, body: { text: "oi" } }))).status, 401);
});

test("sync entrega config 1x, fila de comandos e modo rapido com painel aberto", async () => {
  await api(req("/api/secrets", { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: { groq_api_key: "gsk_abc", gemini_api_key: "g1" } }));
  let r = await (await api(req("/api/sync", { method: "POST", headers: DEV, body: { st: { heap: 120, al: [] } } }))).json();
  assert.equal(r.cfg.gk, "gsk_abc");
  assert.deepEqual([r.cfg.we, r.cfg.ws, r.cfg.bi, r.cfg.fu], [true, false, true, true]); // "Jarvis" ligado por padrao
  assert.equal(r.hot, true); // o painel acabou de abrir /api/state
  assert.equal(r.next, 10);
  await api(req("/api/esp/send", { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: { type: "alarm_add", h: 7, m: 30, label: "Devocional" } }));
  assert.ok(r.cfg.v <= 0xFFFFFFFF);                                   // cabe no uint32 do ESP32
  r = await (await api(req("/api/sync", { method: "POST", headers: DEV, body: { st: { cv: r.cfg.v } } }))).json();
  assert.equal(r.cfg, undefined);
  mem.set("cfg_v", JSON.stringify({ v: 1797784670567 }));                      // versao antiga, em milissegundos
  const v = (await (await api(req("/api/sync", { method: "POST", headers: DEV, body: { st: { cv: 0 } } }))).json()).cfg.v;
  assert.equal(v, 1797784670);
  assert.equal((await (await api(req("/api/sync", { method: "POST", headers: DEV, body: { st: { cv: v } } }))).json()).cfg, undefined);
  assert.deepEqual(r.q, [{ t: "alarm_add", h: 7, m: 30, r: 1, l: "Devocional" }]);
  r = await (await api(req("/api/sync", { method: "POST", headers: DEV, body: { st: { cv: 1 } } }))).json();
  assert.deepEqual(r.q, []);
});

test("turno de voz: Gemini cria alarme -> acao no header + MP3", async () => {
  geminiReply = fnCall("jarvis_system", { action: "set_alarm", alarm_hour: 6, alarm_minute: 15, label: "Academia" });
  const r = await voice(req("/api/turn", { method: "POST", headers: DEV, body: { text: "me acorda 6:15", st: { al: [] } } }));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "audio/mpeg");
  const actions = JSON.parse(Buffer.from(r.headers.get("x-actions"), "base64url").toString());
  assert.deepEqual(actions, [{ t: "alarm_add", h: 6, m: 15, r: 1, l: "Academia" }]);
  assert.equal(r.headers.get("x-parts"), "1");
  assert.match(await r.text(), /^MP3\[/);
});

test("texto longo vira partes; o ESP busca cada parte em /api/say", async () => {
  const long = Array.from({ length: 40 }, (_, i) => `Esta é a frase número ${i + 1} do devocional de hoje.`).join(" ");
  geminiReply = { candidates: [{ content: { parts: [{ text: long }] } }] };
  const r = await voice(req("/api/turn", { method: "POST", headers: DEV, body: { text: "lê algo longo" } }));
  const n = +r.headers.get("x-parts"), id = r.headers.get("x-text-id");
  assert.ok(n >= 3, `partes: ${n}`);
  let total = 0;
  for (let p = 1; p < n; p++) {
    const s = await voice(req(`/api/say?id=${id}&p=${p}`, { headers: DEV }));
    assert.equal(s.status, 200);
    assert.ok(+s.headers.get("content-length") > 0);
    total += +(await s.text()).match(/\[(\d+)\]/)[1];
  }
  assert.ok(total > 1500);
  assert.equal((await voice(req(`/api/say?id=${id}&p=${n}`, { headers: DEV }))).status, 404);
});

test("lembrete por voz vira acao rem_add com horario epoch correto", async () => {
  geminiReply = fnCall("assistant_tools", { action: "reminder_add", query: "pagar a luz", minutes: 20 });
  const r = await voice(req("/api/turn", { method: "POST", headers: DEV, body: { text: "me lembra daqui 20 min de pagar a luz" } }));
  const [a] = JSON.parse(Buffer.from(r.headers.get("x-actions"), "base64url").toString());
  assert.equal(a.t, "rem_add");
  assert.ok(Math.abs(a.at - (Date.now() / 1000 + 1200)) < 5);
});

test("YouVersion: plano pelo link, sem login; guarda o dia de cada plano", async () => {
  const H = { cookie, "Content-Type": "application/json" };
  const plan = async (body) => (await api(req("/api/bible/plan", { method: "POST", headers: H, body }))).json();
  const bible = async (q) => (await api(req("/api/bible/youversion?" + q, { headers: { cookie } }))).json();
  const yv = async () => (await (await api(req("/api/state", { headers: { cookie } }))).json()).youversion;
  assert.equal((await api(req("/api/bible/plan", { method: "POST", body: { link: "777" } }))).status, 401);
  mem.set("yv", JSON.stringify({ version: "NVI", access_token: "velho", email: "c@x.com", user_plans: [] })); // sobra do login antigo
  assert.match((await plan({ link: "https://bible.com/pt/bible/129" })).error, /Cole o link/);
  assert.match((await plan({ link: "404" })).error, /não existe/);
  assert.deepEqual(await plan({ link: "https://www.bible.com/pt/reading-plans/777-ansiedade/day/2?x=1", day: 4 }), { ok: true, title: "Ansiedade", day: 4, total_days: 7 });
  assert.ok(!/velho|c@x\.com/.test(mem.get("yv")));
  assert.match((await bible("action=read_plan_day")).spoken, /Ansiedade\. Dia 4 de 7\. Não andem ansiosos\. Leitura de Filipenses 4:6-7 \(NVI\)\. Não andem ansiosos por coisa alguma\. E a paz de Deus guardará\./);
  assert.match((await bible("action=next_plan_day")).spoken, /Dia 5 de 7/);
  assert.equal((await plan({ link: "888", day: 99 })).day, 3);
  assert.match((await bible("action=next_plan_day")).spoken, /Parabéns/);
  assert.match((await bible("action=start_plan&plan=ansiedade")).spoken, /Dia 5 de 7/);               // voltou para onde parou
  await plan({ remove: "777" });
  assert.equal((await yv()).active_plan_title, "Esperança");
  await plan({ remove: "888" });
  assert.match((await bible("action=read_plan_day")).spoken, /Nenhum plano ativo/);
});

test("painel: falar no ESP32 enfileira 'say' e o texto fica disponivel em partes", async () => {
  await api(req("/api/esp/send", { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: { type: "speak", text: "Olá, senhor." } }));
  const r = await (await api(req("/api/sync", { method: "POST", headers: DEV, body: { st: { cv: 1 } } }))).json();
  const say = r.q.find((c) => c.t === "say");
  assert.equal(say.n, 1);
  assert.equal((await voice(req(`/api/say?id=${say.id}&p=0`, { headers: DEV }))).status, 200);
});

test("listas e rotina com horario entram na agenda do ESP32", async () => {
  const H = { cookie, "Content-Type": "application/json" };
  await api(req("/api/assistant/op", { method: "POST", headers: H, body: { op: "list_add", list: "compras", items: "leite, pão e café" } }));
  const d = await (await api(req("/api/assistant/data", { headers: { cookie } }))).json();
  assert.deepEqual(d.lists.compras.map((i) => i.text), ["leite", "pão", "café"]);
  await api(req("/api/assistant/op", { method: "POST", headers: H, body: { op: "routine_save", name: "Acordar", steps_text: "som\nbriefing", time: "06:40", days: [0, 1, 2, 3, 4] } }));
  const r = await (await api(req("/api/sync", { method: "POST", headers: DEV, body: { st: { cv: 1 } } }))).json();
  assert.deepEqual(r.cfg.rt.find((x) => x[0] === "acordar"), ["acordar", 6, 40, 31]);
});

test("rotina disparada pelo ESP32 (__routine:) executa os passos", async () => {
  geminiReply = { candidates: [{ content: { parts: [{ text: "ok" }] } }] };
  const r = await voice(req("/api/turn", { method: "POST", headers: DEV, body: { text: "__routine:foco" } }));
  const actions = JSON.parse(Buffer.from(r.headers.get("x-actions"), "base64url").toString());
  assert.deepEqual(actions, [{ t: "timer", s: 1500, l: "foco" }]);
});

test("aviso curto do ESP32 (lembrete) vira MP3 via /api/say?text=", async () => {
  const r = await voice(req("/api/say?text=" + encodeURIComponent("Lembrete: pagar a luz."), { headers: DEV }));
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "MP3[22]");
});

test("briefing disparado pelo alarme devocional usa o estado do ESP32", async () => {
  await api(req("/api/settings", { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: { briefing_plan: false, briefing_verse: false, briefing_dates: false, user_name: "Carlos" } }));
  const al = [[23, 59, 1, "Dormir"]];
  const r = await voice(req("/api/turn", { method: "POST", headers: DEV, body: { text: "__briefing__", st: { al } } }));
  assert.equal(r.status, 200);
  const b = await (await api(req("/api/briefing", { headers: { cookie } }))).json();
  assert.match(b.spoken, /Carlos\. Hoje é .*Temperatura|Carlos\. Hoje é/);
  assert.match(b.spoken, /Próximos alarmes: 23 horas e 59, Dormir/);
});

test("voz: 'Jarvis, desliga o microfone' vira acao mic off; painel religa", async () => {
  geminiReply = fnCall("jarvis_system", { action: "mute_microphone" });
  const r = await voice(req("/api/turn", { method: "POST", headers: DEV, body: { text: "desliga o microfone" } }));
  assert.deepEqual(JSON.parse(Buffer.from(r.headers.get("x-actions"), "base64url").toString()), [{ t: "mic", on: false }]);
  await api(req("/api/esp/send", { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: { type: "mic_unmute" } }));
  const s = await (await api(req("/api/sync", { method: "POST", headers: DEV, body: { st: { cv: 1, muted: true, psram: 7000 } } }))).json();
  assert.deepEqual(s.q, [{ t: "mic", on: true }]);
  const st = await (await api(req("/api/state", { headers: { cookie } }))).json();
  assert.equal(st.device.muted, true);
  assert.equal(st.device.psram, 7000);
});

// ---------------------------------------------------------------- caminho rapido
const via = (r) => r.headers.get("x-via");
const turnText = (text) => voice(req("/api/turn", { method: "POST", headers: DEV, body: { text } }));

test("conversa livre vai para o Groq (gpt-oss-20b, esforco baixo), sem passar pelo Gemini", async () => {
  groqReply = "A capital da Austrália é Camberra, senhor.";
  geminiReply = { candidates: [{ content: { parts: [{ text: "NAO DEVIA" }] } }] };
  const n = calls.length;
  const r = await turnText("Jarvis, qual é a capital da Austrália?");
  assert.equal(via(r), "groq");
  assert.match(await r.text(), /^MP3\[/);
  assert.ok(calls.slice(n).includes("groq:openai/gpt-oss-20b:low"));
  assert.ok(!calls.slice(n).some((u) => u.includes("generativelanguage")));
});

test("Groq fora do ar: a mesma pergunta cai no Gemini", async () => {
  groqReply = null;
  geminiReply = { candidates: [{ content: { parts: [{ text: "Camberra." }] } }] };
  const r = await turnText("qual é a capital da Austrália");
  assert.equal(via(r), "gemini");
});

test("pedido com ferramenta (lembrete) pula o Groq e vai direto ao Gemini", async () => {
  groqReply = "NAO DEVIA";
  geminiReply = fnCall("assistant_tools", { action: "reminder_add", query: "ligar pro banco", minutes: 10 });
  const r = await turnText("me lembra de ligar pro banco daqui a 10 minutos");
  assert.equal(via(r), "gemini");
  assert.equal(JSON.parse(Buffer.from(r.headers.get("x-actions"), "base64url").toString())[0].t, "rem_add");
});

test("regras diretas: musica e lista respondem sem IA", async () => {
  groqReply = "NAO DEVIA";
  geminiReply = { candidates: [{ content: { parts: [{ text: "NAO DEVIA" }] } }] };
  const n = calls.length;
  let r = await turnText("Jarvis, pausa a música.");
  assert.equal(via(r), "regra");
  r = await turnText("coloca ovos na lista de compras");
  assert.equal(via(r), "regra");
  const d = await (await api(req("/api/assistant/data", { headers: { cookie } }))).json();
  assert.ok(d.lists.compras.some((i) => i.text === "ovos"));
  assert.ok(!calls.slice(n).some((u) => u.includes("generativelanguage") || u.startsWith("groq:")));
});

test("/api/clips gera varias frases curtas numa resposta so", async () => {
  const r = await voice(req("/api/clips", { method: "POST", headers: DEV, body: { texts: ["Agora são sete horas", "e meia.", "Pronto."] } }));
  assert.equal(r.status, 200);
  const sizes = r.headers.get("x-clip-sizes").split(",").map(Number);
  assert.equal(sizes.length, 3);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.equal(buf.length, sizes.reduce((a, b) => a + b, 0));
  assert.equal(buf.subarray(0, sizes[0]).toString(), "MP3[20]");
  assert.equal((await voice(req("/api/clips", { method: "POST", headers: { "X-Device-Token": "x" }, body: { texts: ["a"] } }))).status, 401);
});

test("sync: comandos resolvidos no ESP32 aparecem nas conversas do painel; cfg leva a versao da voz", async () => {
  await api(req("/api/settings", { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: { voice: "pt-BR-FranciscaNeural" } }));
  const r = await (await api(req("/api/sync", { method: "POST", headers: DEV, body: { st: { cv: 1, lc: [[1795000000, "que horas são", "Agora são 15 horas e 32 minutos."]] } } }))).json();
  assert.equal(r.cfg.vv, "pt-BR-FranciscaNeural|+0%");
  const st = await (await api(req("/api/state", { headers: { cookie } }))).json();
  const last = st.conversations[st.conversations.length - 1];
  assert.equal(last.via, "esp32");
  assert.equal(last.user, "que horas são");
});

test("Spotify: lista as playlists da conta e 'toca minha playlist' usa a da pessoa", async () => {
  mem.set("spotify", JSON.stringify({ refresh_token: "r", access_token: "at", expires_at: Date.now() + 3600e3 }));
  await api(req("/api/secrets", { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: { spotify_client_id: "cid" } }));
  const d = await (await api(req("/api/spotify?action=playlists", { headers: { cookie } }))).json();
  assert.deepEqual(d.playlists.map((p) => p.name), ["Treino Pesado", "Rock Nacional"]);
  assert.equal(d.playlists[0].tracks, 12);
  spotifyPlays.length = 0;
  const r = await turnText("Jarvis, toca minha playlist treino");
  assert.equal(via(r), "regra");
  assert.deepEqual(spotifyPlays, [{ context_uri: "spotify:playlist:abc" }]);   // sem busca no catalogo
  spotifyPlays.length = 0;
  const p = await (await api(req("/api/spotify?action=play_uri&uri=" + encodeURIComponent("spotify:playlist:def"), { headers: { cookie } }))).json();
  assert.equal(p.ok, true);
  assert.deepEqual(spotifyPlays, [{ context_uri: "spotify:playlist:def" }]);
});

test("volume pela nuvem: sem numero sobe/desce a partir do atual (nunca pula para 70)", async () => {
  const { execTool } = await import("../netlify/lib/agent.mjs");
  const down = await execTool("jarvis_system", { action: "set_speaker_volume", volume_change: "down" }, { st: { vol: 50 } });
  assert.deepEqual(down.actions, [{ t: "vol", v: 35 }]);
  const up = await execTool("jarvis_system", { action: "set_speaker_volume", volume_change: "up" }, { st: { vol: 90 } });
  assert.deepEqual(up.actions, [{ t: "vol", v: 100 }]);
  const set = await execTool("jarvis_system", { action: "set_speaker_volume", volume: 42 }, { st: { vol: 90 } });
  assert.deepEqual(set.actions, [{ t: "vol", v: 40 }]);
  const none = await execTool("jarvis_system", { action: "set_speaker_volume" }, { st: { vol: 60 } });
  assert.deepEqual(none.actions, []);
});

test("/api/provision: so com login do painel, devolve endereco e token para o gravador", async () => {
  const { default: api } = await import("../netlify/functions/api.mjs");
  const anon = await api(new Request("https://x.test/api/provision"), {});
  assert.equal(anon.status, 401);
  const { loginCookie } = await import("../netlify/lib/auth.mjs");
  const r = await api(new Request("https://x.test/api/provision", { headers: { cookie: loginCookie().split(";")[0] } }), {});
  const j = await r.json();
  assert.equal(j.ok, true); assert.equal(j.url, "https://x.test"); assert.equal(j.token, "tok123");
});

test("site novo: sem senha o painel fica fechado e mostra o primeiro acesso; o token do ESP32 nasce sozinho", async () => {
  const { default: api } = await import("../netlify/functions/api.mjs");
  const auth = await import("../netlify/lib/auth.mjs");
  const saved = { ...globalThis.__JARVIS_ENV__ };
  try {
    delete globalThis.__JARVIS_ENV__.PANEL_PASSWORD; delete globalThis.__JARVIS_ENV__.DEVICE_TOKEN;
    assert.equal((await api(new Request("https://x.test/api/state"), {})).status, 401);
    assert.equal((await api(new Request("https://x.test/api/provision"), {})).status, 401);
    const page = await (await api(new Request("https://x.test/login"), {})).text();
    assert.match(page, /PANEL_PASSWORD/); assert.match(page, /Primeiro acesso/);
    assert.equal(await auth.deviceToken(), "");                       // sem senha: nenhum aparelho entra
    assert.equal((await api(new Request("https://x.test/api/sync", { method: "POST", headers: { "X-Device-Token": "" }, body: "{}" }), {})).status, 401);
    globalThis.__JARVIS_ENV__.PANEL_PASSWORD = "nova-senha";
    const t1 = await auth.deviceToken(), t2 = await auth.deviceToken();
    assert.ok(t1.length >= 30); assert.equal(t1, t2);                   // sempre o mesmo, sem guardar nada
    const ok = await api(new Request("https://x.test/api/sync", { method: "POST", headers: { "X-Device-Token": t1, "Content-Type": "application/json" }, body: "{}" }), {});
    assert.notEqual(ok.status, 401);
    const bad = await api(new Request("https://x.test/api/sync", { method: "POST", headers: { "X-Device-Token": "errado" }, body: "{}" }), {});
    assert.equal(bad.status, 401);
  } finally { Object.assign(globalThis.__JARVIS_ENV__, saved); }
});

test("pausar musica: varias formas de falar viram pause (regra direta, sem IA)", async () => {
  const { routeDirect } = await import("../netlify/lib/fastpath.mjs");
  for (const f of ["Pausa.", "Jarvis, pausa a música.", "Pausar a música", "Pode pausar a música, por favor?", "Para a música.", "Pare essa música",
                   "Para de tocar", "Desliga a música", "Pausa um pouco", "Dá uma pausa na música"]) {
    const r = await routeDirect(f, {});
    assert.ok(r && r.via === "regra", "não reconheceu: " + f);
  }
  for (const f of ["Para de falar comigo assim", "Desliga a luz da sala"]) {
    const r = await routeDirect(f, {});
    assert.ok(!r || !/paus/i.test(r.reply), "pausou sem querer: " + f);
  }
});

test("todas as funcoes do site carregam (um import quebrado derruba o deploy no Netlify)", async () => {
  const { readdirSync } = await import("node:fs");
  const dir = new URL("../netlify/functions/", import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".mjs")))
    assert.equal(typeof (await import(new URL(f, dir))).default, "function", f);
});

test("musica: lista e envio de MP3 pelo painel (login, assinatura e player antigo)", async () => {
  const { createHash, createHmac } = await import("node:crypto");
  const auth = await import("../netlify/lib/auth.mjs");
  const real = globalThis.fetch, sec = mem.get("secrets"), body = Buffer.from([1, 2, 3, 250]);
  const key = createHmac("sha256", await auth.deviceToken()).update("jarvis-musica-v1").digest();
  const up = "/api/musica/upload?id=" + "a".repeat(32) + "&off=0&total=4&name=" + encodeURIComponent("É Ele & Eu.mp3");
  const H = { cookie, "Content-Type": "application/octet-stream" };
  const send = (h) => api(new Request("https://x.test" + up, { method: "POST", headers: h, body }));
  let seen = null, old = false;
  mem.set("secrets", JSON.stringify({ musica_url: "http://player.test:8001" }));
  globalThis.fetch = async (u, o = {}) => {
    if (!String(u).startsWith("http://player.test:8001")) return real(u, o);
    const path = String(u).slice("http://player.test:8001".length);
    if (path.startsWith("/upload")) {
      if (old) return new Response("<html>Unsupported method", { status: 501 });
      seen = { path, h: o.headers, body: Buffer.from(o.body) };
      return Response.json({ ok: true, done: true, title: "É Ele & Eu" });
    }
    return Response.json(old ? { ok: true, state: "stopped", titles: ["Sublime"] } : { ok: true, state: "stopped", items: [{ file: "Sublime.mp3", title: "Sublime", size: 9 }] });
  };
  try {
    assert.equal((await send({ "Content-Type": "application/octet-stream" })).status, 401);
    assert.equal(seen, null);
    assert.equal((await (await send(H)).json()).done, true);
    const sha = createHash("sha256").update(body).digest("hex");
    assert.deepEqual(seen.body, body);
    assert.equal(seen.h["X-Sha256"], sha);
    assert.equal(seen.h["X-Sig"], createHmac("sha256", key).update(`${seen.h["X-Ts"]}\n${seen.path}\n${sha}`).digest("hex"));
    const list = async () => (await api(req("/api/musica/list", { headers: { cookie } }))).json();
    let l = await list();
    assert.deepEqual([l.ok, l.upload, l.items[0].file], [true, true, "Sublime.mp3"]);
    old = true; l = await list();
    assert.deepEqual([l.ok, l.upload, l.items[0].title], [true, false, "Sublime"]);
    assert.match((await (await send(H)).json()).error, /Atualize o servidor/);
    mem.set("secrets", "{}");
    assert.equal((await list()).configured, false);
  } finally { globalThis.fetch = real; if (sec) mem.set("secrets", sec); else mem.delete("secrets"); }
});
