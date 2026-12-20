#!/usr/bin/env bash
# =============================================================================
# Servidor de musicas do J.A.R.V.I.S. (biblioteca propria). Opcional.
# Testado no Ubuntu 24.04 (Oracle Cloud Always Free), mas serve qualquer Ubuntu/Debian.
#
#   suas musicas (/srv/jarvis-musicas) -> jarvis-player.py -> ffmpeg (MP3) -> Icecast :8000 -> ESP32-S3
#   o Netlify manda os comandos ("toca X", "pausa", "proxima") para a porta 8001, assinados.
#
# Uso (rode como o usuario "ubuntu", dentro da pasta servidor-musica):
#   bash instalar-biblioteca.sh CHAVE
# A CHAVE aparece no painel: Sistema -> Chaves de API -> "Servidor de músicas" -> Comando de instalação.
#
# O que este script instala: pelo apt do Ubuntu, icecast2, ffmpeg, python3 e iptables-persistent.
# O que ele muda no sistema:
#   - cria o usuario de servico "jarvis" e a pasta /srv/jarvis-musicas (dona: ubuntu, leitura para todos)
#   - configura o Icecast com senhas aleatorias (/etc/icecast2/icecast.xml)
#   - grava /etc/jarvis-musica.env (senhas do Icecast) e /etc/jarvis-player.env (a CHAVE)
#   - cria o servico systemd "jarvis-player" (inicia sozinho no boot)
#   - libera as portas 8000 e 8001/tcp no firewall da maquina (iptables)
# =============================================================================
set -euo pipefail

KEY="${1:-}"
if ! [[ "$KEY" =~ ^[0-9a-f]{64}$ ]]; then
  echo "Uso: bash instalar-biblioteca.sh CHAVE   (64 letras/numeros; copie do painel)" >&2
  exit 1
fi
DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE=/etc/jarvis-musica.env

echo "==> 1/5 Pacotes do Ubuntu"
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y icecast2 ffmpeg python3 curl openssl iptables-persistent

echo "==> 2/5 Senhas e endereco do stream"
if [ ! -f "$ENV_FILE" ]; then
  printf 'SOURCE_PASS=%s\nADMIN_PASS=%s\nMOUNT=%s\n' "$(openssl rand -hex 16)" "$(openssl rand -hex 16)" "$(openssl rand -hex 12)" | sudo tee "$ENV_FILE" >/dev/null
fi
# shellcheck disable=SC1090
source <(sudo cat "$ENV_FILE")
printf 'PLAYER_KEY=%s\n' "$KEY" | sudo tee /etc/jarvis-player.env >/dev/null

echo "==> 3/5 Icecast"
sudo sed -i \
  -e "s|<source-password>[^<]*</source-password>|<source-password>${SOURCE_PASS}</source-password>|" \
  -e "s|<relay-password>[^<]*</relay-password>|<relay-password>$(openssl rand -hex 16)</relay-password>|" \
  -e "s|<admin-password>[^<]*</admin-password>|<admin-password>${ADMIN_PASS}</admin-password>|" \
  -e "s|<clients>[^<]*</clients>|<clients>8</clients>|" \
  -e "s|<sources>[^<]*</sources>|<sources>1</sources>|" \
  -e "s|<source-timeout>[^<]*</source-timeout>|<source-timeout>86400</source-timeout>|" \
  -e "s|<hostname>[^<]*</hostname>|<hostname>jarvis</hostname>|" \
  /etc/icecast2/icecast.xml
sudo sed -i 's/^ENABLE=.*/ENABLE=true/' /etc/default/icecast2 2>/dev/null || true
sudo systemctl enable --now icecast2
sudo systemctl restart icecast2

echo "==> 4/5 Player"
id jarvis >/dev/null 2>&1 || sudo useradd --system --home /var/lib/jarvis-musica --create-home --shell /usr/sbin/nologin jarvis
sudo chgrp jarvis "$ENV_FILE" /etc/jarvis-player.env
sudo chmod 640 "$ENV_FILE" /etc/jarvis-player.env
sudo mkdir -p /srv/jarvis-musicas
sudo chown "$(id -un)":"$(id -gn)" /srv/jarvis-musicas
sudo chmod 755 /srv/jarvis-musicas
sudo install -m 0755 "$DIR/jarvis-player.py" /usr/local/bin/jarvis-player.py
sudo install -m 0644 "$DIR/jarvis-player.service" /etc/systemd/system/jarvis-player.service
sudo systemctl daemon-reload
sudo systemctl enable --now jarvis-player
sudo systemctl restart jarvis-player

echo "==> 5/5 Firewall da maquina (as imagens Ubuntu da Oracle bloqueiam tudo menos a 22)"
for p in 8000 8001; do
  sudo iptables -C INPUT -p tcp --dport $p -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 5 -p tcp --dport $p -m state --state NEW -j ACCEPT
done
sudo netfilter-persistent save

IP=$(curl -s -m 5 https://ifconfig.me 2>/dev/null || echo IP-PUBLICO)
echo
echo "Pronto. Falta:"
echo "  1. Liberar as portas 8000 e 8001 (TCP) na lista de seguranca da Oracle (veja o guia)."
echo "  2. No painel, em 'Servidor de músicas', colar:  http://${IP}:8001"
echo "  3. Mandar suas musicas para /srv/jarvis-musicas (o guia mostra como fazer isso sozinho pelo PC)."
