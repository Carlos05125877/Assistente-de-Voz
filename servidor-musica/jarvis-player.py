#!/usr/bin/env python3
"""Player da biblioteca de musicas do J.A.R.V.I.S.

Toca os arquivos de /srv/jarvis-musicas no Icecast local (o mesmo stream que o ESP32 ouve)
e recebe comandos do Netlify em http://IP:8001/cmd?action=...  (assinados com HMAC).
Os MP3 enviados pelo painel chegam em pedacos por POST /upload (tambem assinados) e ficam em ENVIADAS.

  arquivo -> ffmpeg (decodifica, PCM) -> ffmpeg (MP3 128k, ritmo real) -> Icecast :8000
O codificador fica ligado entre uma musica e outra (o ESP32 nao perde a conexao).
Pausado = codificador desligado: o mount some e o ESP32 para de tocar.
Altura: cada musica e medida uma vez (EBU R128) e tocada em TARGET_LUFS, a mesma altura da voz do
Jarvis (Edge TTS ~ -20 LUFS). Sem isso a musica voltava 6 a 13 dB mais alta depois de cada fala.

So usa a biblioteca padrao do Python e o ffmpeg do apt.
"""
import difflib
import hashlib
import hmac
import json
import os
import random
import re
import shutil
import subprocess
import threading
import time
import unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

LIB = os.environ.get("MUSICAS", "/srv/jarvis-musicas")
KEY = bytes.fromhex(os.environ["PLAYER_KEY"])
ICECAST = f"icecast://source:{os.environ['SOURCE_PASS']}@127.0.0.1:8000/{os.environ['MOUNT']}.mp3"
PORT = int(os.environ.get("PLAYER_PORT", "8001"))
EXT = {".mp3", ".m4a", ".aac", ".ogg", ".opus", ".flac", ".wav", ".webm"}
BYTES_PER_SEC = 44100 * 2 * 2
CHUNK = 16384
STATE = os.environ.get("STATE_DIRECTORY", "/var/lib/jarvis-player")
GAINS_FILE = os.path.join(STATE, "ganhos.json")
ENVIADAS = os.path.join(STATE, "musicas")      # enviadas pelo painel (LIB e so leitura para este servico)
PARCIAL = os.path.join(STATE, "parcial")
MAX_FILE = 80 * 1024 * 1024
MAX_CHUNK = 5 * 1024 * 1024
MIN_FREE = 2 * 1024 ** 3     # sempre deixa 2 GB livres no disco
TARGET_LUFS = float(os.environ.get("TARGET_LUFS", "-21"))
DEFAULT_GAIN = -8.0          # ainda nao medida: musica comercial fica em -10 a -14 LUFS

JUNK = re.compile(r"\b(ao vivo|clipe oficial|video oficial|official (music )?video|lyric video|lyrics|audio oficial|"
                  r"videoclipe|clipe|oficial|official|live|hd|4k)\b", re.I)
STOP = {"a", "o", "as", "os", "de", "da", "do", "das", "dos", "e", "musica", "cancao", "louvor", "um", "uma"}


def norm(s):
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def title(fn):
    t = os.path.splitext(fn)[0]
    t = re.sub(r"\([^)]*\.(com|net|org|br|info)[^)]*\)", " ", t, flags=re.I)   # (SiteDeDownload.com)
    t = re.sub(r"#\S+", " ", t)                                                  # hashtags
    t = re.sub(r"[_\-•|]+", " ", t)
    t = JUNK.sub(" ", t)
    t = re.sub(r"[()\[\]]", " ", t)
    return re.sub(r"\s+", " ", t).strip() or fn


def library():
    found = {}
    for d in (ENVIADAS, LIB):        # mesmo nome nas duas: vale a da pasta principal
        try:
            with os.scandir(d) as it:
                for e in it:
                    if os.path.splitext(e.name)[1].lower() in EXT and e.is_file():
                        found[e.name] = e.stat().st_size
        except FileNotFoundError:
            pass
    return [{"file": f, "title": title(f), "n": norm(title(f)), "size": found[f]} for f in sorted(found, key=norm)]


