import { dayNumber, etParts, formatTime, parseDayKey, shortDate, weekdayShort } from "./time.ts";
import type { AlertItem, MessageKind, ParsedMessage } from "./types.ts";

export type NotificationTab = "agenda" | "alertas" | "pag" | "rev";

export interface NotificationCopyInput {
  kind: MessageKind;
  customer?: string;
  cleaner?: string;
  bookingId?: string;
  detail?: string;
  amount?: string;
  rating?: number | null;
  /** Scheduled day in `MM/DD/YYYY`. */
  day?: string;
  /** Scheduled start in minutes from midnight (Atlanta). */
  time?: number | null;
  prevDay?: string;
  prevTime?: number | null;
  nextDay?: string;
  service?: string;
  /** Event timestamp, used for status pings without a schedule. */
  atMs?: number;
}

export interface NotificationCopy {
  title: string;
  body: string;
  tab: NotificationTab;
}

interface KindPresentation {
  icon: string;
  label: string;
  tab: NotificationTab;
}

const KIND_PRESENTATION: Record<MessageKind, KindPresentation> = {
  otw: { icon: "🚗", label: "A caminho", tab: "agenda" },
  in: { icon: "🏠", label: "Chegou", tab: "agenda" },
  out: { icon: "✅", label: "Finalizou", tab: "agenda" },
  rem: { icon: "🔔", label: "Lembrete", tab: "agenda" },
  newb: { icon: "✨", label: "Nova reserva", tab: "alertas" },
  unas: { icon: "⚠️", label: "Sem profissional", tab: "alertas" },
  movu: { icon: "⚠️", label: "Cleaner removida", tab: "alertas" },
  mod: { icon: "🔄", label: "Reserva alterada", tab: "alertas" },
  post: { icon: "⏭️", label: "Cliente adiou", tab: "alertas" },
  canc: { icon: "❌", label: "Reserva cancelada", tab: "alertas" },
  creq: { icon: "⚠️", label: "Pedido de cancelamento", tab: "alertas" },
  sreq: { icon: "🔄", label: "Pedido de novo horário", tab: "alertas" },
  noOtw: { icon: "⏰", label: "Sem “a caminho”", tab: "alertas" },
  noIn: { icon: "⏰", label: "Sem check-in", tab: "alertas" },
  bdec: { icon: "🙅", label: "Profissional recusou", tab: "alertas" },
  acc: { icon: "✅", label: "Profissional aceitou", tab: "alertas" },
  chk: { icon: "✅", label: "Checklist concluído", tab: "alertas" },
  lead: { icon: "🌱", label: "Novo lead", tab: "alertas" },
  deact: { icon: "⚠️", label: "Cliente quer desativar", tab: "alertas" },
  sys: { icon: "🔔", label: "Aviso do sistema", tab: "alertas" },
  other: { icon: "🔔", label: "Atualização", tab: "alertas" },
  decl: { icon: "💳", label: "Cartão recusado", tab: "pag" },
  card: { icon: "💳", label: "Novo cartão", tab: "pag" },
  cash: { icon: "💵", label: "Dinheiro/cheque", tab: "pag" },
  money: { icon: "💸", label: "Cobrança pendente", tab: "pag" },
  tip: { icon: "💚", label: "Gorjeta recebida", tab: "pag" },
  inv: { icon: "🧾", label: "Fatura emitida", tab: "pag" },
  pay: { icon: "💵", label: "Pagamento processado", tab: "pag" },
  rcv: { icon: "✅", label: "Pagamento recebido", tab: "pag" },
  dep: { icon: "🏦", label: "Depósito na conta", tab: "pag" },
  ref: { icon: "↩️", label: "Reembolso", tab: "pag" },
  rev: { icon: "⭐", label: "Avaliação", tab: "rev" },
  low: { icon: "⚠️", label: "Nota baixa", tab: "rev" },
  notice: { icon: "📣", label: "Aviso", tab: "alertas" },
};

const FALLBACK_BODY = "Toque para ver os detalhes.";
const PAYMENT_TABS = new Set<MessageKind>([
  "decl",
  "card",
  "cash",
  "money",
  "tip",
  "inv",
  "pay",
  "rcv",
  "dep",
  "ref",
]);

