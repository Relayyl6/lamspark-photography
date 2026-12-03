/**
 * studio-assistant.ts
 *
 * Layered decision pipeline sitting on top of `lib/ai/service.ts`:
 *   gates -> evidence scoring -> (AI only if unsure) -> policy -> grounded reply -> validator
 *
 * Separates CLASSIFICATION from DECISION AUTONOMY:
 * a message can be studio business and still not deserve an automated reply
 * (complaints, rescheduling, slot availability, human already active in the chat).
 */

import {
  callGemini,
  classifyInboundMessageWithMultiAI,
  isStopOptOutMessage,
  OFFICIAL_STUDIO_BANK,
  type MessageTriageLabel,
} from "./service";

export type Intent = MessageTriageLabel | "availability" | "location";
export type Verdict = "business" | "personal" | "automated" | "uncertain";
export type ActionType = "ignore" | "opt_out" | "auto_reply" | "draft_for_staff" | "escalate";

export interface ChatTurn {
  direction: string; // "inbound" | "outbound"
  body: string;
}

export interface ConversationState {
  mode: "bot" | "human" | "paused";
  lastBusinessAt?: number;
  lastHumanReplyAt?: number;
  botReplyTimes: number[];
}

export interface Assessment {
  verdict: Verdict;
  score: number;
  confidence: number;
  intent: Intent | null;
  intentScores: Partial<Record<Intent, number>>;
  signals: string[];
  ack: "closer" | "answer" | null;
  usedAI: boolean;
}

export interface Decision {
  action: ActionType;
  reason: string;
  intent: Intent | null;
  confidence: number;
  reply?: string;
  trace: string[];
  assessment?: Assessment;
  statePatch: Partial<ConversationState>;
}

export interface InboundInput {
  text: string;
  clientName?: string;
  history?: ChatTurn[];
  state: ConversationState;
  now?: number;
}

export const ASSISTANT_CONFIG = {
  threadTtlMs: 24 * 3600e3, // business thread stays "warm" for 24h
  humanCooldownMs: 30 * 60e3, // bot stays quiet this long after a human reply
  maxBotRepliesPerHour: 3,
  businessScore: 3, // score >= this -> business (no AI needed)
  personalScore: 0, // score <= this -> personal (no AI needed)
  autoReplyMinConfidence: 0.8,
  aiDeadlineMs: 9000, // hard cap on any AI step so webhooks never hang
  maxReplyChars: 500,
};

export interface AssistantOptions extends Partial<typeof ASSISTANT_CONFIG> {
  onDecision?: (d: Decision, input: InboundInput) => void | Promise<void>;
}

interface Rule {
  id: string;
  re: RegExp; // always word-bounded; never plain .includes()
  score: number;
  intent?: Intent;
  intentWeight?: number;
}

