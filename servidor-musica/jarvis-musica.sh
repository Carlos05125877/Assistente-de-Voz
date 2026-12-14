#!/usr/bin/env bash
# librespot (aparelho Spotify "JARVIS") -> PCM -> ffmpeg (MP3 128k) -> Icecast local.
# Usado pelo servico systemd jarvis-musica. Login: rode uma vez com --login (veja o LEIA-ME.md).
set -euo pipefail
# shellcheck disable=SC1091
source /etc/jarvis-musica.env
CACHE=/var/lib/jarvis-musica

if [ "${1:-}" = "--login" ]; then
  # OAuth interativo: abre um link; o retorno vem para a porta 5588 (use o tunel SSH)
  exec librespot --name JARVIS --system-cache "$CACHE" --enable-oauth --oauth-port 5588 --backend pipe --device /dev/null --disable-discovery
fi

librespot \
  --name JARVIS --device-type speaker \
  --system-cache "$CACHE" --disable-discovery \
  --backend pipe --format S16 --bitrate 160 \
  --initial-volume 100 --enable-volume-normalisation \
| ffmpeg -hide_banner -loglevel warning \
  -f s16le -ar 44100 -ac 2 -i pipe:0 \
  -c:a libmp3lame -b:a 128k \
  -content_type audio/mpeg -f mp3 "icecast://source:${SOURCE_PASS}@127.0.0.1:8000/${MOUNT}.mp3"
