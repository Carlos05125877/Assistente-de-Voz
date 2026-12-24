# 3. Seu site grátis (Netlify)

Cada pessoa tem **o próprio site** e o próprio painel, com a própria senha: os seus dados, as suas chaves e o seu Jarvis ficam só com você.
O Netlify roda a IA, a voz, o painel e as integrações. Ele só liga quando alguém chama, por isso cabe no plano gratuito.

## 3.1 Criar o site (1 clique)
1. Crie uma conta grátis em **netlify.com** e uma em **github.com**. Dá para entrar no Netlify com o GitHub.
2. Clique no botão:

   [![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/Carlos05125877/Assistente-de-Voz)

3. O Netlify pede para conectar o GitHub e cria uma **cópia do projeto na sua conta**.
4. No campo **PANEL_PASSWORD**, crie a **senha do seu painel**. Use uma senha forte: é ela que protege o seu Jarvis.
5. Clique em **Save & Deploy** e espere 1 a 2 minutos.
6. Anote o endereço do site, por exemplo `https://meu-jarvis.netlify.app`. Para trocar o nome: **Site configuration → Change site name**.

> Esqueceu de criar a senha? Ao abrir o site aparece a página **Primeiro acesso**, que mostra onde criar.
> Sem senha o painel fica trancado.

## 3.2 Chaves de IA (grátis)
1. **Groq** (voz → texto e respostas rápidas): em **console.groq.com**, vá em **API Keys** e crie uma chave.
2. **Gemini** (a IA com ferramentas): em **aistudio.google.com**, vá em **Get API key** e crie uma chave.
3. Abra o seu site, entre com a senha e vá na aba **Sistema → Chaves de API**.
4. Cole as duas chaves e clique em **Salvar chaves**.

A chave do Groq vai sozinha para o ESP32. O cartão **Primeiros passos** da Visão geral mostra o que ainda falta.

> 🔒 Não mostre as chaves em vídeo, print ou live. Se aparecerem, apague e crie outras no site de cada uma.

## 3.3 Integrações opcionais (no painel)
- **Bíblia:** na aba **Bíblia**, cole o link de um plano do [bible.com](https://www.bible.com/pt/reading-plans) e escolha o dia. Não precisa de login no YouVersion.
- **Músicas:** servidor próprio, grátis, com as suas músicas. Veja o [guia de músicas](07-musicas.md).
- **Spotify:**
  1. Em developer.spotify.com, crie um app.
  2. Copie a *Redirect URI* que aparece na aba **Spotify** do painel e cadastre no app.
  3. No painel, cole o Client ID e o Client Secret.
  O Spotify controla o celular ou o PC, mas **não toca no Jarvis**: ele bloqueia aparelhos não oficiais.
- **Casa inteligente:**
  1. Em iot.tuya.com, crie um projeto e vincule o app SmartLife.
  2. No painel, cole o Access ID e o Secret.
  3. Cadastre os dispositivos com o nome que você vai falar.

## 3.4 Quanto gasta do plano grátis
O plano free tem **300 créditos por mês** e não cobra se passar: o site só pausa até o mês seguinte.
Pela estimativa, o uso pessoal fica entre **60 e 120 créditos por mês**.

> ⚠️ **Cada deploy de produção gasta 15 créditos.** Junte as mudanças e publique de uma vez. Acompanhe o consumo em *Usage & billing*.

## 3.5 Receber as atualizações do projeto
O botão cria uma cópia **independente**: ela não recebe as novidades que eu publicar.
Se você quer atualizar com 1 clique, crie o site assim em vez do botão:
1. No GitHub deste projeto, clique em **Fork** e crie o fork na sua conta.
2. No Netlify, vá em **Add new site → Import an existing project → GitHub** e escolha o seu fork.
3. Clique em **Deploy**. Ao abrir o site, a página **Primeiro acesso** mostra onde criar a `PANEL_PASSWORD`.

Para atualizar depois: no seu fork, clique em **Sync fork → Update branch**. O Netlify publica sozinho.
Em seguida, grave o firmware novo pela aba **Firmware** do painel.

Próximo: [4. Gravar o Jarvis →](04-firmware.md)
