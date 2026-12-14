#!/usr/bin/env bash
# =============================================================================
# Servidor de musica do J.A.R.V.I.S. (Oracle Cloud Always Free, Ubuntu 24.04)
#
#   App Spotify -> aparelho "JARVIS" (librespot) -> ffmpeg (MP3) -> Icecast :8000
#   O ESP32-S3 toca http://IP:8000/<codigo>.mp3 nos alto-falantes.
#
# O que este script instala:
#   - pelo apt do Ubuntu: icecast2, ffmpeg, build-essential, pkg-config, libssl-dev
#   - pelo rustup oficial (sh.rustup.rs): o compilador Rust, so para este usuario
#   - pelo crates.io oficial: librespot 0.8.0, sem audio local (so o "pipe")
# O que ele muda no sistema:
#   - cria o usuario de servico "jarvis" e a pasta /var/lib/jarvis-musica
#   - configura o Icecast com senhas aleatorias (/etc/icecast2/icecast.xml)
#   - cria o servico systemd "jarvis-musica" (inicia sozinho no boot)
#   - libera a porta 8000/tcp no firewall da maquina (iptables)
#   - se a maquina tiver menos de 2 GB de RAM, cria 2 GB de swap para compilar
# Rode como o usuario "ubuntu":  bash instalar.sh
# =============================================================================
set -euo pipefail

LIBRESPOT_VERSION="0.8.0"
ENV_FILE=/etc/jarvis-musica.env

echo "==> 1/6 Pacotes do Ubuntu"
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y icecast2 ffmpeg build-essential pkg-config libssl-dev curl ca-certificates iptables-persistent openssl

echo "==> 2/6 Swap (so se faltar RAM para compilar)"
if [ "$(awk '/MemTotal/ {print $2}' /proc/meminfo)" -lt 2000000 ] && ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
  echo "/swapfile none swap sw 0 0" | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> 3/6 Rust (rustup oficial) e librespot ${LIBRESPOT_VERSION} (crates.io)"
if ! command -v cargo >/dev/null; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
fi
# shellcheck disable=SC1091
source "$HOME/.cargo/env"
cargo install --locked librespot --version "$LIBRESPOT_VERSION" --no-default-features --features native-tls --root "$HOME/.librespot"
sudo install -m 0755 "$HOME/.librespot/bin/librespot" /usr/local/bin/librespot

echo "==> 4/6 Senhas e endereco do stream"
if [ ! -f "$ENV_FILE" ]; then
  SOURCE_PASS=$(openssl rand -hex 16)
  ADMIN_PASS=$(openssl rand -hex 16)
  MOUNT=$(openssl rand -hex 12)
  printf 'SOURCE_PASS=%s\nADMIN_PASS=%s\nMOUNT=%s\n' "$SOURCE_PASS" "$ADMIN_PASS" "$MOUNT" | sudo tee "$ENV_FILE" >/dev/null
  sudo chmod 640 "$ENV_FILE"
fi
# shellcheck disable=SC1090
source <(sudo cat "$ENV_FILE")

echo "==> 5/6 Icecast"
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

echo "==> 6/6 Servico jarvis-musica"
id jarvis >/dev/null 2>&1 || sudo useradd --system --home /var/lib/jarvis-musica --create-home --shell /usr/sbin/nologin jarvis
sudo usermod -aG jarvis jarvis
sudo chgrp jarvis "$ENV_FILE"
sudo install -m 0755 "$(dirname "$0")/jarvis-musica.sh" /usr/local/bin/jarvis-musica.sh
sudo install -m 0644 "$(dirname "$0")/jarvis-musica.service" /etc/systemd/system/jarvis-musica.service
sudo systemctl daemon-reload

# firewall da maquina (as imagens Ubuntu da Oracle bloqueiam tudo menos a 22)
if ! sudo iptables -C INPUT -p tcp --dport 8000 -j ACCEPT 2>/dev/null; then
  sudo iptables -I INPUT 5 -p tcp --dport 8000 -m state --state NEW -j ACCEPT
  sudo netfilter-persistent save
fi

echo
echo "Pronto. Falta o login do Spotify (uma vez): veja o LEIA-ME.md, passo 'Login do Spotify'."
echo "Endereco do stream para o firmware:  http://$(curl -s https://ifconfig.me 2>/dev/null || echo IP-PUBLICO):8000/${MOUNT}.mp3"
