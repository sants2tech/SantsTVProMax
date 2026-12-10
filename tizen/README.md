# SantsTV+ para Samsung Smart TV (Tizen)

Pacote Tizen do site **SantsTV+** — https://santstv-plus.vercel.app/ — para
instalar como app numa Samsung Smart TV. O guia de instalação completo está
em [INSTALACAO.md](INSTALACAO.md) (também em PDF: `INSTALACAO.pdf`).

## Como funciona

O pacote **não traz o site dentro**. O `index.html` abre o site ao vivo
num iframe em ecrã inteiro, com um ecrã de arranque Dark Neon e um ecrã de
erro com “Tentar novamente” se não houver internet. Assim, cada publicação
do site chega à TV sozinha, sem precisar de novo `.wgt`.

## Ficheiros

| Ficheiro | Para quê |
|---|---|
| `config.xml` | Manifesto Tizen: ID `SantsTVApp.SantsTVPlus`, versão `1.4.1`, `required_version` 6.5, ícone, privilégio de internet |
| `index.html` | Casca do app: ecrã de arranque, iframe do site ao vivo, ecrã de erro |
| `icon.png` | Ícone do lançador, 512×512 PNG, fundo `#080B16` |
| `icon-1920x1080.png` | Recurso 1920×1080 para a loja Samsung (Seller Office) |
| `logo.svg` | Fonte do ícone (glifo play do `SantsLogo.tsx` do site) |
| `build-wgt.sh` | Empacota o `.wgt` (assinado com `TIZEN_PROFILE`, ou sem assinatura) |
| `INSTALACAO.md` / `INSTALACAO.pdf` | Roteiro de instalação (2 métodos: computador e celular) |
| `SantsTVPlus-1.4.1.wgt` | Pacote gerado (sem assinatura — ver abaixo) |

## Modelos compatíveis

**TVs Samsung de 2022 em diante (Tizen 6.5, Chromium M85, ou mais recente).**
O site usa JavaScript moderno (`??`, `?.`, `??=`) que precisa de Chromium 80
ou mais recente — é o que as TVs de 2022 têm (M85). TVs de 2021 (Tizen 6.0,
M76) e anteriores não conseguem correr o site e ficam na tela preta. Ver o
ano/modelo em: TV → **Definições → Suporte → Acerca desta TV**.

## Construir o .wgt

```bash
cd tizen
./build-wgt.sh
# → SantsTVPlus-1.4.1.wgt
```

- **Sem o Tizen CLI**, o script empacota por ZIP: o `.wgt` sai **sem
  assinatura**. É o formato certo — o Apps2Samsung assina-o sozinho ao
  instalar (Método B do guia).
- **Com o Tizen CLI** e um perfil de assinatura, `TIZEN_PROFILE=Nome
  ./build-wgt.sh` empacota e assina com esse perfil (Método A do guia).

## Versão

A versão do pacote (`config.xml`, atributo `version`) acompanha a versão do
site — neste momento **1.4.1**. Quando o pacote mudar (novo ícone, novo
`index.html`, nova `required_version`), suba a versão aqui **e** no nome do
`.wgt` gerado. **Não mude o ID `SantsTVApp.SantsTVPlus`** depois de instalar
na TV: a TV recusa instalar por cima um pacote com o mesmo ID assinado por
outro certificado de autor — nesse caso é preciso desinstalar primeiro.

## O que o site já faz pela TV (alteração mínima no site, versão 1.4.1+)

- O botão **Voltar** do controlo Samsung chega como `keydown` 10009 (já era
  tratado) e como evento `tizenhwkey` (`keyName === 'back'`). O site trata
  os dois com proteção contra duplo disparo (ver `src/utils/tizenBack.ts`).
- Na Início, Voltar pergunta “Deseja fechar o app?” — na TV, o “Sim, fechar”
  sai do app pela API Tizen (`tizen.application...exit()`); no navegador
  mantém o `window.close()` de antes.
- Setas + OK já funcionavam (navegação espacial); o player abre em ecrã
  inteiro e o `Wake Lock` é ignorado em silêncio quando a TV não o tem.

## Limites honestos

- **Não testado numa TV Samsung real**: não há TV nem emulador neste
  ambiente. O pacote foi validado localmente (XML válido, `.wgt` com os
  ficheiros no topo, ícones nos tamanhos certos, site ao vivo sem
  `X-Frame-Options` — o iframe carrega).
- **Sem certificado**: o `.wgt` gerado aqui é sem assinatura. Instalar numa
  TV exige sempre assinatura Samsung — o Apps2Samsung cria-a com a sua conta
  Samsung gratuita (Método B), ou o Tizen Studio com o seu certificado
  (Método A). Ninguém pode assinar pela sua TV sem a sua conta.
- **Teclas de média** (Play/Pausa 415/19): o site não as mapeia; o player
  tem os seus próprios botões na tela. Não foi implementado
  `tizen.tvinputdevice.registerKey()` — fica para depois, se for preciso.
