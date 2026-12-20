// Biblioteca de musicas propria (servidor Oracle, servidor-musica/jarvis-player.py).
// Os comandos vao assinados com HMAC; a chave sai do token do ESP32 (auth.deviceToken), entao nao ha segredo novo.
// Endereco: segredo "musica_url" no painel (ex.: http://IP:8001) ou variavel MUSICA_URL.
import { createHmac } from "node:crypto";
import { getJSON } from "./store.mjs";
import { fetchJSON } from "./util.mjs";
import { deviceToken } from "./auth.mjs";

export async function musicaCfg() {
  const sec = await getJSON("secrets", {});
  const url = String(sec.musica_url || process.env.MUSICA_URL || "").trim().replace(/\/+$/, "");
  const dev = await deviceToken();
  if (!/^https?:\/\//.test(url) || !dev) return null;
  return { url, key: createHmac("sha256", dev).update("jarvis-musica-v1").digest() };
}

async function call(cfg, params) {
  const path = "/cmd?" + new URLSearchParams(params).toString();
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", cfg.key).update(`${ts}\n${path}`).digest("hex");
  const r = await fetchJSON(cfg.url + path, { headers: { "X-Ts": ts, "X-Sig": sig } }, 7000);
  return r.status === 200 && r.json ? r.json : null;
}

/** Endereco do stream que o ESP32 toca (o player informa o codigo do mount). "" = sem servidor. */
export async function musicaStream() {
  const cfg = await musicaCfg();
  if (!cfg) return "";
  try {
    const r = await call(cfg, { action: "status" });
    return r?.mount ? `http://${new URL(cfg.url).hostname}:8000/${r.mount}.mp3` : "";
  } catch { return ""; }
}

// "toca a playlist", "toca tudo", "toca a Ichthus"... = biblioteca inteira, embaralhada
const ALL = /^(tudo|todas?|todas as musicas|minhas musicas|as minhas musicas|musicas?|qualquer (uma|musica|coisa)|aleatori\w*|ich?th?us|ictus|ichtus|louvor(es)?|gospel|playlist|minha playlist|biblioteca|minha biblioteca)$/;
const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Mesmo formato de resposta do spotify(). null = biblioteca nao configurada (usa o Spotify). */
export async function musica({ action = "now_playing", q = "", type = "track" } = {}) {
  const cfg = await musicaCfg();
  if (!cfg) return null;
  const fail = { ok: false, message: "O servidor de música não respondeu." };
  const out = (r, message) => ({ ok: true, message, track: r.track || "", name: r.track || "", is_playing: r.state === "playing", state: r.state, library: r.library });
  try {
    if (action === "play_query") {
      if (type === "playlist" || ALL.test(plain(q))) {
        const r = await call(cfg, { action: "play_all" });
        if (!r) return fail;
        return r.ok ? out(r, `Tocando as suas ${r.library} músicas, em ordem aleatória. Começando por ${r.track}.`) : { ok: false, message: "Ainda não há músicas no servidor." };
      }
      const r = await call(cfg, { action: "play", q, type: type === "artist" ? "artist" : "track" });
      if (!r) return fail;
      if (!r.ok) return { ok: false, message: "Ainda não há músicas no servidor." };
      if (!r.found) return { ok: false, message: `Não encontrei ${q} nas suas músicas.` };
      return out(r, r.matches > 1 ? `Tocando ${r.matches} músicas de ${q}. Começando por ${r.track}.` : `Tocando ${r.track}.`);
    }
    const map = { pause: "pause", resume: "resume", next: "next", previous: "previous", stop: "stop", now_playing: "status" };
    if (action === "volume") return { ok: true, message: "O volume da música é o volume do Jarvis. Diga, por exemplo, volume cinquenta." };
    const r = await call(cfg, { action: map[action] || "status" });
    if (!r) return fail;
    if (!r.ok) return { ok: false, message: "Ainda não há músicas no servidor." };
    switch (action) {
      case "pause": return out(r, "Música pausada.");
      case "stop": return out(r, "Música parada.");
      case "resume": return out(r, r.track ? `Continuando: ${r.track}.` : "Continuando a música.");
      case "next": return out(r, `Próxima: ${r.track}.`);
      case "previous": return out(r, `Voltando: ${r.track}.`);
      default:
        return out(r, r.state === "playing" ? `Tocando agora: ${r.track}.` : r.state === "paused" ? `Pausado em ${r.track}.`
          : `Nada está tocando agora. Você tem ${r.library} músicas no servidor.`);
    }
  } catch {
    return fail;
  }
}