export const RULES: Rule[] = [
  // Strong photography / LamSparks evidence
  { id: "brand", re: /\b(lamsparks|osemene)\b/i, score: 4 },
  {
    id: "photo_core",
    re: /\b(photo\s?shoots?|photograph(?:y|ers?)|portraits?|maternity|newborn|head\s?shots?|bridal|pre[-\s]?wedding|retouch\w*|motherhood\s+bundle)\b/i,
    score: 4,
    intent: "session_inquiry",
    intentWeight: 2,
  },
  {
    id: "booking",
    re: /\bbook(?:ing|ed)?\b.{0,25}\b(?:date|slot|shoot|session|deposit)\b/i,
    score: 3,
    intent: "session_inquiry",
    intentWeight: 2,
  },
  {
    id: "bank_ref",
    re: /\b(fidelity|5601662438)\b|\[Bank Transfer Receipt/i,
    score: 4,
    intent: "deposit_submission",
    intentWeight: 7,
  },
  // Medium evidence (needs company or active thread)
  {
    id: "photo_soft",
    re: /\b(weddings?|shoot|session|gallery|outfits?|backdrop|coverage|family\s+pictures?|toddler\s+shoot|birthday\s+shoot)\b/i,
    score: 2,
    intent: "session_inquiry",
    intentWeight: 1,
  },
  {
    id: "payment_words",
    re: /\b(deposit|proof\s+of\s+payment|payment\s+proof|i\s+(?:have\s+|just\s+)?(?:paid|transferred|sent\s+(?:the\s+)?(?:money|transfer)))\b/i,
    score: 2,
    intent: "deposit_submission",
    intentWeight: 5,
  },
  {
    id: "referral",
    re: /\b(referred|recommended\s+you|told\s+me\s+about\s+you|gave\s+me\s+your\s+number)\b/i,
    score: 2,
    intent: "referral",
    intentWeight: 4,
  },
  // Weak evidence: only counts with photography terms or live thread
  { id: "price", re: /\b(how\s+much|price|pricing|cost|rates?|packages?|quote)\b/i, score: 1, intent: "price_question", intentWeight: 4 },
  { id: "reschedule", re: /\b(re-?schedule|postpone|change\s+(?:the\s+)?date|another\s+day|different\s+date)\b/i, score: 1, intent: "rescheduling", intentWeight: 5 },
  { id: "availability", re: /\b(available|availability|open\s+slots?)\b/i, score: 1, intent: "availability", intentWeight: 4 },
  { id: "location", re: /\b(where\s+(?:is|are)\s+(?:you|your\s+studio)|your\s+(?:studio|location|address))\b/i, score: 1, intent: "location", intentWeight: 4 },
  {
    id: "complaint",
    re: /\b(unhappy|disappointed|still\s+waiting|photos?\s+(?:is|are)\s+late|delay(?:ed)?|not\s+what\s+i\s+(?:asked|expected))\b/i,
    score: 1,
    intent: "complaint",
    intentWeight: 6,
  },
  // Negative / Personal evidence
  { id: "family", re: /\b(mom|mum|dad|babe|darling|sweetheart|bro|sis|aunty|uncle|cousin)\b/i, score: -2 },
  {
    id: "daily_life",
    re: /\b(dinner|lunch|groceries|church|gym|airtime|send\s+me\s+credit|are\s+you\s+home|where\s+are\s+you|call\s+me|am\s+in\s+\w+)\b/i,
    score: -2,
  },
  { id: "vendor_noise", re: /\b(declutter|for\s+sale|discount\s+code|promo\s+code)\b/i, score: -2 },
];

const OTP_RE = /\b(otp|verification\s+code|one-?time\s+password|security\s+code|login\s+attempt)\b/i;
const CLOSER_RE =
  /^(?:ok(?:ay)?|k+|kk|oky|noted|thanks?(?:\s+(?:you|u))?|thank\s+(?:you|u)|tnks|tnx|thx|thanx|alright|cool|nice|great|amen|got\s+it|will\s+do|i\s+am\s+(?:so\s+)?grateful|grateful|explain\s+more|tell\s+me\s+more|ok\s+cool|okay\s+cool|hi|hello|hey+|hii+|good\s+(?:morning|afternoon|evening|night))[\s!.,\u{1F44C}\u{1F44D}\u{1F64F}\u2764\u2728\u{1F60A}\u{1F5A4}]*$/iu;
const ANSWER_RE = /^(?:yes|yeah|yep|sure|no|nope|nah)[\s!.,]*$/i;

export function assess(
  text: string,
  ctx: { threadActive: boolean },
  th = { business: ASSISTANT_CONFIG.businessScore, personal: ASSISTANT_CONFIG.personalScore }
): Assessment {
  const base = { intentScores: {} as Partial<Record<Intent, number>>, signals: [] as string[], usedAI: false };

  if (OTP_RE.test(text)) {
    return { ...base, verdict: "automated", score: 0, confidence: 0.99, intent: null, ack: null };
  }

  const ack = !/[a-z0-9]/i.test(text) || CLOSER_RE.test(text) ? "closer" : ANSWER_RE.test(text) ? "answer" : null;
  if (ack) {
    return { ...base, verdict: "personal", score: 0, confidence: 0.9, intent: null, ack };
  }

  let score = 0;
  for (const r of RULES) {
    if (!r.re.test(text)) continue;
    score += r.score;
    base.signals.push(r.id);
    if (r.intent) base.intentScores[r.intent] = (base.intentScores[r.intent] ?? 0) + (r.intentWeight ?? 1);
  }
  if (ctx.threadActive) {
    score += 2;
    base.signals.push("active_thread");
  }

  const ranked = Object.entries(base.intentScores).sort((a, b) => (b[1] as number) - (a[1] as number));
  const intent = (ranked[0]?.[0] as Intent | undefined) ?? null;

  if (score >= th.business) {
    return { ...base, verdict: "business", score, confidence: Math.min(0.97, 0.6 + score * 0.07), intent, ack: null };
  }
  if (score <= th.personal) {
    return { ...base, verdict: "personal", score, confidence: Math.min(0.95, 0.7 + -score * 0.05), intent: null, ack: null };
  }
  return { ...base, verdict: "uncertain", score, confidence: 0.5, intent, ack: null };
}

function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error("deadline exceeded")), ms)),
  ]);
}

