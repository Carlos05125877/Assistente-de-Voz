# 7. Músicas no Jarvis (opcional)

O Jarvis funciona sem isto. Este guia é para quem quer pedir **“Jarvis, toca Sublime”** e ouvir **nos alto-falantes dele**.

```
suas músicas → seu servidor grátis (Oracle Cloud) → Jarvis
                     ↑
     "toca X", "pausa", "próxima" (vindos do seu site Netlify)
```

> ⚖️ **Use só músicas que você tem o direito de usar.** Por exemplo: arquivos que você comprou, músicas livres ou suas próprias gravações.
> O servidor é **só seu**: não compartilhe o endereço do stream. Não baixe músicas piratas.
>
> Por que não o Spotify? O Spotify não deixa aparelhos não oficiais tocarem as músicas dele.

## 7.1 Criar o servidor grátis (Oracle Cloud)
1. Crie a conta em **cloud.oracle.com** → *Sign up*. Na **Home Region**, escolha a mais perto de você, por exemplo **Brazil East (São Paulo)**.
   A região não muda depois. O cartão é só para verificação: o plano *Always Free* não cobra.
2. No menu ☰ → **Compute → Instances → Create instance**:
   - **Name:** `jarvis-musica`
   - **Image:** *Change image* → **Canonical Ubuntu 24.04**
   - **Shape:** *Change shape* → **Ampere → VM.Standard.A1.Flex**, 1 OCPU e 6 GB.
     Se der “Out of capacity”, use **AMD → VM.Standard.E2.1.Micro**, que também é grátis.
   - **Add SSH keys:** *Generate a key pair for me* → **Save private key**. Guarde o arquivo `.key`.
   - Clique em **Create** e anote o **Public IP address**.
3. Libere as portas: na instância, clique na **Subnet** → **Security Lists** → *Default Security List* → **Add Ingress Rules**.
   - Source CIDR: `0.0.0.0/0`
   - IP Protocol: **TCP**
   - Destination Port: **8000,8001**
   - Clique em **Add**.

## 7.2 Instalar
No PC (PowerShell), copie a pasta `servidor-musica` do projeto para o servidor e entre nele. Troque `IP` e o caminho da chave pelos seus:
```powershell
scp -i C:\caminho\da\chave.key -r servidor-musica ubuntu@IP:~/
ssh -i C:\caminho\da\chave.key ubuntu@IP
```
Agora pegue o comando no painel: **Sistema → Chaves de API → Comando de instalação do servidor de músicas → Mostrar**.
Ele é assim (com a sua chave). Rode no servidor:
```bash
cd ~/servidor-musica && bash instalar-biblioteca.sh SUA-CHAVE
```
Leva uns 3 minutos. Antes de rodar, abra o `instalar-biblioteca.sh` e leia: o começo do arquivo lista tudo o que ele instala e muda.

No fim ele mostra o endereço `http://IP:8001`. Cole esse endereço no painel, em **Sistema → Chaves de API → Servidor de músicas**, e clique em **Salvar chaves**.
O Jarvis recebe o endereço sozinho em até 3 minutos. Não precisa regravar.

## 7.3 Enviar as músicas
**Pelo painel (mais fácil):** abra a aba **Música**, clique em **Escolher MP3** e selecione um ou mais arquivos, ou arraste para lá.
Cada arquivo pode ter até 80 MB. Deixe a página aberta até aparecer “adicionada”. A música já entra na lista e pode ser pedida por voz.

**Pelo terminal:** copie os arquivos MP3 para o servidor:
```powershell
scp -i C:\caminho\da\chave.key C:\Musicas\*.mp3 ubuntu@IP:/srv/jarvis-musicas/
```

**Automático (Windows):** a pasta `servidor-musica\musicas` do PC sobe sozinha a cada 30 segundos.
1. Crie o arquivo `servidor-musica\servidor-local.txt` com duas linhas: `ubuntu@IP` e o caminho da chave `.key`.
   Esse arquivo fica fora do GitHub.
2. Teste uma vez:
   ```powershell
   powershell -ExecutionPolicy Bypass -File servidor-musica\sincronizar-musicas.ps1 -UmaVez
   ```
3. Para ligar junto com o Windows, crie uma tarefa no *Agendador de Tarefas*. Ela deve rodar o mesmo comando, sem o `-UmaVez`, “ao fazer logon”.

O nome do arquivo vira o nome da música. Por exemplo: `Artista - Nome da Música.mp3`.

## 7.4 Usar
| Diga | O que acontece |
|---|---|
| “toca Sublime” | Procura no nome dos arquivos e toca |
| “toca músicas da Julliany Souza” | Toca tudo daquele artista |
| “toca tudo” / “toca a playlist” | Toca a biblioteca inteira, embaralhada |
| “pausa”, “continua”, “próxima”, “volta” | Controla a música |
| “que música é essa?” | Fala o nome |
| “abaixa a música”, “aumenta o som” | Volume do Jarvis |

O servidor iguala a altura de todas as músicas com a voz do Jarvis. Ele mede cada música nova uma vez, o que leva alguns segundos por música.

## Atualizar o servidor
Se o seu servidor é de uma versão antiga, o painel mostra as músicas, mas não deixa enviar. Para atualizar, repita o passo 7.2 com a pasta `servidor-musica` nova. As músicas e as senhas continuam as mesmas.

## Comandos úteis no servidor
| Para | Comando |
|---|---|
| Ver se está rodando | `systemctl status jarvis-player icecast2` |
| Ver o log | `journalctl -u jarvis-player -f` |
| Apagar uma música enviada pelo painel | `sudo rm "/var/lib/jarvis-player/musicas/NOME.mp3"` |
| Reiniciar | `sudo systemctl restart jarvis-player` |
| Desinstalar | `sudo systemctl disable --now jarvis-player icecast2 && sudo rm /usr/local/bin/jarvis-player.py /etc/systemd/system/jarvis-player.service` |

> Os arquivos `instalar.sh`, `jarvis-musica.sh` e `jarvis-musica.service` são da versão antiga, com o Spotify (librespot). Eles não são necessários.

[← Voltar ao início](../README.md)
