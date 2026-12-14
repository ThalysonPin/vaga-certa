# Arquitetura da Vaga Certa

## Visão geral

```mermaid
flowchart TB
  subgraph Navegador
    LP[index.html<br/>sem JS próprio]
    QZ[quiz.js]
    RS[resultado.js]
  end
  subgraph "server.js (Node http)"
    RT[Rotas + limites por IP]
    LPR[landingHtml: cidade, resultados, blocos do painel]
    AI[lib/ai.js]
    IM[lib/importar.js]
    SC[lib/score.js]
    PDF[lib/pdf.js]
    AS[lib/asaas.js]
    GEO[lib/geo.js]
  end
  DATA[(DATA_DIR<br/>results/*.json<br/>config.json<br/>parceiros.json)]
  OR[OpenRouter]
  ANT[Anthropic<br/>API do Claude]
  ASAAS[Asaas Pix]
  ABACATE[AbacatePay Pix]

  LP --> LPR --> GEO
  QZ -->|POST /api/analisar| RT
  QZ -->|POST /api/importar| RT --> IM
  RT --> AI --> OR
  AI --> ANT
  RT --> SC
  RT --> DATA
  RS -->|POST /api/checkout| AS --> ASAAS
  RS -->|POST /api/checkout| AB[lib/abacatepay.js] --> ABACATE
  ASAAS -->|webhook| RT
  ABACATE -->|webhook| RT
  RS -->|PDFs depois do Pix| PDF
```

## Decisões

### Sem framework e sem banco
O volume esperado é de centenas de pedidos por mês. Um arquivo JSON por pedido em um volume Docker é suficiente, fácil de inspecionar e de fazer backup, e elimina migrações. As rotas cabem em um único `server.js` com `if (m === 'GET' && p === '/...')`, sem camada extra.

### Página inicial renderizada no servidor
`landingHtml(req)` troca marcadores no HTML estático:

| Marcador | Conteúdo |
|---|---|
| `{{CIDADE_EM}}`, `{{CIDADE_DE}}` | cidade do visitante, ou "na sua cidade" |
| `<!--RESULTADO-->…<!--/RESULTADO-->` | frase de resultados do painel; some se estiver vazia |
| `<!--IMPORTAR-->`, `<!--SEMIMPORTAR-->` | botão "Enviar currículo" ligado ou desligado no painel |
| `{{SCANNER}}` | vitrine de currículos antes e depois, gerada em `lib/lp.js` |

Assim a página chega pronta, sem piscar e sem JavaScript, o que ajuda em celulares com internet lenta.

### Cidade por IP
- `scripts/geo-br.mjs` lê os CSVs do DB-IP Lite, filtra o Brasil, troca o nome do estado pela sigla, junta faixas vizinhas da mesma cidade e grava:
  - cabeçalho com 3 × `uint32` (tamanho dos nomes, linhas IPv4, linhas IPv6);
  - lista de cidades em JSON;
  - IPv4 em linhas de 10 bytes (início, fim, cidade);
  - IPv6 em linhas de 18 bytes (64 bits altos do início e do fim, cidade).
- `lib/geo.js` carrega o arquivo na primeira consulta e faz busca binária.
- Precisão: boa em banda larga fixa; em redes móveis o IP costuma apontar para a capital. Por isso a cidade é só sugestão, a pessoa confirma no quiz e o valor digitado vai para o cookie `vc_cidade`, que tem prioridade.

### IA
- Modelo padrão configurável no painel; a chamada pede JSON e o resultado é validado e completado antes de salvar (nenhuma seção do currículo fica vazia).
- Provedor do texto escolhido no painel: `callIA` manda para a OpenRouter (`callOpenRouter`) ou para a API do Claude pelo SDK oficial (`callAnthropic`, que converte as mensagens, põe o prompt do sistema em cache e usa o fallback automático de recusa nos modelos que têm). A foto profissional vai sempre pela OpenRouter, porque a API do Claude não gera imagens. Chave da Anthropic recusada (401, 402, 403) também fica pausada por uma hora.
- Rodízio de chaves: `callOpenRouter` percorre as chaves configuradas; 401, 402 ou 403 pausa a chave por uma hora e tenta a próxima na mesma requisição.
- Reserva: se a IA falha, `localResult` monta o currículo e a análise a partir das respostas do quiz e do catálogo de vagas (`public/js/vagas.js`, compartilhado entre navegador e servidor).
- O envio de currículo existente depende da IA; com todas as chaves sem crédito o botão "Enviar currículo" some da página até uma chave nova ser adicionada.

### Pagamento
- O painel escolhe o gateway das cobranças novas: **AbacatePay** (principal) ou **Asaas**. Só dá para escolher um gateway que já tem chave salva.
- Cada cobrança guarda `gateway`; consultas e webhooks usam o gateway da cobrança, não o do painel. Trocar de gateway não perde quem já gerou um Pix.
- AbacatePay (API v2, checkout transparente): Pix sem dados do cliente (não pede CPF), valor em centavos, `externalId` igual ao código do pedido (`<id>.up` na oferta extra) e `metadata` com o pedido. O webhook `transparent.completed` é aceito só com o secret (cabeçalho `X-Webhook-Secret` ou `?webhookSecret=`) e o status é conferido em `/transparents/check` antes de liberar.
- Asaas (API v3): cliente pelo CPF, `externalReference` igual ao código do pedido e webhook com token.
- Reserva sem webhook: consulta ao gateway no máximo a cada 4 s enquanto a página do resultado está aberta.
- Estorno ou disputa (REFUNDED, UNDER_DISPUTE na AbacatePay; REFUNDED e chargeback no Asaas) bloqueia os downloads de novo.
- Modo "Teste" no painel libera sem cobrar, para validar o funil.