def path_of(fn):
    p = os.path.join(LIB, fn)
    return p if os.path.isfile(p) else os.path.join(ENVIADAS, fn)


def search(q, lib, many=False):
    """Musicas que combinam com o que foi falado, da melhor para a pior."""
    nq = norm(q)
    words = [w for w in nq.split() if w not in STOP] or nq.split()
    if not words:
        return []
    scored = []
    for t in lib:
        tw = t["n"].split()
        hits = sum(1 for w in words if w in tw or any(x.startswith(w) for x in tw if len(w) >= 3))
        # tolerancia a erro de transcricao: compara cada palavra com a mais parecida do titulo
        fuzzy = sum(max((difflib.SequenceMatcher(None, w, x).ratio() for x in tw), default=0) for w in words)
        score = hits / len(words) * 0.7 + fuzzy / len(words) * 0.3
        if t["n"].find(" ".join(words)) >= 0:
            score += 0.3
        scored.append((score, t))
    scored.sort(key=lambda x: -x[0])
    good = [t for s, t in scored if s >= 0.6]
    if many:
        return good
    return good[:1] or [t for s, t in scored[:1] if s >= 0.45]


class Loudness:
    """Ganho (dB) de cada arquivo para tocar em TARGET_LUFS. Mede em segundo plano, com prioridade baixa."""

    def __init__(self):
        self.lock = threading.Lock()
        try:
            with open(GAINS_FILE, encoding="utf-8") as f:
                self.gains = json.load(f)
        except Exception:
            self.gains = {}
        threading.Thread(target=self.loop, daemon=True).start()

    def gain(self, fn):
        try:
            size = os.path.getsize(path_of(fn))
        except OSError:
            return DEFAULT_GAIN
        with self.lock:
            g = self.gains.get(fn)
        return g["gain"] if g and g.get("size") == size else DEFAULT_GAIN

    def measure(self, fn):
        out = subprocess.run(["nice", "-n", "19", "ffmpeg", "-hide_banner", "-nostats", "-t", "240", "-i", path_of(fn),
                              "-vn", "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True, timeout=600).stderr
        m = re.findall(r"I:\s+(-?[\d.]+) LUFS", out)
        return float(m[-1]) if m else None

    def loop(self):
        while True:
            for t in library():
                fn = t["file"]
                try:
                    size = os.path.getsize(path_of(fn))
                    with self.lock:
                        g = self.gains.get(fn)
                    if g and g.get("size") == size:
                        continue
                    lufs = self.measure(fn)
                    if lufs is None or lufs < -70:
                        continue
                    gain = round(max(-20.0, min(6.0, TARGET_LUFS - lufs)), 1)
                    with self.lock:
                        self.gains[fn] = {"size": size, "lufs": lufs, "gain": gain}
                        os.makedirs(STATE, exist_ok=True)
                        with open(GAINS_FILE + ".tmp", "w", encoding="utf-8") as f:
                            json.dump(self.gains, f, ensure_ascii=False)
                        os.replace(GAINS_FILE + ".tmp", GAINS_FILE)
                    print(f"altura: {fn} {lufs} LUFS -> {gain:+} dB", flush=True)
                except Exception as e:
                    print("erro ao medir", fn, e, flush=True)
            time.sleep(60)


LOUD = Loudness()


class Uploads:
    """Recebe um MP3 em pedacos e so o coloca na biblioteca depois de inteiro e conferido."""

    def __init__(self):
        self.lock = threading.Lock()
        self.last = ("", None)      # ultimo envio completo: se a resposta se perdeu, a repeticao recebe a mesma

    @staticmethod
    def clean_name(name):
        n = unicodedata.normalize("NFC", re.split(r"[\\/]", name)[-1])
        n = "".join(c for c in n if unicodedata.category(c)[0] != "C")
        n = re.sub(r'[<>:"|?*]', " ", n)
        base, ext = os.path.splitext(re.sub(r"\s+", " ", n).strip(" ."))
        base = base.encode()[:200].decode(errors="ignore").strip(" .")
        return base + ".mp3" if base and ext.lower() == ".mp3" else ""

    @staticmethod
    def is_mp3(path):
        """Confere o conteudo, nao so o nome: um arquivo de outro tipo renomeado nao entra."""
        r = subprocess.run(["ffprobe", "-v", "error", "-protocol_whitelist", "file", "-select_streams", "a:0",
                            "-show_entries", "format=format_name:stream=codec_name", "-of", "json", path],
                           capture_output=True, text=True, timeout=30)
        try:
            d = json.loads(r.stdout)
        except ValueError:
            return False
        return d.get("format", {}).get("format_name") == "mp3" and any(x.get("codec_name") == "mp3" for x in d.get("streams", []))

    def chunk(self, uid, off, total, name, data):
        if not re.fullmatch(r"[0-9a-f]{32}", uid):
            return {"ok": False, "error": "envio invalido"}
        name = self.clean_name(name)
        if not name:
            return {"ok": False, "error": "Só aceito arquivos .mp3."}
        if not 0 < total <= MAX_FILE:
            return {"ok": False, "error": f"Arquivo muito grande (máximo {MAX_FILE // 1024 ** 2} MB)."}
        if off < 0 or not data or off + len(data) > total:
            return {"ok": False, "error": "pedaco invalido"}
        with self.lock:
            if uid == self.last[0]:
                return self.last[1]
            os.makedirs(PARCIAL, exist_ok=True)
            os.makedirs(ENVIADAS, exist_ok=True)
            part = os.path.join(PARCIAL, uid + ".part")
            if off == 0:
                self.clean_old()
                if shutil.disk_usage(STATE).free - total < MIN_FREE:
                    return {"ok": False, "error": "O servidor está sem espaço."}
            if os.path.exists(path_of(name)):
                return {"ok": False, "exists": True, "error": "Essa música já está no servidor."}
            have = os.path.getsize(part) if os.path.exists(part) else 0
            if off > have:
                return {"ok": False, "error": "faltou um pedaço; envie de novo"}
            with open(part, "r+b" if have else "wb") as f:      # repetir um pedaco (rede caiu) nao estraga o arquivo
                f.seek(off)
                f.write(data)
                f.truncate()
            if off + len(data) < total:
                return {"ok": True, "done": False, "received": off + len(data)}
            try:
                if not self.is_mp3(part):
                    return {"ok": False, "error": "Esse arquivo não é um MP3 válido."}
                os.replace(part, os.path.join(ENVIADAS, name))
            finally:
                if os.path.exists(part):
                    os.remove(part)
            print(f"recebida: {name} ({total} bytes)", flush=True)
            self.last = (uid, {"ok": True, "done": True, "file": name, "title": title(name)})
            return self.last[1]

    @staticmethod
    def clean_old():
        for e in os.scandir(PARCIAL):
            if e.name.endswith(".part") and time.time() - e.stat().st_mtime > 3600:
                os.remove(e.path)


UPLOADS = Uploads()


class Player:
    def __init__(self):
        self.lock = threading.Condition()
        self.queue, self.idx, self.state = [], -1, "stopped"
        self.enc = self.dec = None
        self.gen = 0          # muda a cada troca de musica: descarta audio lido da musica anterior
        self.pos = 0          # bytes de PCM tocados da musica atual
        threading.Thread(target=self.loop, daemon=True).start()

    # ---------------------------------------------------------------- processos
    def _kill(self, p):
        if p and p.poll() is None:
            p.kill()
        try:
            p and p.wait(timeout=2)
        except Exception:
            pass

    def _stop_enc(self):
        self._kill(self.enc)
        self.enc = None

    def _stop_dec(self):
        self._kill(self.dec)
        self.dec = None
        self.pos = 0

    def _ensure_enc(self):
        if self.enc and self.enc.poll() is None:
            return
        self.enc = subprocess.Popen(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-re", "-f", "s16le", "-ar", "44100", "-ac", "2", "-i", "pipe:0",
             "-c:a", "libmp3lame", "-b:a", "128k", "-content_type", "audio/mpeg", "-ice_name", "JARVIS", "-f", "mp3", ICECAST],
            stdin=subprocess.PIPE, stdout=subprocess.DEVNULL)

    def _open_dec(self):
        t = self.queue[self.idx]
        print(f"tocando: {t['file']}", flush=True)
        g = LOUD.gain(t["file"])
        # volume na altura da voz + limitador em -1 dBFS (as faixas tem picos acima de 0 e estouravam)
        af = f"volume={g}dB,alimiter=limit=0.89:level=0"
        self.dec = subprocess.Popen(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", path_of(t["file"]), "-vn",
             "-af", af, "-f", "s16le", "-ar", "44100", "-ac", "2", "pipe:1"],
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE)
        self.pos = 0

    # ---------------------------------------------------------------- laco de audio
    def loop(self):
        while True:
            with self.lock:
                while self.state != "playing":
                    self.lock.wait()
                if self.dec is None:
                    if not (0 <= self.idx < len(self.queue)):
                        self._set_stopped()
                        continue
                    try:
                        self._open_dec()
                    except Exception as e:
                        print("erro ao abrir:", e, flush=True)
                        self.idx += 1
                        continue
                self._ensure_enc()
                dec, enc, gen = self.dec, self.enc, self.gen
            data = dec.stdout.read(CHUNK)
            with self.lock:
                if gen != self.gen or self.state != "playing":
                    continue
                if not data:                    # fim da musica: proxima da fila
                    self._stop_dec()
                    self.idx += 1
                    self.gen += 1
                    continue
            try:
                enc.stdin.write(data)          # bloqueia no ritmo real (ffmpeg -re)
                with self.lock:
                    if gen == self.gen:
                        self.pos += len(data)
            except (BrokenPipeError, ValueError, OSError):
                with self.lock:
                    if self.enc is enc:
                        self._stop_enc()

    def _set_stopped(self):
        self._stop_dec()
        self._stop_enc()
        self.state = "stopped"
        self.idx = -1
        self.queue = []

    # ---------------------------------------------------------------- comandos
    def current(self):
        return self.queue[self.idx]["title"] if 0 <= self.idx < len(self.queue) else ""

    def info(self, **extra):
        return {"ok": True, "state": self.state, "track": self.current(),
                "file": self.queue[self.idx]["file"] if 0 <= self.idx < len(self.queue) else "", "position": round(self.pos / BYTES_PER_SEC),
                "queue": len(self.queue), "index": self.idx, **extra}

    def play(self, tracks):
        with self.lock:
            self._stop_dec()
            self.queue, self.idx, self.state = tracks, 0, "playing"
            self.gen += 1
            self.lock.notify_all()
            return self.info()

    def command(self, action, q="", typ="track"):
        lib = library()
        with self.lock:
            if action == "status":
                return self.info(library=len(lib), mount=os.environ["MOUNT"])
            if action == "list":
                return self.info(library=len(lib), titles=[t["title"] for t in lib],
                                 items=[{k: t[k] for k in ("file", "title", "size")} for t in lib])
            if action == "pause":
                if self.state == "playing":
                    self.state = "paused"
                    self._stop_enc()
                return self.info()
            if action == "stop":
                self._set_stopped()
                return self.info()
            if action == "resume":
                if self.state == "paused":
                    self.state = "playing"
                    self.lock.notify_all()
                    return self.info()
                if self.state == "playing":
                    return self.info()
                action = "play_all"
            if action in ("next", "previous"):
                if not self.queue:
                    action = "play_all"
                else:
                    self._stop_dec()
                    self.idx = (self.idx + 1) if action == "next" else max(0, self.idx - 1)
                    if self.idx >= len(self.queue):
                        self.idx = 0
                        random.shuffle(self.queue)
                    self.gen += 1
                    self.state = "playing"
                    self.lock.notify_all()
                    return self.info()
        if not lib:
            return {"ok": False, "error": "biblioteca vazia", "library": 0}
        if action == "play_all":
            random.shuffle(lib)
            return self.play(lib) | {"library": len(lib), "mode": "all"}
        if action == "play_file":            # escolhida na lista do painel
            first = [t for t in lib if t["file"] == q]
            if not first:
                return {"ok": True, "found": False, "state": self.state, "library": len(lib)}
            rest = [t for t in lib if t["file"] != q]
            random.shuffle(rest)
            return self.play(first + rest) | {"found": True}
        if action == "play":
            found = search(q, lib, many=(typ == "artist"))
            if not found:
                return {"ok": True, "found": False, "state": self.state, "library": len(lib)}
            rest = [t for t in lib if t not in found]
            random.shuffle(rest)
            if typ == "artist":
                random.shuffle(found)
                return self.play(found) | {"found": True, "matches": len(found)}
            return self.play(found[:1] + rest) | {"found": True}
        return {"ok": False, "error": "acao desconhecida"}


