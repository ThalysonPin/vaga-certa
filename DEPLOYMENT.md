# Publicação da Vaga Certa

Site: https://vagacerta.tedsptech.com

## Build

- Imagem Docker a partir do `Dockerfile` (Node 20 Alpine), publicada com Docker Compose (`docker-compose.coolify.yml`) em um servidor com Coolify.
- Serviço `vaga-certa`, porta interna `3000`.
- Dados (pedidos, configuração do painel, e-books e arte da oferta extra) ficam no volume `vaga-certa-data`, montado em `/app/data`.
- O painel envia os e-books em pedaços de 1,5 MB, porque o proxy aceita no máximo 2 MB por requisição.

## Proxy e HTTPS

Um proxy reverso (Traefik) termina o HTTPS e encaminha para um nginx na frente do app, com:

- `client_max_body_size 2m` (foto do quiz e currículo enviado);
- `proxy_read_timeout 120s` (respostas da IA);
- cabeçalho `X-Forwarded-For` repassado, usado para limitar tentativas por IP e sugerir a cidade do visitante.

## Variáveis de ambiente

- `ADMIN_PASSWORD`: senha do `/admin-secret`. Sem ela o painel fica fechado.
- `SITE_URL`: URL pública do site (webhook do Asaas, cabeçalho da OpenRouter e links do painel do parceiro).
- Opcionais, também configuráveis no painel: `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `ABACATEPAY_API_KEY`, `ABACATEPAY_WEBHOOK_SECRET`, `ASAAS_ENV`, `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`.

## Pagamento

No painel, em Pagamento, escolha o gateway (AbacatePay é o principal). Na seção AbacatePay: cole a chave (v2, permissões TRANSPARENT:CREATE e TRANSPARENT:READ), gere o secret e crie na AbacatePay um webhook v2 com a URL e o secret mostrados, evento `transparent.completed` (mais `transparent.refunded` e `transparent.disputed`).

Modelo em [.env.example](.env.example).

## Atualizações

Envie as alterações para a `main` e faça o redeploy no Coolify.
