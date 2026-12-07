# North Live — North Cleaning ATL

iPhone Web App (PWA) conectado ao Gmail para acompanhamento ao vivo de limpezas do Booking Koala, pagamentos Square/Venmo/Zelle, alertas, reviews e equipes.

## Desenvolvimento Local

```bash
npm install
cp .env.example .env.local # preencha as variáveis
npm run dev -- -p 3050
```

## Deploy na Vercel

Configure as variáveis de ambiente no projeto da Vercel (Preview e Production):

- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `TEAM_PIN`
- `SESSION_SECRET` (chave aleatória forte compartilhada)
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (recomendado para persistência compartilhada entre Vercel e `localhost`; aplique `supabase/migrations/001_north_live.sql`)
- `GOOGLE_REFRESH_TOKEN` (opcional: caso queira pré-conectar o Gmail via env)

No Google Cloud Console, adicione nas **URIs de redirecionamento autorizados** do OAuth Client:
- `http://localhost:3050/api/auth/google/callback`
- `https://<seu-dominio>.vercel.app/api/auth/google/callback`