/** Details that only repeat the event label or add no information on a lock screen. */
const GENERIC_DETAILS = new Set(
  [
    "pagamento processado",
    "nova reserva confirmada",
    "reserva cancelada pelo cliente",
    "cliente deixou uma nota baixa",
    "ainda sem clock in",
    "cleaner ainda não marcou a caminho",
    "checklist finalizado",
    "cleaner aceitou a reserva",
    "cleaner recusou a reserva",
    "reserva sem cleaner",
    "cleaner removida do booking",
    "pedido de cancelamento recebido",
    "pedido de desativação",
    "notificação do sistema",
    "atualização do booking koala",
    "cliente pediu ajuste de horário",
    "cliente pediu outra data e horário",
    "mudança de horário de atendimento",
    "pagamento em dinheiro a confirmar",
    "ainda falta receber",
    "gorjeta recebida",
    "fatura emitida",
    "reembolso emitido",
    "novo cartão adicionado",
    "pagamento recusado",
  ].map((entry) => normalize(entry)),
);

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[“”"'’]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function collapse(value: string | null | undefined): string {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function clip(value: string | null | undefined, max: number): string {
  const text = collapse(value);
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function usefulDetail(detail: string | null | undefined): string {
  const text = collapse(detail);
  if (!text) return "";
  const key = normalize(text).replace(/[.!]+$/, "");
  if (GENERIC_DETAILS.has(key)) return "";
  return text;
}

function paymentSource(detail: string | null | undefined): string {
  const match = /\b(Square|Venmo|Zelle|BILL)\b/i.exec(collapse(detail));
  if (!match) return "";
  const source = match[1].toLowerCase();
  return source === "bill" ? "BILL" : source.charAt(0).toUpperCase() + source.slice(1);
}

function paymentCustomer(customer: string | null | undefined): string {
  const name = collapse(customer);
  if (!name) return "";
  if (/^(square|venmo|zelle|bill)\b/i.test(name)) return "";
  if (/→\s*banco/i.test(name)) return "";
  return name;
}

function scheduledWhen(
  day: string | undefined,
  time: number | null | undefined,
  nowMs: number,
): string {
  if (!day) return "";
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(day)) return "";
  let parsed;
  try {
    parsed = parseDayKey(day);
  } catch {
    return "";
  }
  if (!parsed || !parsed.key) return "";

  const today = etParts(nowMs);
  const diff = dayNumber(day) - dayNumber(today.key);
  let dayLabel: string;
  if (diff === 0) dayLabel = "hoje";
  else if (diff === 1) dayLabel = "amanhã";
  else dayLabel = `${weekdayShort(parsed)} ${shortDate(day)}`;

  return time == null ? dayLabel : `${dayLabel}, ${formatTime(time)}`;
}

function previousWhen(
  day: string | undefined,
  time: number | null | undefined,
  currentDay: string | undefined,
): string {
  if (!day) return "";
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(day)) return "";
  let parsed;
  try {
    parsed = parseDayKey(day);
  } catch {
    return "";
  }
  if (!parsed || !parsed.key) return "";

  if (day === currentDay && time != null) return `antes ${formatTime(time)}`;
  const date = `${weekdayShort(parsed)} ${shortDate(day)}`;
  return `antes ${time == null ? date : `${date}, ${formatTime(time)}`}`;
}

function joinBody(parts: Array<string | null | undefined>): string {
  return parts.map((part) => collapse(part)).filter(Boolean).join(" · ");
}

/** Cleaner names only need the first two words on a lock screen. */
function cleanerName(value: string | null | undefined): string {
  const text = collapse(value);
  if (!text) return "";
  const parts = text.split(" ");
  return clip(parts.length > 2 ? parts.slice(0, 2).join(" ") : text, 24);
}

function titleWith(kind: MessageKind, name: string): string {
  const presentation = KIND_PRESENTATION[kind];
  return `${presentation.icon} ${presentation.label}${name ? ` · ${name}` : ""}`;
}

function customerName(input: NotificationCopyInput): string {
  const name = PAYMENT_TABS.has(input.kind)
    ? paymentCustomer(input.customer)
    : collapse(input.customer);
  if (name) return clip(name, 30);
  if (input.bookingId) return `Reserva #${input.bookingId}`;
  return "";
}

