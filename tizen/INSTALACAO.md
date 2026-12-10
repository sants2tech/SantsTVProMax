# SantsTV+ na Samsung Smart TV — Roteiro de instalação

> **O que isto instala:** o SantsTV+ como aplicativo na sua Samsung Smart TV
> (o mesmo site https://santstv-plus.vercel.app/, sempre atualizado).
> Não é a loja da Samsung — é instalação manual (“sideload”) pelo Modo
> Desenvolvedor da TV. Escolha **um** dos dois métodos:
>
> - **Método A — Computador + Tizen Studio:** o caminho oficial da Samsung.
>   Precisa de um computador (Windows, Mac ou Linux).
> - **Método B — Celular + Apps2Samsung:** o caminho mais simples. Precisa
>   só de um celular Android e do arquivo `.wgt`. **Recomendado se você não
>   tem computador.**
>
> Nos dois métodos, o aplicativo abre o site ao vivo — depois de instalado,
> as novidades do site chegam sozinhas na TV, sem reinstalar nada.

---

## 0. Antes de começar — o que você precisa

| Item | Detalhe |
|---|---|
| TV Samsung | **Modelo de 2022 em diante** (Tizen 6.5 ou mais recente). TVs de 2021 e anteriores não abrem o site (tela preta). Veja o ano em: TV → **Definições → Suporte → Acerca desta TV** (o “Ano do modelo”). |
| Conta Samsung | Gratuita. Crie em https://account.samsung.com se ainda não tiver. Usada **uma vez** para assinar o aplicativo. |
| Wi-Fi | A TV e o celular (ou computador) **na mesma rede Wi-Fi**. |
| Arquivo do app | `SantsTVPlus-1.4.1.wgt` (pasta `tizen/` deste projeto). |
| Método A | Computador com Windows, macOS ou Linux + Tizen Studio instalado. |
| Método B | Celular **Android** com o aplicativo **Apps2Samsung** instalado. |

> **O que não dá para fazer por você:** criar a sua conta Samsung, ligar o
> Modo Desenvolvedor na sua TV e assinar o aplicativo — essas três coisas
> usam a sua conta e a sua TV, e só você pode fazê-las. O guia abaixo mostra
> cada passo.

---

## 1. Ligar o Modo Desenvolvedor na TV (vale para os dois métodos)

Faça isto primeiro, com o controle remoto da TV:

1. Na TV, abra **Apps** (o ícone da tela inicial).
2. Digite **1 2 3 4 5**:
   - Controle com números: digite direto.
   - Controle sem números (a maioria dos modelos 2021+): aperte o botão
     **123** (ou os quatro pontos coloridos) para abrir o teclado numérico
     na tela e digite 12345.
   - Em TVs 2022+: se nada acontecer, vá em **Apps → Definições de Apps**
     (ícone de engrenagem embaixo) e digite 12345 lá.
3. Na janela que abrir, ligue **Developer mode** (Modo Desenvolvedor).
4. Em **Host PC IP**, digite o endereço IP local do aparelho que vai
   instalar o app:
   - **Método A:** o IP do computador.
   - **Método B:** o IP do celular.
   - Para descobrir o IP do celular Android: **Definições → Wi-Fi → toque
     na sua rede → Endereço IP** (o caminho varia um pouco conforme o
     celular; é um número tipo `192.168.1.50`).
   - Para descobrir o IP do computador: Windows: `ipconfig` no Prompt de
     Comando; Mac/Linux: `ifconfig` ou `ip a` no terminal.
5. Confirme com **OK** e **reinicie a TV**: segure o botão **Power** do
   controle até a TV desligar e ligar de novo (aparece o logo Samsung).
   Em alguns modelos, tire a TV da tomada por 10–15 segundos.
6. Depois de reiniciar, anote o **IP da TV**: TV → **Definições → Geral →
   Rede → Estado da rede → Endereço IP**. Vai precisar dele nos dois
   métodos.

> **Importante:** deixe o Modo Desenvolvedor **ligado para sempre**. Se você
> desligá-lo, o SantsTV+ pode sumir da TV e será preciso instalar de novo.

---

## Método A — Computador + Tizen Studio (oficial Samsung)

### A.1 Instalar o Tizen Studio

1. Baixe o **Tizen Studio** em https://developer.samsung.com/smarttv
   (procure “Tizen Studio” / “Setting up SDK”) e instale no computador.
   Precisa de Java — o instalador avisa se faltar.
2. Abra o **Tizen Studio** e, no **Package Manager**, instale:
   - **TV Extension** (o pacote de TV — sem ele não há emulador nem
     certificado de TV);
   - **Certificate Extension** (para criar o certificado Samsung).
3. Reinicie o Tizen Studio depois de instalar as extensões.

### A.2 Criar o certificado Samsung (autor + distribuidor)

O certificado é o que permite instalar o app na sua TV. É feito uma vez
e vale para os próximos installs também.

1. No Tizen Studio, abra **Tools → Certificate Manager**.
2. Clique em **+** (novo certificado) e escolha **Samsung**.
3. **Author certificate (certificado de autor):** crie um novo (nome, senha
   — anote a senha). É o seu certificado, vale para todos os seus apps.
4. **Distributor certificate (certificado de distribuidor):** crie um novo.
   Ele é preso à sua TV: na hora de criar, o assistente pede o **DUID**
   da TV (o código único da TV). Para descobrir o DUID:
   - Conecte a TV primeiro no Device Manager (passo A.3) — o DUID aparece
     lá, na lista de aparelhos;
   - ou, no Certificate Manager, use a opção de buscar o DUID pela rede.
   Se tiver mais de uma TV, repita para cada uma (um distribuidor por TV).
5. Guarde a senha do certificado. Sem ela você não assina as próximas
   versões.

### A.3 Conectar a TV no Device Manager

1. No Tizen Studio, abra **Tools → Device Manager**.
2. Clique em **Remote Device Manager** (ou no **+** de adicionar aparelho).
3. Digite o **IP da TV** (anotado no passo 1.6) e confirme.
4. A TV aparece na lista. Clique em **Connect** (o botão de ligar).
   Se não conectar: confira se a TV e o computador estão na mesma Wi-Fi,
   se o Modo Desenvolvedor está ligado e se o Host PC IP é o IP deste
   computador; reinicie a TV e tente de novo.
5. O **DUID** da TV aparece na lista do Device Manager — anote-o se ainda
   não criou o certificado distribuidor (passo A.2.4).

### A.4 Abrir o projeto e instalar

1. No Tizen Studio: **File → Import → Tizen → Tizen Project** e escolha a
   pasta `tizen/` deste projeto (a que tem o `config.xml`).
2. Com o projeto aberto, clique com o botão direito no projeto →
   **Build Signed Package** (ou **Package**) e escolha o perfil de
   certificado criado no passo A.2. Isso gera o arquivo
   `SantsTVPlus-1.4.1.wgt` (se já existir um, ele é substituído).
   - Sem perfil de certificado, o pacote sai sem assinatura e **não
     instala**. Use o perfil Samsung criado no passo A.2.
3. Com a TV conectada no Device Manager, clique com o botão direito no
   projeto → **Run As → Tizen Web Application** (instala e abre o app na
   TV), **ou** instale pelo terminal:
   ```bash
   sdb connect <IP-da-TV>
   tizen install -n SantsTVPlus-1.4.1.wgt -t <nome-do-aparelho>
   ```
   (`<nome-do-aparelho>` é o nome que aparece no Device Manager.)
4. Na TV, abra **Apps** — o **SantsTV+** aparece na lista. Abra e use com
   o controle remoto (setas + OK + Voltar).

---

## Método B — Celular Android + Apps2Samsung (recomendado)

O **Apps2Samsung** é um aplicativo gratuito e de código aberto que instala
apps Tizen na TV pelo celular — sem Tizen Studio e sem computador. Ele
encontra a TV, **cria o certificado de assinatura sozinho** (com a sua conta
Samsung) e instala o `.wgt`.

### B.1 Instalar o Apps2Samsung no celular

1. No celular Android, baixe o **Apps2Samsung**:
   - Em https://github.com/Apps2Samsung/Apps2Samsung/releases — baixe o
     arquivo que termina em `-android.apk`; **ou**
   - No F-Droid / Obtainium: adicione o repositório
     `https://apps2samsung.com/fdroid/repo`.
   - Ele **não está na Google Play**: o Chrome vai avisar “Arquivo pode ser
     perigoso” — toque em **Baixar assim mesmo** e depois em **Abrir**.
     Se o celular disser que não pode instalar apps desconhecidos desta
     fonte: **Definições → Permitir desta fonte** → volte → **Instalar**.
2. Deixe o celular **na mesma Wi-Fi da TV**.

### B.2 Passar o arquivo .wgt para o celular

- Envie o arquivo `SantsTVPlus-1.4.1.wgt` (pasta `tizen/`) para o celular:
  WhatsApp para você mesmo, e-mail, Google Drive, cabo USB ou Bluetooth.
  Ele tem que estar salvo no celular, num lugar que você ache depois
  (pasta **Downloads**, por exemplo).

### B.3 Instalar na TV

1. Confira que a TV está com o **Modo Desenvolvedor ligado** e o **Host PC
   IP com o IP do celular** (passo 1) — e que a TV foi reiniciada depois.
2. Abra o **Apps2Samsung** no celular.
3. Toque em **Scan for TVs** (procurar TVs) ou digite o **IP da TV**
   (anotado no passo 1.6). Toque na sua TV quando ela aparecer.
   - Se a TV não aparecer: confira a Wi-Fi (mesma rede), o Modo
     Desenvolvedor ligado, o Host PC IP certo e reinicie a TV.
4. Toque na caixa do aplicativo e role até o fim da lista: escolha
   **📁 Custom WGT / TPK…** (o nome pode variar um pouco conforme a
   versão: “Custom WGT”, “Custom WGT File” ou “Pacote personalizado”).
5. Escolha o arquivo **`SantsTVPlus-1.4.1.wgt`** no celular. Vai aparecer
   algo como “Custom package ready” (pacote personalizado pronto).
6. Toque em **Download & Install** (Baixar e Instalar).
7. **Na primeira instalação**, vai abrir uma página da **conta Samsung**:
   entre com a sua conta Samsung (ou **Entrar com o Google**). É assim que
   o Apps2Samsung cria o certificado que assina o app para a sua TV.
   A página pode demorar alguns minutos — espere sem fechar. Depois da
   primeira vez, ele reutiliza o certificado e não pede login de novo.
   - O `.wgt` **não precisa vir assinado**: o Apps2Samsung assina-o
     sozinho na hora de instalar, para a sua TV.
8. Quando terminar, na TV abra **Apps** — o **SantsTV+** aparece na lista.
   Abra e use com o controle remoto.

### B.4 Depois de instalar (recomendado)

1. Na TV, abra **Apps**, digite **12345** de novo e troque o **Host PC IP**
   para **`127.0.0.1`** (é o “IP da própria TV”). Confirme e reinicie a TV.
   Isto mantém o Modo Desenvolvedor ligado sem precisar do celular — é o
   que vários guias recomendam para o app não sumir.
   - Se o seu menu mostrar o endereço ao contrário (em TVs com idioma
     árabe, por exemplo), digite `1.0.0.127`.
2. Pronto. O app fica na TV e abre o site ao vivo sempre que você abrir.

---

## 2. Como usar na TV

- **Setas do controle:** navegam (cima/baixo/esquerda/direita).
- **OK / Enter:** abre o item focado.
- **Voltar (Return):** fecha a grade de canais, depois o player, depois a
  tela de detalhes; na tela inicial pergunta **“Deseja fechar o app?”** —
  **Sim** fecha o app na TV.
- **Play/Pausa, avançar/voltar:** use os botões do player na tela (as
  teclas de mídia do controle não estão mapeadas nesta versão).
- **Sair do app:** Voltar até a tela inicial → **Sim, fechar**. Para abrir
  de novo: **Apps → SantsTV+**.

## 3. Atualizações — como funcionam

- **Novidades do site (canais, filmes, séries, futebol): chegam sozinhas.**
  O app abre o site ao vivo, então não precisa reinstalar para atualizar
  o conteúdo.
- **Novo `.wgt` só é preciso se o pacote mudar** (novo ícone, novo ecrã de
  arranque ou nova versão mínima de Tizen). Nesse caso, repita a
  instalação (Método A ou B) com o novo arquivo — as suas listas,
  favoritos e progresso ficam guardados no site, não no pacote.
- **Se trocar de celular/computador para instalar:** o certificado de autor
  muda e a TV recusa instalar por cima. Desinstale o SantsTV+ na TV
  (**Apps → engrenagem → SantsTV+ → Excluir**) e instale de novo.

## 4. Resolução de problemas

| Problema | O que fazer |
|---|---|
| A TV não aparece no Apps2Samsung / Device Manager | Confira: mesma Wi-Fi nos dois aparelhos; Modo Desenvolvedor **ligado**; Host PC IP é o IP do celular/computador; TV reiniciada depois de ligar o modo. Digite o IP da TV manualmente. |
| “Modo Desenvolvedor desligado” / “Host PC IP errado” | O Apps2Samsung diz o que está errado. Corrija na TV (passo 1) e reinicie a TV. |
| Erro de certificado / assinatura ao instalar | Desinstale o SantsTV+ na TV (**Apps → engrenagem → SantsTV+ → Excluir**) e instale de novo com o mesmo aparelho/conta. Não dá para instalar por cima um app assinado por outro certificado. |
| A página da conta Samsung não abre ou demora | Espere — a primeira instalação pode levar alguns minutos. Não feche a página. Confira a internet do celular. Se fechar sem querer, recomece do passo B.3.6. |
| App instalado mas não aparece | Procure em **Apps** (role até o fim). Reinicie a TV (segure Power até o logo Samsung). |
| App abre e fica na tela preta / “A carregar…” sem fim | 1) Confira a internet da TV (**Definições → Geral → Rede → Estado da rede**). 2) Confira o ano do modelo: TVs de **2021 e anteriores não abrem o site** (o navegador delas é velho demais para o JavaScript do site). 3) Toque em **Tentar novamente** no ecrã de erro. |
| App sumiu da TV | O Modo Desenvolvedor foi desligado. Ligue-o de novo (passo 1) e reinstale o app. |
| O botão Voltar não faz nada | Saia do app e abra de novo. Se continuar, confira se o app está atualizado (o suporte ao Voltar da Samsung entrou na versão 1.4.1 do site). |
| Vídeo sem imagem ou som | É o mesmo comportamento do site no navegador — veja o roteiro do site. Canais com fonte única morta e filmes com áudio AC-3 (só em inglês) têm esses limites no site também. |
| `tizen install` diz “device not found” | Rode `sdb connect <IP-da-TV>` de novo e confira o nome do aparelho no Device Manager (`sdb devices`). |