PLAYER = Player()


class Handler(BaseHTTPRequestHandler):
    server_version = "jarvis-player"
    timeout = 60

    def log_message(self, fmt, *args):
        pass

    def reply(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def signed(self, extra=""):
        ts, sig = self.headers.get("X-Ts", ""), self.headers.get("X-Sig", "")
        want = hmac.new(KEY, f"{ts}\n{self.path}{extra}".encode(), hashlib.sha256).hexdigest()
        return bool(re.fullmatch(r"[0-9]{1,12}", ts)) and abs(time.time() - int(ts)) <= 120 and hmac.compare_digest(sig.encode(), want.encode())

    def do_POST(self):
        """Pedaco de um MP3: /upload?id=&off=&total=&name=  A assinatura cobre o caminho e o SHA-256 do corpo."""
        self.close_connection = True
        u = urlparse(self.path)
        if u.path != "/upload":
            return self.reply(404, {"ok": False})
        sha = self.headers.get("X-Sha256", "")
        if not self.signed(f"\n{sha}"):              # antes de ler o corpo: quem nao tem a chave nao ocupa memoria
            return self.reply(403, {"ok": False, "error": "assinatura invalida"})
        size = self.headers.get("Content-Length", "")
        if not size.isdigit() or not 0 < int(size) <= MAX_CHUNK:
            return self.reply(413, {"ok": False, "error": "pedaco grande demais"})
        data = self.rfile.read(int(size))
        if len(data) != int(size) or hashlib.sha256(data).hexdigest() != sha:
            return self.reply(400, {"ok": False, "error": "pedaco corrompido"})
        p = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            res = UPLOADS.chunk(p.get("id", ""), int(p.get("off", "-1")), int(p.get("total", "0")), p.get("name", ""), data)
        except Exception as e:
            print("erro no envio:", e, flush=True)
            res = {"ok": False, "error": "O servidor não conseguiu guardar a música."}
        self.reply(200, res)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path != "/cmd":
            return self.reply(404, {"ok": False})
        if not self.signed():
            return self.reply(403, {"ok": False, "error": "assinatura invalida"})
        p = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            res = PLAYER.command(p.get("action", "status"), p.get("q", "")[:300], p.get("type", "track"))
        except Exception as e:
            res = {"ok": False, "error": str(e)}
        print(f"{p.get('action')} {p.get('q', '')!r} -> {res.get('state')} {res.get('track', '')!r}", flush=True)
        self.reply(200, res)


if __name__ == "__main__":
    print(f"player ouvindo na porta {PORT}, biblioteca {LIB} ({len(library())} musicas)", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
