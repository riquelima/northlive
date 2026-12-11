export type CleaningStatus =
  | "sched"
  | "warn"
  | "otw"
  | "clean"
  | "done"
  | "late"
  | "nodata";

export type MessageKind =
  | "otw"
  | "noOtw"
  | "noIn"
  | "in"
  | "out"
  | "rem"
  | "newb"
  | "unas"
  | "movu"
  | "mod"
  | "post"
  | "canc"
  | "creq"
  | "sreq"
  | "bdec"
  | "acc"
  | "chk"
  | "lead"
  | "deact"
  | "sys"
  | "other"
  | "decl"
  | "card"
  | "cash"
  | "money"
  | "tip"
  | "inv"
  | "pay"
  | "rcv"
  | "dep"
  | "ref"
  | "rev"
  | "low"
  | "notice";

export interface RawEmailInput {
  id: string;
  subject: string;
  from?: string;
  internalDateMs?: number;
  plainBody?: string | null;
  htmlBody?: string | null;
}

export interface ParsedBooking {
  id: string;
  cu: string; // Customer Name
  ph: string; // Customer Phone
  day: string; // MM/DD/YYYY in America/New_York
  st: number | null; // Start minutes from midnight
  en: number | null; // End minutes from midnight
  ad: string; // Address
  sv: string; // Service
  fq: string; // Frequency
  pr: string[]; // Professionals
  to: string; // TOTAL string (e.g. "$271.40")
  pm: string; // Payment Method
}

export type LeadCallStatus =
  | "queued"
  | "calling"
  | "answered"
  | "transferred"
  | "booked"
  | "declined"
  | "no_answer"
  | "busy"
  | "failed";

export interface LeadCallInfo {
  status: LeadCallStatus;
  at: number;
  sid?: string; // ElevenLabs conversation id
  callSid?: string; // Twilio call SID
  note?: string;
}

export interface ParsedMessage {
  id: string;
  t: number; // Timestamp ms
  k: MessageKind;
  s: string; // Subject snippet
  who?: string;
  bid?: string;
  cu?: string;
  d?: string;
  amt?: string;
  rt?: number | null;
  prev?: string;
  pst?: number | null;
  next?: string;
  bk?: ParsedBooking;
  full?: number;
  pv?: number;
  ph?: string; // Customer phone in E.164 when the source carries one
  call?: LeadCallInfo;
}

export interface ScheduledBooking {
  k: string; // bookingId|MM/DD/YYYY or rec|...
  id: string;
  day: string; // MM/DD/YYYY
  st: number | null;
  en: number | null;
  cu: string;
  ph?: string;
  ad?: string;
  sv?: string;
  fq?: string;
  pr?: string[];
  to?: string;
  pm?: string;
  cf?: number; // Confirmation timestamp ms
  unas?: number; // 1 if unassigned
  rec?: number; // 1 if fixed recurring or projected future recurring slot
  src?: "email" | "recurring" | "projected" | "post";
  gone?: "moved" | "cx" | "post";
  why?: string;
}

export interface StatusEvent {
  b: string; // bookingId
  day: string; // MM/DD/YYYY
  k: "otw" | "noOtw" | "noIn" | "in" | "out";
  w: string; // Cleaner name
  t: number; // Timestamp ms
}

export interface AlertItem {
  id: string; // Gmail message ID
  t: number; // Timestamp ms
  k: MessageKind;
  cu: string;
  w: string; // Cleaner/provider
  b: string; // Booking ID
  d: string; // Detail description
  rt?: number | null; // Review rating
  amt: string; // Formatted amount e.g. "$271.40"
  day?: string; // Scheduled day in MM/DD/YYYY when the e-mail carries booking details
  st?: number | null; // Scheduled start in minutes from midnight
  sv?: string; // Service name
  pr?: string[]; // Assigned professionals
  prev?: string; // Previous day for reschedules
  pst?: number | null; // Previous start time
  next?: string; // New day for postponed bookings
}

export interface LeadItem {
  id: string;
  t: number;
  cu: string; // Display name, e.g. "N. O."
  who: string; // Source, e.g. Thumbtack
  d: string; // Summary of what the lead asked for
  s: string; // Original subject
  ph?: string; // Customer phone in E.164
  call?: LeadCallInfo;
}

export interface ProviderProgress {
  w: string;
  otw?: number;
  in?: number;
  out?: number;
}

export interface ComputedStatus {
  st: CleaningStatus;
  ps: ProviderProgress[];
  noOtw: number;
  noIn: number;
  late: number | null;
  work: number | null;
}

export type PaymentMethodOption =
  | "Zelle"
  | "Venmo"
  | "Square"
  | "Dinheiro"
  | "Cheque"
  | "Cartão";

export interface ManualPaymentEntry {
  a: string; // Decimal amount string e.g. "185.00"
  v: PaymentMethodOption | string;
  t: number;
}

export interface PaymentItemView {
  amt: string;
  d: string; // Method / source
  cu: string;
  t: number;
  man?: number;
}

export interface PaymentMatchResult {
  ok: 0 | 1; // 1 = exact or manual, 0 = surname-only match ("confira")
  p: PaymentItemView[];
}

export interface RecurringRule {
  id: string;
  cu: string;
  wd: number; // 0 (Sun) - 6 (Sat)
  st: number; // Minutes from midnight
  en?: number | null;
  pr?: string;
  ad?: string;
  sv?: string;
}

export interface ManagedUser {
  email: string;
  passwordHash: string;
  role: "admin" | "team";
  createdAt: number;
}

export interface ManagedUserPublic {
  email: string;
  role: "admin" | "team";
  createdAt: number;
}

export type BookingConfirmationStatus = "confirmed" | "cancelled";

export interface BookingConfirmation {
  status: BookingConfirmationStatus;
  by: string;
  at: number;
}

export interface ActivityItem {
  id: string;
  at: number;
  actor: string;
  action: string;
  detail: string;
}

export interface NorthLivePersistedState {
  gmailConnected: boolean;
  gmailEmail: string | null;
  lastSyncAt: number | null;
  lastFullSyncAt: number | null;
  lastSyncStatus: "idle" | "syncing" | "ok" | "error";
  lastSyncError: string | null;
  updatedAt?: number;
  messages: Record<string, ParsedMessage>;
  teams: Record<string, string>;
  recurring: RecurringRule[];
  paidManual: Record<string, ManualPaymentEntry>;
  hiddenBookings: Record<string, 1 | -1>;
  confirmations: Record<string, BookingConfirmation>;
  commissionPct?: number;
  activity?: ActivityItem[];
}

export interface UserSession {
  email: string;
  role: "admin" | "team";
  exp: number;
}

export interface WebPushSubscriptionJSON {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushSubscriptionRecord {
  endpoint: string;
  subscription: WebPushSubscriptionJSON;
  userEmail: string;
  userRole: "admin" | "team";
  userAgent?: string;
  updatedAt: number;
}

