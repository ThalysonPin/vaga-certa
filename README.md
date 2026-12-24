<div align="center">

<img src="public/img/logo.svg" width="64" alt="">

# Vaga Certa

**Funil de currículos otimizados por IA para quem procura emprego no interior do Brasil.**

A pessoa responde um quiz curto (ou envia o currículo que já tem), recebe um plano de busca de emprego, a pontuação do currículo e uma prévia protegida. Paga uma vez via Pix e baixa dois currículos prontos para os filtros (ATS) e uma carta de apresentação.

[**vagacerta.tedsptech.com**](https://vagacerta.tedsptech.com) · Node.js 20 sem framework · OpenRouter ou API do Claude · Pix (AbacatePay ou Asaas) · Docker · Coolify

</div>

<p align="center">
  <img src="docs/img/lp-desktop.png" width="68%" alt="Página inicial no computador">
  <img src="docs/img/lp-mobile.png" width="22%" alt="Página inicial no celular">
</p>

---

## O problema

Em cidades do interior, a maior parte das vagas de entrada (caixa, atendente, auxiliar administrativo, produção) chega por indicação, grupos de WhatsApp e sistemas de triagem automática. Quem procura emprego costuma ter um currículo genérico, sem objetivo claro e sem as palavras que esses sistemas procuram, e não tem dinheiro nem tempo para um serviço de recrutamento.

A Vaga Certa resolve isso com um produto de baixo custo e sem cadastro: o fluxo inteiro acontece no celular, em poucos minutos, e o pagamento é um Pix único.

## Fluxo do produto

```mermaid
flowchart LR
  LP[Página inicial<br/>cidade do visitante] --> Q{Tem currículo?}
  Q -- não --> QZ[Quiz em 8 etapas<br/>cargo, cidade e currículo]
  Q -- sim --> UP[Enviar PDF, Word ou foto<br/>clique ou arraste]
  UP --> QZ2[Vagas, contato e revisão<br/>4 etapas com o envio]
  QZ --> IA[IA reescreve e pontua]
  QZ2 --> IA
  IA --> R[Pontuação, prévia e oferta<br/>Análise e plano opcionais]
  R --> PIX[Pix único<br/>AbacatePay ou Asaas]
  PIX --> DL[2 currículos em PDF + carta<br/>+ bônus e oferta extra]
```

No celular, a prévia alterna entre modelos e o botão com preço leva à oferta. As metas do plano são opcionais e ficam no navegador. A página inicial e seu aviso de saída não exibem o preço.

Em **Métricas → Pix**, a conferência compara as últimas 20 cobranças de currículo em produção com os registros locais. Ela consulta os provedores sem alterar pedidos e não usa os filtros do funil. Falhas na cópia e cópias concluídas contam uma vez por sessão, separadas para currículo e e-books.

| Pontuação do currículo | Prévia protegida | Oferta com garantia |
|---|---|---|
| <img src="docs/img/resultado-pontuacao.png" width="260" alt="Pontuação por critério"> | <img src="docs/img/previa-protegida.png" width="300" alt="Prévia com marca d'água e contato mascarado"> | <img src="docs/img/oferta.png" width="360" alt="Oferta com Pix e garantia de reembolso"> |

## Destaques técnicos

- **Sem framework, sem banco.** Um único `server.js` sobre o `http` do Node, com rotas escritas à mão, JSON em disco (volume Docker) e quatro dependências: `pdfmake`, `unpdf` e duas fontes. A imagem Docker fica pequena e não há nada para migrar.
- **Página inicial renderizada no servidor e sem JavaScript próprio.** O HTML recebe a cidade do visitante, os resultados e os blocos ligados ou desligados no painel antes de sair do servidor. Um teste garante que a página não carrega scripts de efeito.
- **Cidade do visitante sem serviço externo.** Um script converte a base gratuita DB-IP Lite (≈ 63 MB) em um binário só do Brasil com 2.494 cidades e 200 mil faixas IPv4/IPv6 em **1,1 MB** compactado. A busca é binária em memória, então o IP de ninguém sai do servidor. A cidade digitada no quiz fica num cookie e tem prioridade sobre o IP. ([lib/geo.js](lib/geo.js), [scripts/geo-br.mjs](scripts/geo-br.mjs))
- **IA com reserva.** O texto é escrito pela OpenRouter ou pela API do Claude (SDK oficial da Anthropic), escolhida no painel, com saída JSON validada. A foto profissional do currículo bônus é sempre feita pela OpenRouter, porque a API do Claude não gera imagens. O painel aceita várias chaves da OpenRouter: quando uma fica sem crédito (401/402/403), ela é pausada por uma hora e a próxima é usada na mesma requisição. Se nenhuma responde, um gerador local monta o currículo a partir das respostas e o funil não para. ([lib/ai.js](lib/ai.js))
- **Leitura de currículos sem bibliotecas pesadas.** O `.docx` é aberto direto como zip (diretório central + `inflateRaw`), o PDF passa pelo `unpdf` e fotos vão como imagem para um modelo com visão. ([lib/importar.js](lib/importar.js))
- **Pontuação explicável.** Estrutura (25%), conteúdo (30%), palavras-chave da vaga (25%) e clareza (20%), calculadas no servidor com o mesmo catálogo de vagas usado no quiz. ([lib/score.js](lib/score.js))
- **PDFs prontos para ATS.** Dois modelos gerados com `pdfmake` (simples e com foto), texto real e selecionável. Um script de checagem ([ats_check.py](scrollcraft/builds/vaga-certa/fixtures/ats_check.py)) extrai o texto como os leitores de currículo fazem e confere nome, contato e seções. ([lib/pdf.js](lib/pdf.js))
- **Gateway de Pix trocável pelo painel.** AbacatePay (principal, sem pedir CPF ao cliente) ou Asaas. Cada cobrança guarda o seu gateway, então trocar no painel não perde a confirmação de quem já gerou um Pix. O webhook é autenticado por segredo e o pagamento é sempre confirmado de novo na API do gateway antes de liberar, então um evento forjado não libera nada. ([lib/abacatepay.js](lib/abacatepay.js), [lib/asaas.js](lib/asaas.js))
- **Prévia que não vaza o produto.** Antes do pagamento, contato mascarado, marca d'água com o código do pedido e nenhum link de download. Os PDFs só saem depois da confirmação do Pix (webhook, mais uma consulta de reserva a cada 4 s).
- **Painel de operação.** `/admin-secret` com senha (comparação em tempo constante, cookie `HttpOnly`/`SameSite=Strict`): preço e desconto, modo de pagamento (desligado, teste, Pix pela AbacatePay ou pelo Asaas), provedor da IA (OpenRouter ou Anthropic), chaves da OpenRouter com saldo de cada uma, chave, modelo e esforço da Anthropic, textos da página, upsell de e-books e lista de pedidos.
- **Parceiros com link UTM e comissão.** Quem chega por um link com `utm_source` ganha um cookie de 30 dias (vale o último link aberto), e o pedido guarda essa UTM. Vendas pagas em produção viram conversões do dono do `utm_source`, com a comissão dele. Estornos ficam marcados e não geram comissão. No superadmin dá para filtrar por período, `utm_source` e `utm_medium`, cadastrar parceiros (usuário, senha com scrypt, utm_source e %), lançar conversões manuais e registrar repasses. Cada parceiro entra em `/parceiro` com o próprio login e vê só as conversões das UTMs dele, sem nome nem contato de clientes. Robôs de prévia de link (WhatsApp, Facebook) não contam como visita. ([lib/parceiros.js](lib/parceiros.js))
- **Segurança básica em todas as respostas.** `X-Frame-Options`, `nosniff`, HSTS, `Permissions-Policy`, limite de tentativas por IP nas rotas de IA e Pix, e limpeza de tudo que vem do visitante antes de entrar no HTML.

<p align="center">
  <img src="docs/img/painel-openrouter.png" width="70%" alt="Painel com várias chaves da OpenRouter e o saldo de cada uma">
</p>

## Testes

Rode `node --test tests/` para os testes rápidos, sem navegador: leitura do currículo enviado (PDF com texto, escaneado, com senha) e nova tentativa quando a IA falha, e-mail, LinkedIn, Meta, recuperação e Pix. O `tests/pix.test.js` valida as integrações HTTP em ambiente isolado, incluindo notificações duplicadas e conferência de pagamentos.

Os testes abaixo são de ponta a ponta, com navegador real (Playwright + Chrome) e servidores falsos da OpenRouter, da Anthropic, da AbacatePay e do Asaas, então rodam sem gastar crédito nem gerar cobrança:

| Suíte | O que cobre | Verificações |
|---|---|---|
| `funil-e2e.mjs` | Página inicial, cidade por IP e cookie, envio por Word/PDF/foto, PDF de até 5 MB em pedaços, arrastar arquivo, várias chaves, plano recolhido antes da compra, pontuação antes → depois, currículo e contato fora da API antes da compra, celular e computador | 77 |
| `envio-e2e.mjs` | Envio que não trava: PDF escaneado, arquivo com defeito recusado na escolha, trocar o arquivo na conferência, nova tentativa da IA, conexão caída, dados que vão para o quiz, erros contados no painel, corrigir um dado tocando na linha da conferência, promessa da foto por IA só com o recurso ligado, botão "Começar" e os dois botões da página inicial | 49 |
| `valor-e2e.mjs` | Página de resultado em 320, 390, 768 e 1280 px: valor antes do preço, faixa da promoção, pergunta conforme a data, botão fixo só depois de ver o botão do Pix ou gerar o Pix, toque no código Pix também copia, colunas equilibradas no computador | 48 |
| `pixcopia-e2e.mjs` | Código Pix copiado sozinho ao gerar (iPhone, navegador antigo e cópia bloqueada), "Copiar link" que avisa e devolve o código, contagem no painel | 22 |
| `abacate-e2e.mjs` | Troca de gateway no painel, Pix sem CPF, webhook com segredo, evento forjado, estorno, troca no meio de uma compra, oferta extra, aviso de quem recebe o Pix | 46 |
| `fotoia-e2e.mjs` | Currículo bônus com foto profissional feita por IA: só na oferta antes da compra (sem prévia, foto não servida), PDF e foto depois da compra, aviso de "preparando" para quem paga antes da foto ficar pronta, falhas do modelo, chave no painel | 37 |
| `parceiros-e2e.mjs` | Cadastro de parceiros, cookie de UTM, visitas sem robôs, vendas por link, filtros, conversão manual, repasse, estorno, login do parceiro que só vê as próprias UTMs, telas em 390 e 1280 px | 62 |
| `anthropic-e2e.mjs` | Troca do provedor no painel, quiz, envio de currículo (Word e foto) e carta pela API do Claude, foto ainda pela OpenRouter, chave sem crédito, volta para a OpenRouter | 34 |
| `pix-e2e.mjs` | Cobrança Pix no Asaas, webhook, consulta de reserva, liberação dos PDFs | 19 |
| `oferta-e2e.mjs` | Preço, desconto, validade do desconto abaixo do preço (com data, último dia ou sem data), nome da promoção na oferta e no aviso de saída (e fora da página inicial), mudanças pelo painel | 37 |
| `natal-e2e.mjs` | Virada para a Promoção de Natal: R$ 19,89 para resultados novos, R$ 16,90 para os antigos, uma vez só; depois de 26/12 o preço continua, sem o nome | 9 |
| `paginas-e2e.mjs` | Páginas de busca (3 comparativas e 7 por cargo): preço do painel, botão, FAQ, dados estruturados, links, robots, sitemap e telas em 320, 390 e 1280 px | 100 |
| `responsivo-e2e.mjs` | Celulares de 320, 360 e 375 px: nada passa da largura da tela (início, quiz passo a passo, envio, resultado, privacidade, reembolso), a barra de baixo do quiz não cobre links, botões nem campos, e início e resultado levam às condições de reembolso | 69 |
| `seo-e2e.mjs` | `robots.txt`, `sitemap.xml`, HEAD como GET, título/descrição/canônico de cada página, Schema.org (Organization, WebSite, Product, FAQPage) com o preço do site, tag do Google Search Console pelo painel, compressão brotli/gzip, cache longo dos arquivos com versão e fontes que não travam a página | 56 |
| `whatsapp-e2e.mjs` | Número de WhatsApp com +55 (preenchimento automático), 0 de operadora e digitação: nunca sai cortado; o servidor também normaliza | 13 |
| `metricas-e2e.mjs` | Aba Métricas: contagem anônima das etapas (uma vez por sessão, sem robôs), pedidos e vendas reais, upsell, aviso de saída e a tela do painel, filtro por origem e período personalizado | 36 |
| `saida-e2e.mjs` | Aviso de saída (voltar no celular, mouse saindo no computador): análise grátis na página inicial, oferta sem data, preço, entregáveis e bônus, uma vez por sessão, nunca para quem pagou nem com pagamento desligado | 30 |
| `volta-e2e.mjs` | Aviso "Você já tem um resultado" na página inicial, no quiz e no envio: leva ao resultado ou ao Pix pendente, não impede outra análise, some se o resultado foi apagado, sem o endereço do currículo escrito na página, em 390x844 e 1280x900 | 70 |
| `resultados-e2e.mjs` | "Últimos resultados" no painel: 50 por página, filtros (só pagos, LinkedIn, datas do resultado ou da compra), colunas de LinkedIn, Instagram e origem (UTM), larguras de 390 a 1600 px; link do LinkedIn sem UTM nos currículos novos e já criados | 34 |
| `diferenciais-e2e.mjs` | Oferta do resultado: acesso vitalício, suporte humanizado e print de depoimento enviado pelo painel | 16 |
| `privacidade-e2e.mjs` | Política de privacidade, botão que desliga análise e anúncios, apagar dados, parar avisos, prazo de guarda | 35 |
| `recuperacao-e2e.mjs` | Recuperação pelo WhatsApp (Evolution falsa): padrão só Pix pendente; no modo "todos que não pagaram", quem recebe, textos, lembrete, horário, quem pagou não recebe, pessoa com vários resultados (um pago ou nenhum), parar avisos, falhas, painel (o modo só Pix está em `tests/recuperacao.test.js`) | 47 |
| `email-e2e.mjs` | E-mail (SMTP falso): conta de envio, campanhas por público, prévia, teste, limite em 24 h, pausar e cancelar, servidor fora do ar, descadastro pelo link e de um clique, recuperação por e-mail com conferência do Pix, pessoa com vários resultados, link do currículo depois de pagar (e-mail, copiar e WhatsApp), telas em 390 e 1280 px | 85 |
| `meta-e2e.mjs` | Pixel e API de Conversões com a Meta simulada: toda visita conta, botão que desliga, mesmo `event_id`, SHA-256, compra pelo webhook, menor de idade, nada do currículo nem do link enviado | 42 |
| `upsell-e2e.mjs` | Oferta extra de e-books, segundo Pix, downloads | 32 |
| `ajustes-e2e.mjs` | Rolagem lateral em 375 px, botões na primeira tela, textos | 30 |
| `e2e.mjs` | Quiz completo em 390 px e 1280 px: sem prévia nem currículo na API antes da compra, download bloqueado, PDFs e carta depois da compra, sem erros de console | 6 |

```bash
cd scrollcraft/builds/vaga-certa && npm install
node fixtures/mock-asaas.mjs & node fixtures/mock-openrouter.mjs & node fixtures/mock-abacatepay.mjs & node fixtures/mock-evolution.mjs & node fixtures/mock-smtp.mjs & node fixtures/mock-meta.mjs &
```

```bash
PORT=3002 RECUPERACAO_TICK_MS=250 RECUPERACAO_MINUTO_MS=200 RECUPERACAO_HORA_MS=1500 ASAAS_BASE_URL=http://localhost:4600 ABACATEPAY_BASE_URL=http://localhost:4800/v2 OPENROUTER_BASE_URL=http://localhost:4700 ANTHROPIC_BASE_URL=http://localhost:4700 OPENROUTER_API_KEY=mock ADMIN_PASSWORD=troque-esta-senha node server.js
```

```bash
cd scrollcraft/builds/vaga-certa && BASE=http://localhost:3002 node funil-e2e.mjs fixtures/sample.json
```

## Rodar localmente

```bash
cp .env.example .env && npm install && npm run dev
```

Abra `http://localhost:3000`. Sem chave da OpenRouter o gerador local entra no lugar da IA; sem gateway de Pix, use o modo "Teste" no painel `http://localhost:3000/admin-secret` para liberar os downloads sem cobrar.

## Estrutura

```
server.js            rotas, páginas, painel, pagamentos e limites
lib/ai.js            prompts, chamada à OpenRouter ou à Anthropic, rodízio de chaves, gerador local
lib/importar.js      leitura de PDF, Word e foto
lib/score.js         pontuação do currículo
lib/pdf.js           currículos e carta em PDF
lib/abacatepay.js    cobrança Pix (gateway principal)
lib/asaas.js         cobrança Pix (alternativa)
lib/geo.js           cidade pelo IP (base própria em geo-br.bin.gz)
lib/lp.js            vitrine de currículos da página inicial
lib/linkedin.js      limpa o link do LinkedIn (sem UTM) no currículo e no painel
lib/paginas/         páginas de busca: comparativas e currículo por cargo
lib/parceiros.js     parceiros, conversões por UTM, lançamentos manuais e repasses
lib/recuperacao.js   recuperação de quem não pagou: regras e envio pelo WhatsApp (Evolution API)
lib/meta.js          API de Conversões da Meta (o Pixel fica em public/js/consent.js)
lib/email.js         envio por SMTP, campanhas, descadastro e recuperação por e-mail
public/              página inicial, quiz, resultado, política de privacidade, CSS e JS do navegador
views/               painel /admin-secret e painel do parceiro /parceiro
scripts/geo-br.mjs   gera a base de cidades a partir do DB-IP Lite
scrollcraft/builds/vaga-certa/   testes de ponta a ponta e servidores falsos
```

Mais detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md) e publicação em [DEPLOYMENT.md](DEPLOYMENT.md).

## Créditos

- Cidades por IP: [IP Geolocation by DB-IP](https://db-ip.com), licença CC BY 4.0.
- Fontes: Geist e Outfit via Fontsource.

Projeto e desenvolvimento: [@ThalysonPin](https://github.com/ThalysonPin).