async function resolveUncertain(a: Assessment, text: string, history: ChatTurn[], ms: number): Promise<Assessment> {
  try {
    const r = await withDeadline(classifyInboundMessageWithMultiAI(text, history), ms);
    const label = r.label as Intent;
    return {
      ...a,
      usedAI: true,
      verdict: r.category === "business" ? "business" : r.category === "automated" ? "automated" : "personal",
      confidence: r.confidence,
      intent: r.isBusiness ? (label === "personal" || label === "spam" ? a.intent ?? "session_inquiry" : label) : null,
      signals: [...a.signals, `ai:${r.aiConsensus?.agreeingModels ?? 0}/${r.aiConsensus?.totalModels ?? 0}`],
    };
  } catch {
    return { ...a, usedAI: true, verdict: "personal", confidence: 0.55, intent: null, signals: [...a.signals, "ai_failed"] };
  }
}

interface Facts {
  siteUrl: string;
  bookUrl: string;
  sessionsSummary: string;
  allowedAmounts: Set<number>;
}
interface ReplyCtx {
  firstName: string;
  facts: Facts;
}
interface IntentPolicy {
  autonomy: "auto" | "draft" | "escalate";
  minConfidence?: number;
  useLLM?: boolean;
  template?: (c: ReplyCtx) => string;
}

const GENERIC = (c: ReplyCtx) =>
  `Hello ${c.firstName}, welcome to LamSparks Photography in Abuja! You can explore collections, see live starting rates and reserve a shoot date at ${c.facts.bookUrl}. Reply here if you'd like to speak directly with Osemene.`;

export const INTENT_POLICIES: Partial<Record<Intent, IntentPolicy>> = {
  price_question: {
    autonomy: "auto",
    useLLM: true,
    template: (c) =>
      `Hello ${c.firstName}! You can see our live starting rates and build an instant estimate at ${c.facts.bookUrl}. Reply here if you'd like to speak with Osemene directly.`,
  },
  session_inquiry: { autonomy: "auto", useLLM: true, template: GENERIC },
  location: {
    autonomy: "auto",
    template: (c) =>
      `Hello ${c.firstName}! LamSparks shoots on location across Abuja (homes, outdoor venues and arranged spaces), so we come to you. Tell us your idea at ${c.facts.bookUrl} and Osemene will take it from there.`,
  },
  referral: {
    autonomy: "auto",
    template: (c) =>
      `Hello ${c.firstName}, thank you for coming to us through a referral, it means a lot! You can see our collections and rates at ${c.facts.bookUrl}. Osemene is happy to chat directly too.`,
  },
  deposit_submission: {
    autonomy: "auto",
    minConfidence: 0.85,
    template: (c) =>
      `Hello ${c.firstName}! Thank you for sending this through. Our team will manually verify your transfer against our ${OFFICIAL_STUDIO_BANK.bankName} account and confirm your booking shortly.`,
  },
  availability: {
    autonomy: "draft",
    useLLM: true,
    template: (c) =>
      `Hello ${c.firstName}, you can see live open dates at ${c.facts.bookUrl}. Osemene will confirm your preferred slot personally.`,
  },
  rescheduling: {
    autonomy: "draft",
    template: (c) =>
      `Hello ${c.firstName}, we'd be happy to look at a new date. Share your preferred day and time (or check ${c.facts.bookUrl}) and Osemene will confirm availability.`,
  },
  complaint: {
    autonomy: "escalate",
    template: (c) =>
      `Hello ${c.firstName}, thank you for telling us. I've flagged this for Osemene so she can look into it personally and respond shortly.`,
  },
};
const DEFAULT_POLICY: IntentPolicy = { autonomy: "draft", template: GENERIC };

