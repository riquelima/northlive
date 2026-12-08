# Confirmação de serviço por reserva na Agenda

**Data:** 2026-12-08
**Status:** aguardando aprovação do Henrique

## Intenção

A faxineira abre a Agenda no celular e precisa dizer, no próprio card da limpeza,
se vai fazer o serviço. Hoje o card só mostra o que veio por e-mail. A resposta
dela fica só na conversa ou no WhatsApp e o administrador não tem um estado
confiável dentro do app.

A funcionalidade adiciona um controle de confirmação em cada card com três
estados:

- **Pendente** (padrão, quando nunca houve resposta)
- **Confirmado** (verde)
- **Cancelado** (vermelho)

A escolha é da reserva inteira: uma faxineira confirma e o card todo passa a
mostrar confirmado. A decisão foi do Henrique em 2026-12-08.

## Objetivos

- Mostrar o estado de confirmação em todo card de agendamento da Agenda, mesmo
  com o card recolhido.
- Permitir que qualquer sessão autenticada (admin ou equipe) altere o estado.
- Persistir no servidor, sobrevivendo a recarregar o app, trocar de aparelho e
  reabrir o PWA.
- Registrar quem alterou e quando, para auditoria.
- Manter alvos de toque de 44px e funcionar de 320px até o shell de 520px.

## Não objetivos

- Não altera a reserva no Booking Koala, não desatribui a faxineira, não esconde
  o card e não mexe em pagamento.
- Não substitui o status que vem dos e-mails (On the way, chegou, saiu).
- Não implementa confirmação individual por faxineira nesta versão.
- Não entra na aba Semana nem em Alertas nesta versão.
- Não cria push novo ao confirmar ou cancelar.

## Restrições e decisões fixas

- A chave da reserva já existe no app: `id|dia` (`o.k`, `bookingKey`).
- O estado é compartilhado por todas as sessões e sincronizado pelo `/api/live`.
- Ausência de registro significa **Pendente**; não gravamos linhas pendentes.
- “Cancelado” aqui significa “a faxineira não vai fazer”, não um cancelamento
  real da reserva. A UI deixa isso claro em texto auxiliar.
- Última escrita vence por reserva. Duas pessoas clicando ao mesmo tempo podem
  sobrescrever a outra; o registro `by`/`at` mostra quem foi.
- A migration altera a tabela `nl_state` já usada em produção.

## Abordagens consideradas

### A. `confirmations` no estado existente (escolhida)

Nova coluna `confirmations jsonb` em `nl_state`, mapeada em `loadState` e
`writeSupabaseStateRow`, e o mesmo campo no estado em disco.

- Prós: o app já entrega esse estado ao cliente em `/api/live`; menos código e
  menos lugares para manter.
- Contras: mexe na linha central do estado e não tem granularidade por faxineira.

### B. Tabela separada `nl_booking_confirmations`

Chave da reserva como PK, status, `updated_by`, `updated_at`.

- Prós: isolada e auditável, pronta para confirmação individual no futuro.
- Contras: mais store, mais rota, fallback local adicional e dois lugares para
  sincronizar.

### C. Reaproveitar `hiddenBookings` ou `paidManual` (descartada)

Não existe semântica de status nesses campos; reaproveitar quebraria esconder
reserva e registro de pagamento.

## Desenho da solução escolhida

### Modelo de dados

```ts
type BookingConfirmationStatus = "confirmed" | "cancelled";

interface BookingConfirmation {
  status: BookingConfirmationStatus;
  by: string; // e-mail da sessão que alterou
  at: number; // epoch ms
}

confirmations: Record<string, BookingConfirmation>; // chave: id|dia
```

- `pending` é representado pela ausência da chave.
- `saveState` recebe o mapa completo; `pending` remove a entrada.

### Banco

Migration em `public.nl_state`:

```sql
alter table public.nl_state
  add column if not exists confirmations jsonb not null default '{}'::jsonb;
```

`readSupabaseStateRow` lê `row.confirmations` e cai para `{}`.
`writeSupabaseStateRow` grava `finalState.confirmations`.
O estado em disco usa `confirmations || {}`.

### API

`POST /api/ops/confirm`

```json
{ "key": "3767|12/07/2026", "status": "confirmed" }
```

- `status`: `confirmed`, `cancelled` ou `pending`.
- Sem sessão: 401.
- Chave fora do formato `algo|MM/DD/AAAA` ou status inválido: 400.
- `pending`: remove a entrada.
- `confirmed`/`cancelled`: grava `{ status, by: session.email, at: Date.now() }`.
- Resposta: `{ ok: true, key, status, confirmation: {...} | null }`.

### UI

No card da Agenda, logo abaixo do resumo expansível e antes do drawer:

- Grupo acessível `role="group"` com `aria-label="Confirmação da reserva"`.
- Três botões de 44px: **Pendente**, **Confirmado**, **Cancelado**.
- O ativo recebe fundo cheio (âmbar neutro, verde, vermelho) e `aria-pressed`.
- Texto de apoio curto: “Só marca a confirmação da equipe; não altera a reserva.”
- Em 320px os três botões ficam em uma linha, com fonte de 11px e sem ícones
  para não apertar as labels. A partir de 360px podem crescer.

O controle fica fora do `<button>` que expande o card, para não aninhar botões.

### Fluxo de estado

`NorthLiveApp.handleSetConfirmation(key, status)`:

1. Atualiza `data.confirmations` de forma otimista.
2. Chama `/api/ops/confirm`.
3. Em sucesso, grava a resposta canônica.
4. Em falha, restaura o mapa anterior e mostra um toast de erro.

`AgendaView` recebe `confirmations` e `onSetConfirmation`; não guarda cópia
própria do estado.

### Acessibilidade

- `aria-pressed` nos três botões.
- Cores acompanhadas de texto, nunca só cor.
- Foco visível e ordem de tabulação natural.
- Contraste de texto conferido nos temas claro e escuro.

## Verificação

- Teste de rota: sem sessão 401; admin e equipe podem confirmar; `pending`
  limpa; chave/status inválidos 400; o valor persiste em `loadState`.
- Teste de store: estado antigo sem `confirmations` carrega como `{}`.
- Browser em 320, 375 e 520px: três alvos de 44px, estado verde/vermelho,
  persiste após reload, sem overflow.
- `npm run typecheck`, `npm test`, `npm run build`.
- Deploy na Vercel e verificação do deployment READY.

## Em aberto para o builder

- Nome visual final dos estados (hoje: Pendente, Confirmado, Cancelado).
- Se o estado deve aparecer também na aba Semana numa próxima versão.
- Migração futura para confirmação por faxineira, quando existir o vínculo
  entre login e nome da profissional.
