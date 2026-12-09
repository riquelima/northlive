# Novas Telas: análise e plano de integração

**Data:** 2026-12-09
**Fonte:** `/Users/teste/Documents/Projetos Sistemas/North Live/novastelas`
**Preview navegável:** `public/novastelas/` (servido em `/novastelas/agenda.html`)

## O que são esses arquivos

São nove páginas HTML estáticas de referência visual, feitas com Tailwind CDN e dados de exemplo. Elas não têm lógica, autenticação, estado nem chamadas de API. Não podem substituir os componentes React como estão: a integração é portar o visual para os componentes existentes, mantendo a lógica.

| Arquivo | Tela | Componente React correspondente |
|---|---|---|
| `login.html` | Login | `LoginScreen.tsx` |
| `agenda.html` | Agenda | `AgendaView.tsx` + shell |
| `semana.html` | Semana | `WeekOverviewView.tsx` |
| `alertas.html` | Alertas + aviso | `AlertsAndPaymentsView.tsx` |
| `financeiro.html` | Caixa / Pagamentos | `FinancialHubView.tsx` |
| `qualidade.html` | Qualidade | `QualityHubView.tsx` |
| `configura_es.html` | Configurações | `AdminGoogleModal.tsx` |
| `equipes_escalas.html` | Equipes & Escalas | `TeamsModal.tsx` |
| `usuarios_com_acesso.html` | Usuários com Acesso | seção de usuários do `AdminGoogleModal.tsx` |

## Sistema visual dos mockups

- **Paleta escura:** fundo `#031E29`, superfície `#06212C`, nav `#0A2E3C`, primária `#0EC0E0`, primária clara `#46D3EC`, texto `#F4FAFD`, variante `#9BB8C4`, borda `#1D6480`.
- **Fontes:** Wix Madefor Display (títulos), Instrument Sans (corpo e labels), Spline Sans Mono (números).
- **Ícones:** Material Symbols Outlined.
- **Raios:** 8, 14, 16, 22, 28 e pill.
- **Espaçamento:** 4, 8, 12, 16, 24, 28 e margem de página 16.
- **Tipografia:** display 28–34, headline 22–24, título 16, corpo 15/13, label 11–14.
- **Movimento:** 120ms para estado, 260ms para entrada, 180ms para saída, com curvas `cubic-bezier(0.16, 1, 0.3, 1)`.
- **Navegação:** pill flutuante de 5 destinos (Agenda, Semana, Alertas, Caixa, Qualidade), com o item ativo em cápsula.
- **Header:** sticky com vidro fosco, marca, status “Ao vivo · Atlanta”, sincronizar e configurações.

## Diferenças de produto que os mockups introduzem

- `Financeiro` vira `Caixa` no rótulo da nav.
- Configurações deixam de ser um modal e viram uma página com sub-páginas (Equipes, Usuários).
- A Agenda mostra endereço, frequência, número da reserva, forma de pagamento e o botão de confirmação no card.
- Alertas ganham um compositor de aviso/push no topo.
- A Semana e a Qualidade ficam mais resumidas do que as versões atuais.
- O tema é escuro por padrão.

## Estratégia de integração

### Fase 0: preview (feito)

Os nove HTML foram copiados para `public/novastelas/`, os links foram normalizados e todas as telas receberam `preview.js`, que adiciona:

- clique suave com a mesma envoltória de áudio do app (`ui-sound.ts`);
- fade de saída e entrada entre telas;
- respeito a `prefers-reduced-motion`.

Isso permite navegar o desenho completo no iPhone antes de tocar em produção.

### Fase 1: fundação visual

- Mapear os tokens dos mockups para `globals.css` mantendo os tokens atuais durante a transição.
- Carregar as três famílias de fonte no `layout.tsx`.
- Criar primitivas compartilhadas: `GlassHeader`, `BottomNav`, `SurfaceCard`, `Chip`, `PrimaryButton`, `ConfirmControl`, `ScreenTransition`.
- Manter `primeNavAudio`/`playNavClickSound` no pointerdown e no clique da nav.

### Fase 2: shell e navegação

- Trocar a barra inferior pela pill flutuante, com os cinco destinos e safe area.
- Adaptar o padding do `main` para a pill.
- Adicionar a transição de tela no lugar do `nl-screen-enter` atual, com duração e curva dos mockups.
- Header sticky de vidro.

### Fase 3: telas por ordem de risco

1. Login (isolado, baixo risco).
2. Configurações, Equipes e Usuários (modais/formulários).
3. Alertas (com o compositor de aviso).
4. Semana.
5. Financeiro/Caixa.
6. Qualidade.
7. Agenda (a mais complexa: cards, pagamento, confirmação, esconder).

Cada tela entra com os mesmos props e chamadas de API de hoje. Nenhuma lógica de dados muda na fase visual.

### Fase 4: QA

- 320, 360, 375, 390, 430 e 520px, retrato e paisagem curta.
- Tema claro e escuro, movimento reduzido e texto grande.
- Safe areas, alvos de 44px, zero overflow horizontal.
- Regressão de login, confirmação, pagamento, esconder, filtros e push.

## Decisões que precisam do Henrique

1. **Tema:** manter claro/escuro ou adotar só o escuro dos mockups? Recomendo manter os dois, com o escuro como padrão.
2. **Largura:** manter o shell de 520px ou reduzir para 390–430px? Recomendo manter 520 e usar o desenho fluido.
3. **Ícones:** trocar Lucide por Material Symbols ou manter Lucide? Recomendo manter Lucide e mapear equivalentes, sem nova dependência.
4. **Configurações:** continuar modal ou virar página com sub-páginas como no mockup? Recomendo virar página, mas é uma mudança de navegação.
5. **Rótulo Financeiro/Caixa:** manter “Financeiro” ou adotar “Caixa”? Recomendo “Caixa” na nav e “Financeiro” no título da tela.
6. **Ordem:** começar pelo Login ou pelo shell + Agenda? Recomendo Login + shell, depois Agenda.

## O que o preview não é

O preview serve para aprovar o desenho. Ele não tem dados reais, login, filtros, nem as ações do app. A integração de verdade acontece nas fases acima, dentro dos componentes React.
