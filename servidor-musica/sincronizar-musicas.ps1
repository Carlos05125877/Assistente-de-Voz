# Envia automaticamente para o servidor Oracle as musicas colocadas na pasta "musicas".
# Fica rodando em segundo plano: a cada 30 s confere a pasta e sobe o que ainda nao esta la.
# Nao apaga nada no servidor (se tirar uma musica daqui, ela continua la).
#
# Uso manual:   powershell -ExecutionPolicy Bypass -File sincronizar-musicas.ps1
# Uma passada:  powershell -ExecutionPolicy Bypass -File sincronizar-musicas.ps1 -UmaVez

param([switch]$UmaVez)

$Pasta     = Join-Path $PSScriptRoot 'musicas'
$Log       = Join-Path $PSScriptRoot 'sincronizar-musicas.log'
# servidor-local.txt (fora do GitHub): 1a linha = usuario@IP do servidor; 2a linha (opcional) = arquivo da chave SSH
$Local     = @(Get-Content (Join-Path $PSScriptRoot 'servidor-local.txt') -TotalCount 2)
$Servidor  = $Local[0].Trim()
$Chave     = if ($Local.Count -gt 1 -and $Local[1].Trim()) { $Local[1].Trim() } else { Join-Path $env:USERPROFILE '.ssh\jarvis_oracle' }
$Remoto    = '/srv/jarvis-musicas'
$Extensoes = '.mp3', '.m4a', '.aac', '.ogg', '.opus', '.flac', '.wav'
$Intervalo = 30
$Ssh = "$env:WINDIR\System32\OpenSSH\ssh.exe"
$Scp = "$env:WINDIR\System32\OpenSSH\scp.exe"
$Opts = @('-i', $Chave, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', '-o', 'ServerAliveInterval=15')

function Escrever-Log($msg) {
    $linha = "{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $msg
    try { Add-Content -Path $Log -Value $linha -Encoding UTF8 -ErrorAction Stop } catch {}
    Write-Host $linha
}
function Para-B64($s) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s)) }
function De-B64($s)   { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($s)) }

# roda um script bash no servidor; vai em base64 para aspas, acentos e espacos nao quebrarem
function Rodar-Remoto($script) {
    $b = Para-B64 ($script -replace "`r", '')
    & $Ssh @Opts $Servidor "echo $b | base64 -d | bash"
}

# nome -> tamanho do que ja esta no servidor
function Listar-Remoto {
    $saida = Rodar-Remoto @'
cd /srv/jarvis-musicas || exit 1
for f in *; do
  [ -f "$f" ] && printf '%s %s\n' "$(printf '%s' "$f" | base64 -w0)" "$(stat -c %s "$f")"
done
true
'@
    if ($LASTEXITCODE -ne 0) { throw "ssh falhou ($LASTEXITCODE)" }
    $mapa = @{}
    foreach ($l in $saida) {
        $p = "$l".Trim() -split ' '
        if ($p.Count -eq 2 -and $p[0]) { $mapa[(De-B64 $p[0])] = [int64]$p[1] }
    }
    $mapa
}

function Enviar($arq) {
    $tmp = "$Remoto/.parcial/envio-$([guid]::NewGuid().ToString('N')).part"
    & $Scp @Opts -q $arq.FullName "${Servidor}:$tmp"
    if ($LASTEXITCODE -ne 0) { throw "scp falhou ($LASTEXITCODE)" }
    # so aparece com o nome final depois de chegar inteira
    $b64 = Para-B64 $arq.Name
    Rodar-Remoto "n=`$(printf '%s' '$b64' | base64 -d); chmod 644 '$tmp' && mv -f '$tmp' `"$Remoto/`$n`""
    if ($LASTEXITCODE -ne 0) { throw "mv falhou ($LASTEXITCODE)" }
}

function Sincronizar {
    if (-not (Test-Path $Pasta)) { New-Item -ItemType Directory -Path $Pasta | Out-Null }
    $agora = Get-Date
    # ignora arquivo que ainda esta sendo baixado/copiado (mexido nos ultimos 15 s)
    $locais = Get-ChildItem -Path $Pasta -File | Where-Object {
        $Extensoes -contains $_.Extension.ToLower() -and ($agora - $_.LastWriteTime).TotalSeconds -gt 15
    }
    if (-not $locais) { return }
    $noServidor = Listar-Remoto
    $faltam = $locais | Where-Object { -not $noServidor.ContainsKey($_.Name) -or $noServidor[$_.Name] -ne $_.Length }
    foreach ($a in $faltam) {
        try {
            Escrever-Log "Enviando: $($a.Name) ($([math]::Round($a.Length/1MB,1)) MB)"
            Enviar $a
            Escrever-Log "OK: $($a.Name)"
        } catch {
            Escrever-Log "ERRO em $($a.Name): $_ (tenta de novo na proxima volta)"
        }
    }
}

Escrever-Log "Sincronizador iniciado. Pasta: $Pasta"
do {
    try { Sincronizar } catch { Escrever-Log "Servidor inacessivel: $_" }
    if ($UmaVez) { break }
    Start-Sleep -Seconds $Intervalo
} while ($true)