function bodyFor(input: NotificationCopyInput, nowMs: number): string {
  const when = scheduledWhen(input.day, input.time, nowMs);
  const cleaner = cleanerName(input.cleaner);
  const detail = usefulDetail(input.detail);
  const amount = collapse(input.amount);
  const source = paymentSource(input.detail);
  const rating =
    typeof input.rating === "number" && Number.isFinite(input.rating)
      ? `${input.rating}/5`
      : "";

  switch (input.kind) {
    case "otw":
      return joinBody([input.customer, when]) || FALLBACK_BODY;
    case "in":
      return joinBody([input.customer, when]) || FALLBACK_BODY;
    case "out":
      return joinBody([input.customer, "limpeza concluída"]) || FALLBACK_BODY;
    case "rem":
      return joinBody([when, input.service]) || FALLBACK_BODY;
    case "newb":
      return (
        joinBody([
          when,
          clip(input.service, 26),
          cleaner ? `com ${cleaner}` : "",
        ]) ||
        detail ||
        FALLBACK_BODY
      );
    case "unas":
      return when
        ? `${when} · toque para atribuir`
        : "Reserva sem profissional · atribua no app.";
    case "movu":
      return when
        ? `${when} · atribua outra profissional`
        : "A reserva ficou sem profissional · atribua no app.";
    case "mod": {
      const previous = previousWhen(input.prevDay, input.prevTime, input.day);
      if (when && previous) return `Agora ${when} · ${previous}`;
      if (when) return `Novo horário: ${when}`;
      return detail || "Novo horário confirmado. Toque para ver os detalhes.";
    }
    case "post": {
      const next = scheduledWhen(input.nextDay, null, nowMs);
      return next ? `Nova data: ${next}` : detail || "Aguardando a nova data do cliente.";
    }
    case "canc":
      return when
        ? `${when} · horário liberado na agenda`
        : "Horário liberado na agenda.";
    case "creq":
      return when
        ? `${when} · confirme ou recuse no app`
        : "Confirme ou recuse o cancelamento no app.";
    case "sreq":
      return when
        ? `${when} · combine o novo horário no app`
        : detail || "Cliente pediu uma mudança de horário.";
    case "noOtw":
      return when
        ? `${when} · ${cleaner || "Profissional"} ainda não marcou “a caminho”`
        : `${cleaner || "Profissional"} ainda não marcou “a caminho”.`;
    case "noIn":
      return when
        ? `${when} · ${cleaner || "Profissional"} não fez check-in`
        : `${cleaner || "Profissional"} não fez check-in.`;
    case "bdec":
      return when
        ? `${when} · ${cleaner ? `${cleaner} recusou` : "precisa de substituto"}`
        : cleaner
          ? `${cleaner} recusou · ache um substituto.`
          : "Precisa de substituto · abra a agenda.";
    case "acc":
      return when
        ? `${when} · ${cleaner || "profissional"} confirmou`
        : `${cleaner || "Profissional"} confirmou a reserva.`;
    case "chk":
      return when ? `${when} · limpeza finalizada` : "Limpeza finalizada e conferida.";
    case "lead":
      return [detail, cleaner ? `fonte: ${cleaner}` : ""].filter(Boolean).join(" · ");
    case "deact":
      return detail || "Cliente pediu para desativar a conta. Revise antes de excluir.";
    case "sys":
    case "other":
      return detail || "Atualização recebida do Booking Koala.";
    case "notice":
      return detail || "Toque para ler o aviso.";
    case "decl":
      return joinBody([amount, "atualize o cartão"]) || "Atualize o cartão do cliente.";
    case "card":
      return detail || "Cartão atualizado com sucesso.";
    case "cash":
      return joinBody([amount, "confirme o recebimento"]) || "Confirme o recebimento.";
    case "money":
      return joinBody([amount, "ainda falta receber"]) || "Ainda falta receber este valor.";
    case "tip":
      return joinBody([amount, cleaner ? `para ${cleaner}` : "gorjeta recebida"]) || "Gorjeta recebida.";
    case "inv":
      return joinBody([amount, "veja no Financeiro"]) || "Veja a fatura no Financeiro.";
    case "pay":
      return joinBody([amount, "veja no Financeiro"]) || "Veja o pagamento no Financeiro.";
    case "rcv":
      return joinBody([amount, source]) || "Pagamento recebido.";
    case "dep":
      return joinBody([amount, source ? `via ${source}` : ""]) || "Depósito na conta.";
    case "ref":
      return joinBody([amount, source ? `via ${source}` : ""]) || "Reembolso emitido.";
    case "rev":
    case "low":
      if (!detail) {
        return rating ? "Toque para ler a avaliação." : "Nova avaliação recebida.";
      }
      return joinBody([detail, cleaner ? `com ${cleaner}` : ""]);
    default:
      return detail || FALLBACK_BODY;
  }
}

export function tabForKind(kind: MessageKind): NotificationTab {
  return KIND_PRESENTATION[kind].tab;
}

export function buildNotificationCopy(
  input: NotificationCopyInput,
  nowMs: number = Date.now(),
): NotificationCopy {
  const presentation = KIND_PRESENTATION[input.kind];
  const name = customerName(input);
  const cleaner = cleanerName(input.cleaner);
  const rating =
    typeof input.rating === "number" && Number.isFinite(input.rating)
      ? `${input.rating}/5`
      : "";

  let title: string;

  if (input.kind === "notice") {
    title = `${presentation.icon} ${clip(input.customer || "Aviso da administração", 52)}`;
  } else if (input.kind === "rev" || input.kind === "low") {
    const label = `${presentation.label}${rating ? ` ${rating}` : ""}`;
    title = `${presentation.icon} ${label}${name ? ` · ${name}` : ""}`;
  } else if (input.kind === "otw" || input.kind === "in" || input.kind === "out") {
    const action =
      input.kind === "otw"
        ? "está a caminho"
        : input.kind === "in"
          ? "chegou"
          : "finalizou";
    const who = cleaner || "Cleaner";
    title = `${presentation.icon} ${who} ${action}`;
  } else {
    title = titleWith(input.kind, name);
  }

  if (title.length > 64) title = clip(title, 64);

  return {
    title,
    body: clip(bodyFor(input, nowMs), 150),
    tab: presentation.tab,
  };
}