### Parceiros e UTM
- `?utm_source=` em qualquer página grava o cookie `vc_utm` (30 dias, último link vale) e conta uma visita por pessoa, dia e link em `utm-visitas.json`. Robôs de prévia de link não contam nem ganham cookie.
- O pedido criado no quiz ou no envio de currículo guarda `utm`. Ao salvar um pedido, o índice de conversões em memória é atualizado; na partida, ele é montado lendo `results/`.
- Conversão: compra principal ou oferta extra paga pela AbacatePay ou pelo Asaas em produção (sandbox só conta com `PARCEIROS_CONTAR_SANDBOX=1`, usado nos testes), mais os lançamentos manuais do superadmin. Estorno fica na lista como "estornado", sem comissão.
- `parceiros.json` guarda parceiros (senha com scrypt), lançamentos manuais, repasses e o segredo que assina a sessão do parceiro. Trocar a senha ou bloquear o parceiro derruba as sessões abertas.
- O relatório do parceiro é filtrado no servidor pelos `utm_source` dele e não leva código do pedido, dados do cliente nem observações internas.

### Recuperação pelo WhatsApp
- `lib/recuperacao.js` manda até 2 mensagens pela Evolution API (`POST /message/sendText/<instância>`, header `apikey`) para quem gerou o resultado e não pagou: a 1ª X minutos depois (texto "resultado" ou "pix", se já gerou o Pix) e um lembrete Y horas depois.
- Só pedidos com `contatoWhats: true` (marcado em todo pedido com WhatsApp; "Parar avisos" no painel desliga), criados depois de ligar (`recuperacao.desde`), dentro do horário escolhido (fuso de MS) e com no máximo 3 dias.
- Antes de cada envio o pedido é lido de novo: pagou, não envia. Uma mensagem por minuto, uma por vez. Falha de envio tenta até 3 vezes.
- O registro dos envios fica em `recuperacao.json` (separado dos pedidos, para não disputar escrita com o webhook de pagamento).
- Configuração no painel (`/admin-secret/api/recuperacao`): endereço, instância, chave, tempos, horário, textos, teste de conexão e mensagem de teste.

### Oferta por tempo limitado
- Sem data de fim (`ofertaFim` vazio), a oferta diz que o desconto "acaba em breve". Com data, vale até o fim desse dia (fuso de MS) e depois a página cobra o preço de comparação. O valor fica travado no Pix já gerado.

### Envio de arquivo grande
- Currículo acima de ~1 MB (até 5 MB) sobe antes em pedaços de 1,4 MB para `/api/arquivo`, porque o proxy aceita no máximo 2 MB por requisição. O `/api/importar` recebe só o código (`arquivoToken`); o arquivo temporário em `uploads/` é apagado depois de lido ou em 1 hora.

### Privacidade
- Contato mascarado na prévia, foto e PDFs só depois do pagamento.
- Campos sensíveis marcados com `data-clarity-mask` para a gravação de sessões não capturar dados pessoais.
- A cidade por IP é resolvida dentro do servidor; nenhum IP é enviado a terceiros.
- Política de privacidade em `/privacidade` (`public/privacidade.html`), com controladora, operadores, bases legais, prazos, direitos e cookies. Link no rodapé e nas autorizações do quiz e do envio.
- Aviso de cookies (`public/js/consent.js`): o Microsoft Clarity só carrega depois de "Aceitar"; a escolha fica em `localStorage.vc_cookies`. Qualquer elemento com `data-cookies` reabre o aviso.
- Pedido de exclusão: botão "Apagar dados" no painel (`POST /admin-secret/api/resultados/:id/apagar`). Pedido sem pagamento some por inteiro (com a foto da IA); pedido pago vira só o registro da venda (`apagado: true`, pagamento, cobrança e UTM), que continua contando para parceiros e deixa de abrir no site.
- "Parar avisos" (`.../sem-whats`) tira a autorização de WhatsApp do pedido.
- Prazo de guarda: pedidos sem pagamento são apagados depois de `retencaoDias` (padrão 90, editável no painel), conferido na partida e a cada 6 horas (`POST /admin-secret/api/privacidade/limpar` roda na hora). Se mudar o prazo, atualize o item 5 da política.

## Testes

Servidores falsos em `scrollcraft/builds/vaga-certa/fixtures/`:
- `mock-openrouter.mjs` (porta 4700): responde a importação, simula falta de crédito e devolve saldo em `/key`. Também simula a API da Anthropic em `/v1/messages`.
- `mock-asaas.mjs` (porta 4600): cria clientes e cobranças Pix e permite marcar como pagas.
- `mock-abacatepay.mjs` (porta 4800): cria e consulta Pix, reaproveita o Pix pendente do mesmo `externalId`, recusa chave inválida e permite marcar como pago ou estornado.

As suítes sobem um Chrome real pelo `playwright-core`, percorrem o funil em 375, 390 e 1280 px e checam rolagem lateral, erros de console, textos e arquivos baixados.

## Painel (`/admin-secret`)

- Organizado em abas: Resultados (resumo e lista paginada, 50 por página, com filtro "Só pagos" e a origem UTM de cada pedido), Pagamento e oferta (modo, preço, oferta por tempo, e-books, AbacatePay, Asaas), Parceiros, Recuperação, IA e Site.
- A aba aberta fica no endereço (`#pagamento`, `#parceiros`...) e é lembrada no navegador (`localStorage vc_admin_aba`). A barra de abas fica presa no topo ao rolar e aceita as setas do teclado. A aba Recuperação mostra uma bolinha verde quando a recuperação está ligada.
