# Publicação da Vaga Certa

Site: https://vagacerta.tedsptech.com

## Build no Coolify

- Repositório: `ThalysonPin/vaga-certa` (privado, deploy key somente leitura "Vaga Certa GitHub read-only").
- Branch: `main`.
- Build strategy: Docker Compose, arquivo `/docker-compose.coolify.yml`.
- Serviço: `vaga-certa`, porta interna `3000`, alias `vaga-certa` na rede `coolify-edge`.
- Dados (resultados, configuração do painel e os e-books e a arte do upsell em `ebooks/`): volume `vaga-certa-data` em `/app/data`.
- O painel envia os e-books em pedaços de 1,5 MB, porque o gateway nginx aceita no máximo 2 MB por requisição.

O proxy (Traefik v3, Docker Swarm) e o certificado HTTPS são gerenciados na
hospedagem, fora do Coolify (proxy "custom"). A rota é feita por um gateway nginx:

- Serviço Swarm `tedsp_vagacerta_gateway` (nginx:stable-alpine), redes `tedspnet`
  e `coolify-edge`, config `vagacerta-gateway-v1` ← `/opt/sites/vagacerta/nginx.conf`.
- Labels Traefik: router `vagacerta`, `Host(\`vagacerta.tedsptech.com\`)`, entrypoint
  `websecure`, certresolver `letsencryptresolver`, porta 80.
- O nginx encaminha para `http://vaga-certa:3000` (alias na `coolify-edge`),
  com `client_max_body_size 2m` (foto do quiz) e `proxy_read_timeout 120s` (IA).

Para mudar o nginx: crie uma config nova (`vagacerta-gateway-v2`) e rode
`docker service update --config-rm vagacerta-gateway-v1 --config-add source=vagacerta-gateway-v2,target=/etc/nginx/nginx.conf,mode=0444 tedsp_vagacerta_gateway`.

## Variáveis de ambiente (Coolify)

- `ADMIN_PASSWORD`: senha do `/admin-secret`. Sem ela o painel fica fechado.
- `SITE_URL`: `https://vagacerta.tedsptech.com` (usada na URL do webhook do Asaas).
- Opcionais (também configuráveis no painel): `OPENROUTER_API_KEY`, `ASAAS_ENV`,
  `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`.

## DNS

Registro A `vagacerta` → `207.180.219.43` na Hostinger.

## Atualizações

Envie as alterações à `main` e use **Redeploy** no Coolify.
