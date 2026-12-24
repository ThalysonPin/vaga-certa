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
- As regras valem por pessoa: resultados com o mesmo e-mail ou o mesmo WhatsApp (normalizados) são da mesma pessoa. Se ela comprou um deles na janela de 3 dias, os outros não geram aviso; "Parar avisos" em um deles também vale para todos. Sem compra, sai uma sequência só, a do resultado mais recente (no modo só Pix, o mais recente com Pix pendente), e o que ela já recebeu por outro resultado conta. O "Aguardando" do painel é essa mesma fila. Na memória ficam só códigos embaralhados do e-mail e do WhatsApp.
- Antes de cada envio o pedido é lido de novo: pagou, não envia. Uma mensagem por minuto, uma por vez. Falha de envio tenta até 3 vezes.
- O registro dos envios fica em `recuperacao.json` (separado dos pedidos, para não disputar escrita com o webhook de pagamento).
- Configuração no painel (`/admin-secret/api/recuperacao`): endereço, instância, chave, tempos, horário, textos, teste de conexão e mensagem de teste.

### Oferta por tempo limitado
- Sem data de fim (`ofertaFim` vazio), a oferta diz que o desconto "acaba em breve". Com data, vale até o fim desse dia (fuso de MS) e depois a página cobra o preço de comparação. O valor fica travado no Pix já gerado.
- `ofertaNome` dá nome à promoção (oferta e aviso de saída; a página inicial não mostra). `precoAntigo` (`{ ate, por, de }`) mantém o preço de quem gerou o resultado antes de `ate`: `oferta(r)` com o pedido respeita isso, `oferta()` é a oferta de quem chega agora. Com `ofertaManter`, o preço com desconto continua depois de `ofertaFim` (sai só o nome), e as páginas dizem "preço garantido até".
- Virada de Natal (`NATAL` em `server.js`): na primeira vez que sobe com R$ 16,90/R$ 91,00 salvos, troca para R$ 19,89 com o nome "Promoção de Natal" até 26/12/2026, liga `ofertaManter` e grava `precoAntigo`. Não repete.

### Envio de arquivo grande
- Currículo acima de ~1 MB (até 5 MB) sobe antes em pedaços de 1,4 MB para `/api/arquivo`, porque o proxy aceita no máximo 2 MB por requisição. O `/api/importar` recebe só o código (`arquivoToken`); o arquivo temporário em `uploads/` é apagado depois de lido ou em 1 hora.

### Privacidade
- Contato mascarado na prévia, foto e PDFs só depois do pagamento.
- Campos sensíveis marcados com `data-clarity-mask` para a gravação de sessões não capturar dados pessoais.
- A cidade por IP é resolvida dentro do servidor; nenhum IP é enviado a terceiros.
- Política de privacidade em `/privacidade` (`public/privacidade.html`), com controladora, operadores, bases legais, prazos, direitos e cookies. Link no rodapé e nas autorizações do quiz e do envio.
- Sem aviso de cookies: o Microsoft Clarity e o Pixel da Meta carregam em toda visita (`public/js/consent.js`). O botão com `data-cookies` na política desliga os dois naquele navegador (`localStorage.vc_cookies = 'nao'`), e quem recusou no aviso antigo continua de fora.
- Pedido de exclusão: botão "Apagar dados" no painel (`POST /admin-secret/api/resultados/:id/apagar`). Pedido sem pagamento some por inteiro (com a foto da IA); pedido pago vira só o registro da venda (`apagado: true`, pagamento, cobrança e UTM), que continua contando para parceiros e deixa de abrir no site.
- "Parar avisos" (`.../sem-whats`) tira a autorização de WhatsApp do pedido e descadastra o e-mail.
- Prazo de guarda: pedidos sem pagamento são apagados depois de `retencaoDias` (padrão 90, editável no painel), conferido na partida e a cada 6 horas (`POST /admin-secret/api/privacidade/limpar` roda na hora). Se mudar o prazo, atualize o item 5 da política.

## Testes

Servidores falsos em `scrollcraft/builds/vaga-certa/fixtures/`:
- `mock-openrouter.mjs` (porta 4700): responde a importação, simula falta de crédito e devolve saldo em `/key`. Também simula a API da Anthropic em `/v1/messages`.
- `mock-asaas.mjs` (porta 4600): cria clientes e cobranças Pix e permite marcar como pagas.
- `mock-abacatepay.mjs` (porta 4800): cria e consulta Pix, reaproveita o Pix pendente do mesmo `externalId`, recusa chave inválida e permite marcar como pago ou estornado.

As suítes sobem um Chrome real pelo `playwright-core`, percorrem o funil em 375, 390 e 1280 px e checam rolagem lateral, erros de console, textos e arquivos baixados.

## Painel (`/admin-secret`)

