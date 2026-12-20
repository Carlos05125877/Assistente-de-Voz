// Voz: /api/turn (ESP32 manda o texto do Whisper -> recebe MP3 + acoes), /api/say (partes de textos longos),
// /api/clips (frases curtas que o ESP32 guarda na flash para responder sem internet) e /api/tts (previa do painel).
// No /api/turn, tudo que nao e a resposta (historico, log, estado do ESP32) e gravado DEPOIS de a voz comecar.
import { isDevice, isPanel } from "../lib/auth.mjs";
import { runTurn } from "../lib/agent.mjs";
import { mp3Response, mp3Buffered, mp3Chunks, voiceSettings } from "../lib/tts.mjs";
import { splitForTts, b64urlJSON } from "../lib/util.mjs";
import { storeSpeechNow, loadSpeech, saveDeviceState } from "../lib/device.mjs";
import { getJSON, setJSON } from "../lib/store.mjs";

const deny = () => new Response("unauthorized", { status: 401 });
const expose = { "Access-Control-Expose-Headers": "X-Actions, X-Parts, X-Text-Id, X-Listen, X-Via" };
const MAX_CLIPS = 12;

/** Varias frases curtas numa resposta so: MP3s colados + X-Clip-Sizes com o tamanho de cada um. */
async function clips(texts) {
  const { voice, rate } = await voiceSettings();
  const out = new Array(texts.length);
  let next = 0;
  const worker = async () => {
    while (next < texts.length) {
      const i = next++;
      try {
        const bufs = [];
        for await (const c of mp3Chunks(String(texts[i]).slice(0, 200), voice, rate)) bufs.push(Buffer.from(c.buffer, c.byteOffset, c.byteLength));
        out[i] = Buffer.concat(bufs);
      } catch { out[i] = Buffer.alloc(0); }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const body = Buffer.concat(out);
  return new Response(body, { status: 200, headers: { "Content-Type": "application/octet-stream", "Content-Length": String(body.length),
    "X-Clip-Sizes": out.map((b) => b.length).join(","), "Cache-Control": "no-store" } });
}

export default async (req, context) => {
  const url = new URL(req.url);
  const path = url.pathname;
  // trabalho que pode terminar depois da resposta (no Netlify); nos testes, espera
  const later = async (p) => { if (context?.waitUntil) context.waitUntil(Promise.resolve(p).catch((e) => console.error(e))); else await p; };

  if (path === "/api/turn") {
    if (!(await isDevice(req))) return deny();
    const body = await req.json().catch(() => ({}));
    if (body.st) await later(saveDeviceState(body.st));
    const text = String(body.text || "").trim();
    if (!text) return new Response(null, { status: 204 });
    const out = await runTurn(text, body.st || {}, { defer: true });
    const parts = splitForTts(out.reply, 140);           // 1a parte curta: a voz comeca mais cedo
    let id = "";
    if (parts.length > 1) { const s = storeSpeechNow(parts); id = s.id; await later(s.saved); }
    await later(Promise.all([setJSON("spoken/last", out.reply), out.persist?.()]));
    const headers = { "X-Actions": b64urlJSON(out.actions), "X-Parts": String(parts.length), "X-Text-Id": id, "X-Listen": out.listen ? "1" : "0", "X-Via": out.via || "", ...expose };
    if (!parts.length) return new Response(null, { status: 204, headers });
    return mp3Response(parts[0], headers); // 1a parte em streaming
  }

  if (path === "/api/clips") {
    if (!(await isDevice(req))) return deny();
    const body = await req.json().catch(() => ({}));
    const texts = (Array.isArray(body.texts) ? body.texts : []).slice(0, MAX_CLIPS);
    if (!texts.length) return new Response("texts vazio", { status: 400 });
    return clips(texts);
  }

  if (path === "/api/say") {
    if (!(await isDevice(req)) && !isPanel(req)) return deny();
    const direct = url.searchParams.get("text");      // avisos curtos do ESP32 (lembrete, timer)
    if (direct) return mp3Buffered(direct.slice(0, 600));
    const parts = await loadSpeech(url.searchParams.get("id") || "");
    const p = +(url.searchParams.get("p") || 0);
    if (!parts || !parts[p]) return new Response("not found", { status: 404 });
    return mp3Buffered(parts[p], { "X-Parts": String(parts.length) });
  }

  if (path === "/api/tts") {
    if (!isPanel(req)) return deny();
    const key = url.searchParams.get("key");
    let text = url.searchParams.get("text") || "";
    if (key === "preview" || key === "last") text = (await getJSON(`spoken/${key}`, "")) || "";
    text = text.slice(0, 4000) || "Olá, eu sou o Jarvis.";
    return mp3Response(text, {}, url.searchParams.get("voice") || undefined, url.searchParams.get("rate") || undefined);
  }
  return new Response("not found", { status: 404 });
};

export const config = { path: ["/api/turn", "/api/say", "/api/clips", "/api/tts"] };
