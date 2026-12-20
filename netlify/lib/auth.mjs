// Autenticacao leve: cookie do painel = HMAC(PANEL_PASSWORD); token do ESP32 = DEVICE_TOKEN ou, sem ela, um HMAC da
// PANEL_PASSWORD. O gravador do painel manda o token para o ESP32, ninguem precisa digitar.
import { createHmac, timingSafeEqual } from "node:crypto";

const env = (k) => process.env[k] || globalThis.__JARVIS_ENV__?.[k] || "";
const safeEq = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && timingSafeEqual(a, b); };
const cookieValue = () => createHmac("sha256", env("PANEL_PASSWORD") || "sem-senha").update("jarvis-panel-v1").digest("base64url");

export function getCookie(req, name) {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : "";
}
// sem PANEL_PASSWORD o painel fica FECHADO (antes ficava aberto para qualquer um com o endereco)
export const isPanel = (req) => !!env("PANEL_PASSWORD") && safeEq(getCookie(req, "jarvis"), cookieValue());

/** Token do ESP32: a variavel DEVICE_TOKEN, se existir; senao derivado da senha do painel. Calculado, nunca
 *  guardado: todas as funcoes do site chegam ao mesmo valor (um token aleatorio guardado no Blobs podia sair
 *  diferente em duas funcoes que o criassem ao mesmo tempo, e o ESP32 levava 401). Trocou a senha do painel?
 *  Grave "So a configuracao" de novo pelo painel. "" = sem senha: nenhum aparelho entra. */
export async function deviceToken() {
  if (env("DEVICE_TOKEN")) return env("DEVICE_TOKEN");
  if (!env("PANEL_PASSWORD")) return "";
  return createHmac("sha256", env("PANEL_PASSWORD")).update("jarvis-device-v1").digest("base64url");
}
export async function isDevice(req) {
  const tok = await deviceToken();
  const got = req.headers.get("x-device-token") || (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  return !!tok && safeEq(got, tok);
}
export const checkPassword = (p) => !!env("PANEL_PASSWORD") && safeEq(p, env("PANEL_PASSWORD"));
export const loginCookie = () => `jarvis=${cookieValue()}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24 * 60}`;
export const logoutCookie = () => "jarvis=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
export const configured = () => ({ panel: !!env("PANEL_PASSWORD"), device: true, device_env: !!env("DEVICE_TOKEN") });
