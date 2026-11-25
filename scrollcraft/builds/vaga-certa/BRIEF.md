# Vaga Certa · BRIEF

Status: **parcialmente entrevistado.** As respostas marcadas `[usuário]` vêm
literalmente da conversa. As marcadas `[decisão autoral]` foram preenchidas por
mim a partir do pedido, porque não foram perguntadas, e podem ser trocadas.

## O que é

[usuário] "Precisamos criar um site para ajudar as pessoas a fazerem os curriculos delas."
Funil: Landing Page → Quiz → Resultado por IA (melhores qualidades + compatibilidade
com as vagas escolhidas + currículo em duas versões: sem foto profissional e
simples, e com foto personalizado). Prévia protegida contra download e print, com
logomarca. Liberação por R$ 13,90 (80% de desconto embutido) com bônus de 1 mês
VIP: Close Friends do @vagas.de.emprego.dourados, acesso antecipado ao grupo
secreto de vagas no WhatsApp (lançamento 2027) e análise do perfil do LinkedIn.

## As oito perguntas

1. **Vibe.** [usuário] "branding branco e azul, para passar tranquilidade e
   confiança." Estilo escolhido: "Premium calmo".
2. **A jornada, seção por seção.** [usuário] Landing com o objetivo de levar ao quiz.
   [decisão autoral] dentro da landing: reconhecer o próprio currículo, ver os
   erros, respirar, ver o antes virar depois, ver a compatibilidade, ver as duas
   versões, tirar dúvidas, decidir.
3. **Curva de energia.** [decisão autoral] calma na abertura, tensão leve nos
   erros, silêncio, pico na reescrita, calma confiante até o fim.
4. **Sentimento e o UM momento.** [usuário] "Antes e depois".
5. **O que nenhum site faz.** [decisão autoral] as linhas do currículo antigo
   atravessam o divisor e chegam reescritas do outro lado. O divisor é o revisor.
6. **Distância do premium-minimal.** [usuário] "Premium calmo".
7. **Um mundo contínuo ou cenas.** [decisão autoral] duas colunas em tensão a
   página toda (split stage). Nem mundo contínuo nem cenas soltas.
8. **Assets.** [usuário] "Currículo como cenário": sem fotos geradas, o herói é
   o próprio currículo em camadas, feito em código.

Extra [usuário]: IA via OpenRouter, gerenciada numa rota `/admin-secret`.
Gateway de pagamento fica para depois.

## Curva de sentimento

```
1  Reconhecimento  o currículo de sempre ao lado do currículo certo, os dois na mesma tela
2  Incômodo        a caneta vermelha circula os erros do lado antigo, um por um
3  Alívio quieto   duas frases curtas e muito espaço: você não precisa saber escrever
4  Encanto (PICO)  cada linha antiga atravessa o divisor e chega reescrita do outro lado
5  Confiança       os medidores de compatibilidade sobem do lado certo, o lado antigo só chuta
6  Escolha         as duas versões aparecem, sem foto e com foto
7  Segurança       dúvidas à esquerda, respostas à direita, sem letra miúda
8  Decisão         o divisor corre até a borda, o lado Vaga Certa ocupa tudo, um botão
```

## O pico

> "eu rolei e as linhas do meu currículo velho iam passando pelo meio da tela e
> saíam do outro lado escritas direito"

Vive no ato 4. Recebe o maior span da página (3.6 viewports) e é precedido pelo
ato 3, que é silêncio autoral (pouco texto, nenhum movimento além da entrada).

## Frase para contar a alguém

> É o site em que você vê o seu currículo de sempre passar pelo meio da tela e
> sair do outro lado reescrito.

## Silêncio autoral

O ato 3 é curto e quase vazio de propósito. Não é dead scroll.

## Honestidade

- Sem números inventados. Os percentuais da landing são de um **perfil fictício
  rotulado como exemplo**. Preço, desconto e bônus VIP só aparecem depois do quiz, na página de resultado (pedido do usuário em 2026-11-24).
- A IA não pode inventar empresas, datas, cursos ou resultados.
- A proteção da prévia é dissuasão (marca d'água, dados de contato mascarados,
  bloqueio de clique direito, impressão e atalhos). Nenhum site consegue impedir
  100% uma foto de tela; por isso a marca d'água e o contato mascarado tornam a
  prévia inútil para envio.

## Verificação de sentimento (feita após o build)

Sentido ao rolar a frio, ato por ato: reconhecimento, incômodo, calma, encanto,
confiança, escolha, segurança, decisão. Bate com a curva pretendida.

Diferença encontrada: os atos 5 (compatibilidade) e 6 (duas versões) são
parecidos na forma (cartões à direita, lista apagada à esquerda) e soam como
"vitrine" um seguido do outro. Não cortei nenhum, porque os dois respondem a
perguntas que o visitante tem antes de pagar. Se a página precisar encurtar,
este é o primeiro corte.

O pico é a maior mudança visual e o maior span (3.6). O fim resolve: o divisor
corre até a borda e a tela final fica parada com CTA, preço e rodapé.