async function loadFacts(): Promise<Facts> {
  let siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://lamsparks.vercel.app";
  let sessionsSummary = "";
  const allowedAmounts = new Set<number>();
  try {
    const { getSiteUrl } = await import("@/lib/metadata");
    siteUrl = getSiteUrl();
  } catch {}
  try {
    const { getLiveSessionTypes } = await import("@/lib/catalog/live");
    const live = (await getLiveSessionTypes()) as Record<string, any>;
    sessionsSummary = Object.values(live)
      .filter((s) => s.slug !== "not-sure")
      .map((s) => {
        const rate = s.promoPrice ?? s.fromPrice;
        if (rate) allowedAmounts.add(Number(rate));
        return `- ${s.title}: ${rate ? `from ₦${Number(rate).toLocaleString()}` : "custom quote"} (delivery: ${s.standardDeliveryDays})`;
      })
      .join("\n");
  } catch {}
  return { siteUrl, bookUrl: `${siteUrl}/book`, sessionsSummary, allowedAmounts };
}

function firstNameOf(full?: string): string {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  const honorific = /^(?:dr|mr|mrs|ms|miss|prof|engr|chief|pastor|alhaji|hajiya)\.?$/i;
  const raw = parts.length >= 2 && honorific.test(parts[0]) ? `${parts[0]} ${parts[1]}` : parts[0] ?? "";
  return raw.replace(/[^a-zA-Z.'\-\s]/g, "").trim() || "there";
}

export function validateReply(reply: string, facts: Facts, maxChars: number): string[] {
  const v: string[] = [];
  if (reply.length < 10) v.push("too_short");
  if (reply.length > maxChars) v.push("too_long");
  if (/\b(?:maitama|guzape)\b|(?:our|private)\s+studio\b|studio\s+suite/i.test(reply)) v.push("invented_location");
  if (
    /\b(deposit|payment|transfer)\b[^.!?]{0,40}\b(confirmed|verified|successful)\b|\b(confirmed|verified)\b[^.!?]{0,40}\b(deposit|payment|transfer)\b/i.test(
      reply
    )
  ) {
    v.push("claims_payment_confirmed");
  }
  if (/\b(?:is|are)\s+(?:available|open|free)\b|slot\s+is\s+(?:yours|booked|reserved)|you'?re\s+(?:booked|all\s+set)/i.test(reply)) {
    v.push("promises_slot");
  }
  for (const m of reply.matchAll(/₦\s?([\d,]+)/g)) {
    const n = Number(m[1].replace(/,/g, ""));
    if (!facts.allowedAmounts.has(n)) v.push(`unknown_amount:${n}`);
  }
  for (const m of reply.matchAll(/https?:\/\/[^\s)]+/g)) {
    if (!m[0].startsWith(facts.siteUrl)) v.push("foreign_url");
  }
  for (const m of reply.matchAll(/\b\d{10}\b/g)) {
    if (m[0] !== OFFICIAL_STUDIO_BANK.accountNumber) v.push("unknown_account_number");
  }
  if ((reply.match(/\*/g) ?? []).length > 4) v.push("markdown_noise");
  return v;
}

function buildPrompt(p: { intent: Intent; text: string; history: ChatTurn[]; firstName: string; facts: Facts }): string {
  const hist = p.history
    .slice(-6)
    .map((h) => `${h.direction === "outbound" ? "LamSparks" : "Client"}: ${h.body}`)
    .join("\n");
  return `You are LamSparks' WhatsApp concierge for Osemene's photography brand in Abuja, Nigeria.
Write ONE warm, concise reply (2 to 4 short sentences, plain text) to ${p.firstName}.

FACTS (never invent anything outside these):
- On-location shoots across Abuja. There is NO fixed studio space or walk-in address. Never mention Maitama or any studio suite.
- Hours: 09:00-18:00 WAT, Monday-Saturday
- Booking and instant estimate: ${p.facts.bookUrl}
${p.facts.sessionsSummary ? `- Live starting rates:\n${p.facts.sessionsSummary}` : ""}

RULES:
1. Never say a date or slot is available or booked. Point to ${p.facts.bookUrl} or say Osemene will confirm.
2. Never say a payment is confirmed or verified.
3. Only quote rates listed above, exactly. Never share bank details.
4. Leave room to speak with Osemene directly.
5. Detected intent: ${p.intent}

${hist ? `Recent conversation:\n${hist}\n` : ""}Latest client message: "${p.text}"

Reply text only:`;
}

async function generateReply(
  p: { intent: Intent; text: string; history: ChatTurn[]; firstName: string; facts: Facts },
  policy: IntentPolicy,
  cfg: typeof ASSISTANT_CONFIG
): Promise<{ text: string; source: "llm" | "template"; violations: string[] }> {
  const fallback = (policy.template ?? GENERIC)({ firstName: p.firstName, facts: p.facts });
  if (!policy.useLLM) return { text: fallback, source: "template", violations: [] };
  try {
    const raw = await withDeadline(callGemini([{ parts: [{ text: buildPrompt(p) }] }], cfg.aiDeadlineMs), cfg.aiDeadlineMs);
    const text = raw.trim().replace(/^["']|["']$/g, "");
    const violations = validateReply(text, p.facts, cfg.maxReplyChars);
    return violations.length === 0 ? { text, source: "llm", violations } : { text: fallback, source: "template", violations };
  } catch {
    return { text: fallback, source: "template", violations: ["llm_failed"] };
  }
}

export async function handleInboundMessage(input: InboundInput, opts: AssistantOptions = {}): Promise<Decision> {
  const { onDecision, ...overrides } = opts;
  const cfg = { ...ASSISTANT_CONFIG, ...overrides };
  const now = input.now ?? Date.now();
  const text = input.text.trim();
  const history = input.history ?? [];
  const state = input.state;
  const trace: string[] = [];

  const finish = async (d: Omit<Decision, "trace" | "statePatch"> & { statePatch?: Partial<ConversationState> }): Promise<Decision> => {
    const out: Decision = { ...d, trace, statePatch: d.statePatch ?? {} };
    try {
      await onDecision?.(out, input);
    } catch {}
    return out;
  };

  if (isStopOptOutMessage(text)) {
    trace.push("gate:opt_out");
    return finish({ action: "opt_out", reason: "Client sent STOP.", intent: null, confidence: 0.99, statePatch: { mode: "paused" } });
  }

  if (state.mode !== "bot") {
    trace.push(`gate:mode=${state.mode}`);
    return finish({ action: "ignore", reason: `Conversation is in ${state.mode} mode.`, intent: null, confidence: 1 });
  }
  if (state.lastHumanReplyAt && now - state.lastHumanReplyAt < cfg.humanCooldownMs) {
    trace.push("gate:human_cooldown");
    return finish({ action: "ignore", reason: "A person replied recently; bot stays quiet.", intent: null, confidence: 1 });
  }

  const threadActive = !!state.lastBusinessAt && now - state.lastBusinessAt < cfg.threadTtlMs;
  trace.push(`thread_active=${threadActive}`);
  let a = assess(text, { threadActive }, { business: cfg.businessScore, personal: cfg.personalScore });
  trace.push(`rules: score=${a.score} signals=[${a.signals.join(",")}] verdict=${a.verdict}`);

  if (a.verdict === "automated") {
    return finish({ action: "ignore", reason: "Automated code or system message.", intent: null, confidence: a.confidence, assessment: a });
  }

  if (a.ack === "closer") {
    return finish({
      action: "ignore",
      reason: threadActive ? "Closing acknowledgment inside a business thread; no reply needed." : "Casual message; no reply needed.",
      intent: null,
      confidence: a.confidence,
      assessment: a,
    });
  }
  if (a.ack === "answer") {
    if (!threadActive) {
      return finish({ action: "ignore", reason: "Bare yes/no with no live thread.", intent: null, confidence: a.confidence, assessment: a });
    }
    return finish({
      action: "draft_for_staff",
      reason: "Short answer inside a live thread; a person should read it in context.",
      intent: null,
      confidence: 0.6,
      assessment: a,
      statePatch: { lastBusinessAt: now },
    });
  }

  if (a.verdict === "uncertain") {
    a = await resolveUncertain(a, text, history, cfg.aiDeadlineMs);
    trace.push(`ai: verdict=${a.verdict} conf=${a.confidence} intent=${a.intent}`);
  }
  if (a.verdict !== "business") {
    return finish({ action: "ignore", reason: "Not studio business (fail closed).", intent: null, confidence: a.confidence, assessment: a });
  }

  const intent: Intent = a.intent ?? "session_inquiry";
  const policy = INTENT_POLICIES[intent] ?? DEFAULT_POLICY;
  const patch: Partial<ConversationState> = { lastBusinessAt: now };
  trace.push(`intent=${intent} autonomy=${policy.autonomy}`);

  const recent = state.botReplyTimes.filter((t) => now - t < 3600e3);
  if (policy.autonomy === "auto" && recent.length >= cfg.maxBotRepliesPerHour) {
    trace.push("gate:rate_limit");
    return finish({
      action: "draft_for_staff",
      reason: "Bot reply limit reached for this hour.",
      intent,
      confidence: a.confidence,
      assessment: a,
      statePatch: patch,
    });
  }

  const facts = await loadFacts();
  const gen = await generateReply({ intent, text, history, firstName: firstNameOf(input.clientName), facts }, policy, cfg);
  trace.push(`reply source=${gen.source}${gen.violations.length ? ` violations=[${gen.violations.join(",")}]` : ""}`);

  if (policy.autonomy === "escalate") {
    return finish({
      action: "escalate",
      reason: "Needs the owner personally. Draft holding reply attached.",
      intent,
      confidence: a.confidence,
      reply: gen.text,
      assessment: a,
      statePatch: patch,
    });
  }
  const needed = policy.minConfidence ?? cfg.autoReplyMinConfidence;
  if (policy.autonomy === "draft" || a.confidence < needed) {
    return finish({
      action: "draft_for_staff",
      reason: policy.autonomy === "draft" ? "This intent always gets human review." : `Confidence ${a.confidence.toFixed(2)} below ${needed}.`,
      intent,
      confidence: a.confidence,
      reply: gen.text,
      assessment: a,
      statePatch: patch,
    });
  }

  return finish({
    action: "auto_reply",
    reason: "High-confidence, low-risk intent.",
    intent,
    confidence: a.confidence,
    reply: gen.text,
    assessment: a,
    statePatch: { ...patch, botReplyTimes: [...recent, now] },
  });
}

export const ASSISTANT_FIXTURES: Array<{ text: string; thread: boolean; verdict: Verdict; intent?: Intent }> = [
  { text: "Hello, how much is a maternity shoot?", thread: false, verdict: "business", intent: "price_question" },
  { text: "Hi I paid the deposit for my shoot, sending screenshot", thread: false, verdict: "business", intent: "deposit_submission" },
  { text: "how much", thread: false, verdict: "uncertain" },
  { text: "how much", thread: true, verdict: "business", intent: "price_question" },
  { text: "can we reschedule dinner tonight?", thread: false, verdict: "personal" },
  { text: "Am in Benin", thread: false, verdict: "personal" },
  { text: "Hi dear, how's your day", thread: false, verdict: "personal" },
  { text: "OTP 482910", thread: false, verdict: "automated" },
  { text: "Tnks", thread: false, verdict: "personal" },
];

export function runFixtures() {
  return ASSISTANT_FIXTURES.map((f) => {
    const a = assess(f.text, { threadActive: f.thread });
    return { ...f, got: a.verdict, gotIntent: a.intent, pass: a.verdict === f.verdict && (!f.intent || a.intent === f.intent) };
  });
}
