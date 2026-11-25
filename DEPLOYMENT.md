# Publicação da Vaga Certa

Site: https://vagacerta.tedsptech.com

## Build no Coolify

- Repositório: `ThalysonPin/vaga-certa` (privado, deploy key somente leitura "Vaga Certa GitHub read-only").
- Branch: `main`.
- Build strategy: Docker Compose, arquivo `/docker-compose.coolify.yml`.
- Serviço: `vaga-certa`, porta interna `3000`, alias `vaga-certa` na rede `coolify-edge`.
- Dados (resultados, configuração do painel): volume `vaga-certa-data` em `/app/data`.

O proxy (Traefik) e o certificado HTTPS são gerenciados na hospedagem, fora do
Coolify. A rota `vagacerta.tedsptech.com` → `http://vaga-certa:3000` precisa
existir na configuração do proxy.

## Variáveis de ambiente (Coolify)

- `ADMIN_PASSWORD`: senha do `/admin-secret`. Sem ela o painel fica fechado.
- `SITE_URL`: `https://vagacerta.tedsptech.com` (usada na URL do webhook do Asaas).
- Opcionais (também configuráveis no painel): `OPENROUTER_API_KEY`, `ASAAS_ENV`,
  `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`.

## DNS

Registro A `vagacerta` → `207.180.219.43` na Hostinger.

## Atualizações

Envie as alterações à `main` e use **Redeploy** no Coolify.
