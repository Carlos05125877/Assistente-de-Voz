# Servidor de música do J.A.R.V.I.S.

> **Para montar o seu, siga o guia [docs/07-musicas.md](../docs/07-musicas.md)** (biblioteca própria, `instalar-biblioteca.sh`).
> O resto deste arquivo é o histórico da versão com Spotify (librespot), que o Spotify bloqueou.

## Versão antiga: Spotify tocando nos alto-falantes

```
App Spotify → aparelho "JARVIS" (librespot, na Oracle) → ffmpeg (MP3) → Icecast :8000 → ESP32-S3
```

> ⚠️ O librespot é **não oficial** (vai contra os termos de uso do Spotify) e exige **Premium**.
> Pular muitas músicas seguidas pode gerar recusas temporárias do Spotify.

## 1. Conta e máquina na Oracle Cloud (você faz)
1. Crie a conta em **cloud.oracle.com** → *Sign up*. Na **Home Region**, escolha **Brazil East (São Paulo)**.
   Ela não muda depois. O cartão é só para verificação; o plano *Always Free* não cobra.
2. No menu ☰ → **Compute → Instances → Create instance**:
   - **Name:** `jarvis-musica`
   - **Image:** *Change image* → **Canonical Ubuntu 24.04**
   - **Shape:** *Change shape* → **Ampere → VM.Standard.A1.Flex**, 1 OCPU e 6 GB
     (se der "Out of capacity", use **AMD → VM.Standard.E2.1.Micro**; também é grátis)
   - **Add SSH keys:** *Generate a key pair for me* → **Save private key** (guarde o arquivo `.key`)
   - **Create**. Anote o **Public IP address**.
3. Libere a porta do stream: na instância, clique na **Subnet** → **Security Lists** → *Default Security List*
   → **Add Ingress Rules**: Source CIDR `0.0.0.0/0`, IP Protocol **TCP**, Destination Port **8000** → *Add*.

Mande para o Claude o **IP público** e o **caminho do arquivo `.key`**.

## 2. Instalação (o Claude faz pela SSH, com o seu ok)
```bash
scp -i chave.key -r servidor-musica ubuntu@IP:~/
ssh -i chave.key ubuntu@IP "bash ~/servidor-musica/instalar.sh"
```
Leva uns 15 minutos (compila o librespot).

## 3. Login do Spotify (uma vez, você faz)
Com o túnel aberto (o Claude abre: `ssh -i chave.key -L 5588:127.0.0.1:5588 ubuntu@IP`):
```bash
sudo -u jarvis /usr/local/bin/jarvis-musica.sh --login
```
Abra no navegador o link que aparecer, entre na sua conta do Spotify e autorize.
Depois: `sudo systemctl enable --now jarvis-musica`.

## 4. Teste
No app do Spotify, toque em **Aparelhos disponíveis** → **JARVIS**.
O stream fica em `http://IP:8000/<código>.mp3` (o código está em `/etc/jarvis-musica.env`).
Dá para ouvir no PC pelo VLC antes de mexer no ESP32.

## Comandos úteis
| Para | Comando |
|---|---|
| Ver se está rodando | `systemctl status jarvis-musica icecast2` |
| Ver o log | `journalctl -u jarvis-musica -f` |
| Reiniciar | `sudo systemctl restart jarvis-musica` |
| Desinstalar | `sudo systemctl disable --now jarvis-musica icecast2 && sudo rm /usr/local/bin/librespot /usr/local/bin/jarvis-musica.sh /etc/systemd/system/jarvis-musica.service` |

## Biblioteca própria (substitui o Spotify)

O Spotify bloqueou aparelhos não oficiais, então o Jarvis toca músicas guardadas no próprio servidor.

1. **Enviar músicas:** coloque os arquivos em `servidor-musica/musicas` no PC. O `sincronizar-musicas.ps1`
   (tarefa "Jarvis - enviar musicas", inicia no logon) sobe o que for novo para `/srv/jarvis-musicas` a cada 30 s.
   Log: `sincronizar-musicas.log`. Apagar daqui não apaga no servidor.
2. **Player:** `jarvis-player.py` (serviço `jarvis-player`, usuário `jarvis`, só leitura da pasta) toca a fila no
   Icecast (mesmo stream do ESP32) e recebe comandos em `http://IP:8001/cmd`, assinados com HMAC.
   A chave fica em `/etc/jarvis-player.env` = HMAC-SHA256(DEVICE_TOKEN, "jarvis-musica-v1").
   Pausado/parado = stream fora do ar (404): o ESP32 fica em silêncio.
   Instalação: copie `jarvis-player.py` para `/usr/local/bin` e `jarvis-player.service` para `/etc/systemd/system`,
   crie o `.env` e libere a porta 8001 (iptables e lista de segurança da Oracle).
3. **Netlify:** no painel, em Chaves, preencha "Servidor de músicas" com `http://IP:8001`. Os comandos
   ("toca Sublime", "toca músicas da Julliany Souza", "toca tudo"/"toca a playlist", "pausa", "continua",
   "próxima", "volta", "que música é essa") passam a ir para a biblioteca. Vazio = volta para o Spotify.