- Organizado em abas: Resultados (resumo e lista paginada, 50 por página, com busca, filtros por situação e por data do resultado ou da compra no horário de Campo Grande, o LinkedIn de quem comprou e a origem UTM de cada pedido), Pagamento e oferta (modo, preço, oferta por tempo, e-books, AbacatePay, Asaas), Parceiros, Recuperação (WhatsApp e e-mail), E-mail marketing, IA e Site.
- A aba aberta fica no endereço (`#pagamento`, `#parceiros`...) e é lembrada no navegador (`localStorage vc_admin_aba`). A barra de abas fica presa no topo ao rolar e aceita as setas do teclado. A aba Recuperação mostra uma bolinha verde quando alguma recuperação está ligada; a E-mail marketing, quando há campanha saindo.

## Meta: Pixel e API de Conversões (`lib/meta.js`, `public/js/consent.js`)

- Ligado por `META_PIXEL_ID` e `META_CAPI_ACCESS_TOKEN`. Vale para toda visita, menos para quem desligou na política (cookie `vc_mkt=0` avisa o servidor) e para o pedido de menor de 18 anos.
- Eventos: PageView, Lead (resultado gerado), ViewContent (resultado aberto), InitiateCheckout (tocou em pagar) e Purchase (Pix confirmado no gateway; os e-books são outra compra). Pixel e API usam o mesmo `event_id`.
- PageView, Lead, ViewContent e InitiateCheckout: o navegador manda pelo Pixel e chama `/api/meta`, que repete pela API. Purchase: sai do servidor em `writeResult`, mesmo com a página fechada, com os dados guardados em `r.mkt` no checkout.
- O código do pedido abre o currículo, então nunca vai para a Meta: `/resultado` não carrega o `fbevents.js`, manda o evento por imagem com o endereço limpo e usa `Referrer-Policy: strict-origin`. O `event_id` usa um hash do código.
- Pedido de menor de 18 anos não gera evento. Venda em sandbox também não.

## E-mail (`lib/email.js`)

- Envio por SMTP com `nodemailer`, para qualquer provedor (`config.email`). TLS é obrigatório fora do localhost. Se o servidor mudar sem uma senha nova, a senha antiga é apagada.
- Textos da recuperação por e-mail: `{vagas}` usa só nomes da lista do site (cargo digitado não entra) e `{botao}` marca o lugar do botão. `{promo}` e `{prazo}` vêm de `oferta(r)`: somem quando a promoção acaba e para quem tem outro preço. `textosAtuais` troca os textos padrão antigos pelos novos quando o servidor sobe; texto escrito no painel não muda.
- Recuperação por e-mail: `lib/recuperacao.js` tem as regras e a conferência no gateway; `lib/email.js` entrega o canal (quem pode receber e como enviar). Configuração em `config.recuperacaoEmail`, registro em `DATA/recuperacao-email.json`.
- Campanhas: públicos todos, compraram e não compraram, uma vez por pessoa. `DATA/email.json` guarda os ids dos pedidos, nunca os endereços; o e-mail é lido na hora do envio, então exclusão e descadastro valem para campanhas em andamento.
- Um e-mail por vez, no ritmo por minuto e no limite em 24 h (que também conta a recuperação). Falha de senha, conexão ou remetente, ou 5 endereços recusados em seguida, pausa a campanha com o motivo. Se o servidor reiniciar durante um envio, aquele e-mail vira falha e não é repetido.
- Entrega do link: `liberar()` (webhook, consulta, modo teste) e a liberação no painel chamam `correio.entregar(id)`, depois que o pedido pago está gravado. A fila fica em `email.json` (só ids), tenta de novo em 1, 5, 30 e 120 min e não conta no limite de 24 h. O destino é `r.entregaPara` (escrito na tela do Pix ou de quem pagou; não entra no currículo nem em outros envios) ou o e-mail do currículo. O WhatsApp da própria pessoa não vai para a página: `GET /resultado/:id/whatsapp` redireciona para o `wa.me`.
- Descadastro em `/sair-email?t=`: o código é um HMAC do endereço, assinado com o segredo de `email.json`. Abrir o link só pergunta; o POST (botão da página ou "Cancelar inscrição" do Gmail) descadastra. **Não apague `email.json`:** sem ele, quem saiu voltaria a receber.

## Volta ao resultado (`public/js/volta.js`)

- O quiz e o envio guardam o código do último resultado no navegador (`localStorage vc_last_result`). Na página inicial, em `/quiz` e em `/enviar`, quem já tem um vê "Você já tem um resultado", com "Ver meu resultado" e, se o Pix gerado ainda vale (`pixValido`), "Pagar o Pix". O aviso não impede outra análise e some quando a pessoa avança no quiz.
- `GET /api/resultado/:id/situacao` responde só `{ pago, pix }`. Com 404 (dados apagados ou prazo de guarda vencido), o aviso não aparece e o código é esquecido.
- O endereço do resultado abre o currículo, então ele não é escrito nessas páginas, onde rodam o Clarity e o Pixel: os botões leem o código na hora do toque.

