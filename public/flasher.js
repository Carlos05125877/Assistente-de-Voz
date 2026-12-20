// Gravador do painel: grava o firmware do Jarvis pela USB (Web Serial + esptool-js oficial da Espressif)
// e manda a configuracao (Wi-Fi, endereco do Netlify, token, musica) para a memoria do ESP32.
// Funciona no Chrome ou Edge do computador. Nada disso passa por servidor: e direto navegador -> USB.
import { ESPLoader, Transport } from "/vendor/esptool-js-0.7.1.js";

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logEl = () => $("fwLog");
function log(msg, cls = "") {
  const d = document.createElement("div");
  if (cls) d.className = cls;
  d.textContent = msg;
  logEl().appendChild(d);
  logEl().scrollTop = logEl().scrollHeight;
}
function progress(pct, label) {
  $("fwBar").style.width = Math.max(0, Math.min(100, pct)) + "%";
  if (label) $("fwStep").textContent = label;
}
const busy = (on) => { for (const id of ["fwFlash", "fwOnlyCfg"]) $(id).disabled = on; };

let manifest = null;
async function loadManifest() {
  if (manifest) return manifest;
  const r = await fetch("/firmware/manifest.json", { cache: "no-store" });
  if (!r.ok) throw new Error("manifest do firmware não encontrado");
  return (manifest = await r.json());
}

/** Linhas que o ESP32 escreve no Serial; usado para esperar o boot e as respostas. */
class Lines {
  constructor(port) { this.port = port; this.buf = ""; this.lines = []; this.closed = false; }
  async open() {
    await this.port.open({ baudRate: 115200, bufferSize: 4096 });
    // USB Serial/JTAG do S3: DTR/RTS em repouso = roda o firmware (nao entra no modo de gravacao)
    try { await this.port.setSignals({ dataTerminalReady: false, requestToSend: false }); } catch {}
    this.reader = this.port.readable.getReader();
    this.writer = this.port.writable.getWriter();
    this.pump();
  }
  async pump() {
    const dec = new TextDecoder();
    try {
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        this.buf += dec.decode(value, { stream: true });
        let i;
        while ((i = this.buf.indexOf("\n")) >= 0) {
          const line = this.buf.slice(0, i).replace(/\r$/, "");
          this.buf = this.buf.slice(i + 1);
          this.lines.push(line);
          if (line.trim() && !/Config v\d/.test(line)) log("ESP32 › " + line, "muted");
        }
      }
    } catch { /* porta caiu (reinicio do ESP32) */ }
    this.closed = true;
  }
  /** Espera uma linha que case com re. Devolve a linha ou null. */
  async waitFor(re, ms) {
    const t0 = Date.now();
    let seen = 0;
    while (Date.now() - t0 < ms) {
      for (; seen < this.lines.length; seen++) if (re.test(this.lines[seen])) { const l = this.lines[seen]; this.lines.splice(0, seen + 1); return l; }
      if (this.closed) return null;
      await sleep(100);
    }
    return null;
  }
  async send(text) { await this.writer.write(new TextEncoder().encode(text + "\n")); }
  async close() {
    try { await this.reader.cancel(); } catch {}
    try { this.reader.releaseLock(); } catch {}
    try { this.writer.releaseLock(); } catch {}
    try { await this.port.close(); } catch {}
  }
}

/** Depois de um reset a porta USB pode sumir e voltar: tenta abrir de novo por alguns segundos. */
async function reopen(port, ms = 20000) {
  const info = port.getInfo();
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const ports = await navigator.serial.getPorts();
    const p = ports.find((x) => x === port) || ports.find((x) => { const i = x.getInfo(); return i.usbVendorId === info.usbVendorId && i.usbProductId === info.usbProductId; });
    if (p) {
      const l = new Lines(p);
      try { await l.open(); return l; } catch { try { await p.close(); } catch {} }
    }
    await sleep(700);
  }
  throw new Error("não consegui reabrir a porta USB do ESP32");
}

async function flash(port) {
  const m = await loadManifest();
  log(`Baixando firmware ${m.version}...`);
  const files = [];
  let done = 0;
  const total = m.files.reduce((s, f) => s + f.size, 0);
  for (const f of m.files) {
    const r = await fetch("/firmware/" + f.file, { cache: "no-store" });
    if (!r.ok) throw new Error("falta o arquivo " + f.file);
    const data = new Uint8Array(await r.arrayBuffer());
    if (data.length !== f.size) throw new Error(`arquivo ${f.file} incompleto`);
    files.push({ data, address: f.address });
    done += f.size;
    progress((done / total) * 10, "Baixando o firmware");
  }
  const transport = new Transport(port, false);
  const terminal = { clean() {}, writeLine: (s) => s && log(s, "muted"), write() {} };
  const loader = new ESPLoader({ transport, baudrate: 921600, terminal, debugLogging: false });
  try {
    progress(12, "Conectando no ESP32");
    const chip = await loader.main();
    log("Placa: " + chip);
    if (!/ESP32-S3/i.test(chip)) throw new Error(`esta placa é ${chip}; o firmware é para ESP32-S3`);
    const sizes = files.map((f) => f.data.length), all = sizes.reduce((a, b) => a + b, 0);
    await loader.writeFlash({
      fileArray: files, flashMode: "keep", flashFreq: "keep", flashSize: "keep", eraseAll: false, compress: true,
      reportProgress: (i, written, tot) => {
        const before = sizes.slice(0, i).reduce((a, b) => a + b, 0);
        progress(15 + ((before + (written / tot) * sizes[i]) / all) * 70, `Gravando ${m.files[i].file}`);
      },
    });
    log("Firmware gravado e conferido.", "ok");
    progress(86, "Reiniciando o ESP32");
    await loader.after("hard_reset");
  } finally {
    try { await transport.disconnect(); } catch {}
  }
}