## 5. O que NÃO foi verificado (honestidade)

- **Não testei numa TV Samsung real** — não há TV nem emulador neste
  ambiente. O pacote foi validado localmente: `config.xml` válido, `.wgt`
  com os arquivos no topo, ícones nos tamanhos certos, e o site ao vivo não
  bloqueia iframe (não envia `X-Frame-Options`).
- **Os nomes exatos dos botões e menus do Apps2Samsung** podem variar um
  pouco conforme a versão do aplicativo (“Custom WGT / TPK”, “Download &
  Install”). Os passos acima seguem a documentação e os guias atuais do
  projeto (github.com/Apps2Samsung/Apps2Samsung).
- **O login Samsung no celular** abre na página da Samsung (navegador do
  celular) — não confirmei se abre dentro do Apps2Samsung ou no navegador.
- **TVs de 2024/2025 (Tizen 8.0/9.0):** os guias consultados dizem que o
  método do celular funciona nelas, mas não confirmei o comportamento do
  login Samsung nessas versões.
- Este roteiro cobre **instalação manual** (sideload). Publicar o app na
  **loja da Samsung** (Seller Office) é outro processo — precisa de conta
  de vendedor, imagens da loja, capturas de tela e revisão da Samsung — e
  não está coberto aqui.

---

*SantsTV+ — versão do pacote 1.4.1 · site https://santstv-plus.vercel.app/ ·
ID do app `SantsTVApp.SantsTVPlus` · TVs Samsung 2022+ (Tizen 6.5+)*