## Aviso de saída (`public/js/saida.js`)

- Na página inicial, no quiz e no resultado de quem não pagou. Abre uma vez por sessão quando a pessoa toca em "voltar" no celular (o site guarda um passo no histórico só depois do primeiro toque, e voltar de uma âncora da própria página não conta) ou leva o mouse para fora da janela pelo topo, no computador, depois de 6 s.
- Não mostra data: só o nome da promoção (`config.ofertaNome`) ou "Oferta por tempo limitado". Quem tem o preço antigo (`fixo`) lê que o valor dele continua o mesmo. Também o preço cheio riscado, o preço com desconto, os entregáveis (foto por IA só se estiver no ar), os 3 bônus e a garantia.
- Não aparece com o pagamento desligado nem para quem já pagou (`localStorage vc_comprou`). Eventos do Clarity: `saida_vista`, `saida_vista_voltar`/`_mouse`, `saida_cta`, `saida_sair`.

## Métricas (`lib/metricas.js`, aba Métricas do painel)

- Contagem própria e anônima, por dia, em `DATA/metricas.json`. O navegador manda só o nome da etapa para `POST /api/m` (texto puro, `sendBeacon`), uma vez por sessão (`sessionStorage vc_m_*`), sem cookie e sem identificador. Robôs não contam; cada IP soma no máximo 30 vezes a mesma etapa por dia.
- Etapas do navegador: `lp`, `quiz_visto`, `envio_visto`, `quiz_inicio`, `envio_inicio`, `resultado_visto`, `oferta_vista`, `clicou_pagar`, `upsell_visto`, `saida_vista`, `saida_cta`, `saida_sair`. As antigas `cookies_*`, do aviso retirado, só existem no histórico.
- Etapas do servidor, contadas uma vez por pedido quando ele é gravado (`r.met`): `resultado`, `pix`, `venda` + `receita`, `up_pix`, `up_venda` + `up_receita`. Vendas contam só pagamentos reais (como nos parceiros). Na primeira partida, os pedidos que já existem entram pelas datas deles.
- `GET /admin-secret/api/metricas?de=&ate=&source=` devolve os totais do período, o funil e a lista por dia; com `source`, só daquela origem (`(direto)` = sem UTM) e a lista `origens` para o filtro.
- Por origem (`db.src`): as etapas do navegador usam a origem do cookie `vc_utm` (último link com UTM, 30 dias) e contam a partir de `inicioSrc`; os pedidos usam `r.utm.source`, e os antigos entram uma vez pelo backfill. O funil por origem só usa pedidos criados depois de `inicioSrc`.

## Páginas de busca (`lib/paginas/`)

- 3 comparativas (`comparativas.js`) e 7 por cargo (`cargos.js`), com o mesmo modelo (`index.js`) e o estilo de `public/css/paginas.css`. Para criar outro cargo, acrescente um item em `cargos.js`: rota, sitemap, robots, rodapé da página inicial e dados estruturados saem sozinhos.
- O preço vem de `oferta()`: mudar no painel muda botão, textos, título e Schema. Nada de preço escrito à mão.
- Os preços dos concorrentes ficam em `SITES` (`comparativas.js`), conferidos em 22/12/2026. Ao revisar, atualize também `ATUALIZADA` em `index.js`, que aparece na página e no sitemap.
- `/curriculo/` é bloqueado no robots.txt por causa dos PDFs das pessoas; cada página por cargo tem uma linha `Allow` própria.
- Não prometem prévia do currículo nem dizem que é o mais barato (o teste confere).

## Link do LinkedIn (`lib/linkedin.js`)

- Sai sempre como `linkedin.com/in/nome`, sem https, www, UTM ou outro código. É limpo ao salvar (quiz e bônus) e ao ler o pedido (`readResult`), por isso os currículos já criados também saem certos.
- O Instagram aparece na mesma coluna, também só de quem comprou. Vinha do bônus de Close Friends, retirado: hoje nenhum formulário pede o @.
- O painel mostra o LinkedIn só de quem comprou (do quiz ou do bônus) e só cria link para endereço do LinkedIn.

## Diferenciais e depoimento na oferta

- "Acesso vitalício": pedido pago não expira nem entra na limpeza automática; só sai a pedido da pessoa. Se isso mudar, mude também o texto da oferta.
- "Suporte 100% humanizado" só aparece com o WhatsApp do suporte configurado no painel.
- O print (aba Site) fica em `DATA_DIR/ebooks/depoimento.*`, é redesenhado no navegador (perde os dados da foto) e sai com `noindex` e cache de 1 hora. Só conversa real, com autorização e dados cobertos.