async function provision(port, cfg) {
  progress(88, "Esperando o Jarvis ligar");
  let s = await reopen(port);
  try {
    // o comando so e lido depois do boot completo (ultima linha do setup)
    const ready = await s.waitFor(/Diga "Jarvis"|CFG_NEED|J\.A\.R\.V\.I\.S\./, 60000);
    if (!ready) log("Não vi o fim do boot; tentando mandar a configuração assim mesmo.", "warn");
    await sleep(800);
    progress(92, "Enviando a configuração");
    let ok = null;
    for (let i = 0; i < 3 && !ok; i++) {
      await s.send("/config " + JSON.stringify(cfg));
      ok = await s.waitFor(/CFG_OK|CFG_ERR/, 6000);
    }
    if (!ok || /CFG_ERR/.test(ok)) throw new Error("o ESP32 não confirmou a configuração");
    log("Configuração salva na memória do ESP32.", "ok");
    progress(95, "Conectando no Wi-Fi");
    if (s.closed) { await s.close(); s = await reopen(port); }
    let wifi = await s.waitFor(/📶 (conectado|FALHOU)|Sem Wi-Fi/, 45000);
    if (!wifi && s.closed) { await s.close(); s = await reopen(port); wifi = await s.waitFor(/📶 (conectado|FALHOU)|Sem Wi-Fi/, 45000); }
    if (wifi && /conectado/.test(wifi)) {
      const ip = (wifi.match(/IP\s+([\d.]+)/) || [])[1] || "";
      progress(100, "Pronto");
      log(`✅ Jarvis conectado no Wi-Fi${ip ? " (IP " + ip + ")" : ""}. Ele aparece online no painel em até 1 minuto.`, "ok");
    } else {
      progress(100, "Gravado, mas sem Wi-Fi");
      log("⚠️ O Jarvis não conectou no Wi-Fi. Confira o nome e a senha da rede (2,4 GHz) e grave só a configuração de novo.", "warn");
    }
  } finally {
    await s.close();
  }
}

async function run(withFirmware) {
  logEl().innerHTML = "";
  progress(0, "");
  if (!("serial" in navigator)) { log("Este navegador não grava pela USB. Use o Chrome ou o Edge no computador.", "error"); return; }
  const ssid = $("fwSsid").value.trim(), pass = $("fwPass").value;
  if (!ssid) { log("Preencha o nome da rede Wi-Fi.", "error"); $("fwSsid").focus(); return; }
  busy(true);
  let port;
  try {
    const p = await fetch("/api/provision", { cache: "no-store" });
    if (p.status === 401) { location.href = "/login"; return; }
    const prov = await p.json();
    if (!prov.ok) throw new Error(prov.error || "o Netlify não mandou a configuração");
    if (!prov.token) throw new Error("o site não tem senha do painel (PANEL_PASSWORD)");
    // mu vai sempre: sem servidor de musicas neste site, apaga o de um site anterior
    const cfg = { ws: ssid, wp: pass, nu: prov.url, dt: prov.token, mu: prov.music || "" };
    const ota = $("fwOta").value.trim();
    if (ota) cfg.op = ota;
    log("Escolha a porta do ESP32 na janela do navegador (ex.: “USB JTAG/serial debug unit” ou “ESP32”).");
    port = await navigator.serial.requestPort();
    if (withFirmware) await flash(port);
    await provision(port, cfg);
  } catch (e) {
    const msg = String(e?.message || e);
    if (/No port selected|cancel/i.test(msg)) log("Nenhuma porta escolhida.", "warn");
    else if (/Failed to open|busy|in use/i.test(msg)) log("A porta está em uso: feche o Monitor Serial da Arduino IDE (ou outro programa) e tente de novo.", "error");
    else if (/sync|connect|timed out|Timeout/i.test(msg)) log("Não consegui falar com o ESP32. Segure o botão BOOT, aperte RESET, solte o BOOT e tente de novo. Erro: " + msg, "error");
    else log("❌ " + msg, "error");
    progress(0, "Falhou");
  } finally {
    busy(false);
  }
}

export async function initFlasher() {
  if (!$("fwFlash")) return;
  $("fwFlash").onclick = () => run(true);
  $("fwOnlyCfg").onclick = () => run(false);
  $("fwShowPass").onchange = (e) => { $("fwPass").type = e.target.checked ? "text" : "password"; };
  if (!("serial" in navigator)) $("fwSupport").innerHTML = "⚠️ Este navegador não grava pela USB. Abra o painel no <b>Chrome</b> ou no <b>Edge</b> do computador.";
  try {
    const m = await loadManifest();
    $("fwVersion").textContent = m.version + " (" + m.built + ")";
  } catch { $("fwVersion").textContent = "indisponível"; }
}
initFlasher();