export function notificationCopyForMessage(
  message: ParsedMessage,
  nowMs: number = Date.now(),
): NotificationCopy {
  return buildNotificationCopy(
    {
      kind: message.k,
      customer: message.cu,
      cleaner: message.who || message.bk?.pr?.[0],
      bookingId: message.bid,
      detail: message.d,
      amount: message.amt,
      rating: message.rt,
      day: message.bk?.day,
      time: message.bk?.st,
      prevDay: message.prev,
      prevTime: message.pst,
      nextDay: message.next,
      service: message.bk?.sv,
      atMs: message.t,
    },
    nowMs,
  );
}

export function notificationCopyForAlert(
  alert: AlertItem,
  nowMs: number = Date.now(),
): NotificationCopy {
  return buildNotificationCopy(
    {
      kind: alert.k,
      customer: alert.cu,
      cleaner: alert.w || alert.pr?.[0],
      bookingId: alert.b,
      detail: alert.d,
      amount: alert.amt,
      rating: alert.rt,
      day: alert.day,
      time: alert.st,
      prevDay: alert.prev,
      prevTime: alert.pst,
      nextDay: alert.next,
      service: alert.sv,
      atMs: alert.t,
    },
    nowMs,
  );
}

/** Adds the announcement icon to a custom admin title when it has none. */
export function withAnnouncementIcon(title: string): string {
  const text = collapse(title) || "Aviso da North Cleaning";
  return /^\p{Extended_Pictographic}/u.test(text) ? text : `📣 ${text}`;
}

export const ALERT_KIND_META = {
  newb: { label: "Reserva nova", tab: "a", hex: "#1F9D5A" },
  unas: { label: "Sem profissional", tab: "a", hex: "#E2701A" },
  movu: { label: "Foi para sem profissional", tab: "a", hex: "#E2701A" },
  mod: { label: "Reagendada / modificada", tab: "a", hex: "#E2701A" },
  post: { label: "Adiada pelo cliente", tab: "a", hex: "#E2701A" },
  canc: { label: "Cancelada", tab: "a", hex: "#D93636" },
  creq: { label: "Cliente quer cancelar", tab: "a", hex: "#D93636" },
  sreq: { label: "Pedido de mudança de horário", tab: "a", hex: "#E2701A" },
  noOtw: { label: "Não marcou On the way", tab: "a", hex: "#D93636" },
  noIn: { label: "Ninguém fez clock in", tab: "a", hex: "#D93636" },
  bdec: { label: "Profissional recusou", tab: "a", hex: "#D93636" },
  acc: { label: "Profissional aceitou", tab: "a", hex: "#1F9D5A" },
  chk: { label: "Checklist concluído", tab: "a", hex: "#1F9D5A" },
  deact: { label: "Cliente quer desativar conta", tab: "a", hex: "#D93636" },
  sys: { label: "Aviso do sistema", tab: "a", hex: "#64748B" },
  other: { label: "Outro aviso", tab: "a", hex: "#64748B" },
  decl: { label: "Cartão recusado", tab: "p", hex: "#D93636" },
  card: { label: "Cartão novo", tab: "p", hex: "#1F9D5A" },
  cash: { label: "Dinheiro/cheque", tab: "p", hex: "#E2701A" },
  money: { label: "Dinheiro a cobrar", tab: "p", hex: "#D93636" },
  tip: { label: "Gorjeta", tab: "p", hex: "#1F9D5A" },
  inv: { label: "Fatura", tab: "p", hex: "#0A7A92" },
  pay: { label: "Pagamento", tab: "p", hex: "#0A7A92" },
  rcv: { label: "Pagamento recebido", tab: "p", hex: "#1F9D5A" },
  dep: { label: "Depósito na conta", tab: "p", hex: "#0A7A92" },
  ref: { label: "Reembolso", tab: "p", hex: "#D93636" },
  rev: { label: "Review", tab: "r", hex: "#C99700" },
  low: { label: "Nota baixa", tab: "r", hex: "#D93636" },
  notice: { label: "Aviso da Administração", tab: "a", hex: "#0EC0E0" },
};
