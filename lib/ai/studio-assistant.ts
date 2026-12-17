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
  isVerifiedClient?: boolean;
  now?: number;
}

export const ASSISTANT_CONFIG = {
  threadTtlMs: 24 * 3600e3, // business thread stays "warm" for 24h
  humanCooldownMs: 30 * 60e3, // bot stays quiet this long after a human reply
  maxBotRepliesPerHour: 3,
  businessScore: 4, // strict threshold: unambiguous studio photography business required
  personalScore: 0, // score <= this -> personal (no AI needed)
  autoReplyMinConfidence: 0.85,
  inboxEntryMinConfidence: 0.85,
  aiDeadlineMs: 9000, // hard cap on any AI step so webhooks never hang
  maxReplyChars: 240,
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
  // Unambiguous LamSparks / photography buyer intent
  { id: "brand", re: /\b(lamsparks|osemene)\b/i, score: 4 },
  {
    id: "photo_core",
    re: /\b(photo\s?shoots?|photograph(?:y|ers?|ing)|portraits?|maternity\s+(?:shoot|session|photos?|pictures?)|newborn\s+(?:shoot|session|photos?|pictures?)|toddler\s+(?:shoot|session|photos?|pictures?)|family\s+(?:shoot|session|photos?|pictures?|portraits?)|head\s?shots?|bridal\s+(?:shoot|photos?|coverage)|pre[-\s]?wedding|wedding\s+(?:photography|photographer|coverage|shoot|packages?|photos?|pictures?)|event\s+(?:photography|photographer|coverage)|retouch(?:ed|ing)?|soft\s?cop(?:y|ies)|motherhood\s+bundle|enlargement)\b/i,
    score: 4,
    intent: "session_inquiry",
    intentWeight: 3,
  },
  {
    id: "booking_intent",
    re: /\b(?:book(?:ing)?|reserve|schedule|want\s+to\s+book|interested\s+in|looking\s+for|inquir(?:e|ing)\s+about)\b.{0,35}\b(?:shoot|session|photographer|photography|portraits?|maternity|newborn|toddler|family|wedding|event|headshots?)\b/i,
    score: 4,
    intent: "session_inquiry",
    intentWeight: 3,
  },
  {
    id: "studio_bank_ref",
    re: /\b(?:5601662438|lamsparks\s+photography|fidelity\s+bank)\b|\[Bank Transfer Receipt/i,
    score: 4,
    intent: "deposit_submission",
    intentWeight: 7,
  },
  {
    id: "abuja_shoot",
    re: /\b(?:abuja)\b.{0,25}\b(?:shoot|session|photographer|photography|portrait)\b|\b(?:shoot|session|portrait)\b.{0,25}\b(?:abuja)\b/i,
    score: 3,
    intent: "session_inquiry",
    intentWeight: 2,
  },
  // Weak commercial signals (only classify as business when combined with strong photography intent above)
  { id: "price", re: /\b(how\s+much|price|pricing|cost|rates?|packages?|quote)\b/i, score: 1, intent: "price_question", intentWeight: 4 },
  {
    id: "payment_words",
    re: /\b(deposit|proof\s+of\s+payment|payment\s+proof|bank\s+transfer)\b/i,
    score: 1,
    intent: "deposit_submission",
    intentWeight: 5,
  },
  {
    id: "reschedule",
    re: /\b(re-?schedule|postpone|change\s+(?:the\s+)?(?:shoot|session|booking)\s+date)\b/i,
    score: 1,
    intent: "rescheduling",
    intentWeight: 5,
  },
  { id: "availability", re: /\b(availability|open\s+slots?)\b/i, score: 1, intent: "availability", intentWeight: 4 },
  { id: "location", re: /\b(where\s+(?:is|are)\s+(?:your\s+)?studio|your\s+(?:studio\s+address|location\s+in\s+abuja))\b/i, score: 1, intent: "location", intentWeight: 4 },
  {
    id: "referral",
    re: /\b(referred|recommended\s+you|told\s+me\s+about\s+you|gave\s+me\s+your\s+number)\b/i,
    score: 1,
    intent: "referral",
    intentWeight: 4,
  },
  {
    id: "complaint",
    re: /\b(unhappy|disappointed|still\s+waiting|photos?\s+(?:is|are)\s+late|delayed?)\b/i,
    score: 1,
    intent: "complaint",
    intentWeight: 6,
  },
  // Strong Negative / Personal / Shopping / Vendor evidence
  { id: "family", re: /\b(mom|mum|dad|babe|sweetheart|darling|honey|my\s+love|bro|bros|sis|sister|brother|aunty|uncle|cousin|bestie)\b/i, score: -3 },
  {
    id: "daily_life",
    re: /\b(dinner|lunch|breakfast|groceries|church|pastor|gym|airtime|data\s+sub|send\s+me\s+(?:credit|momo|2k)|urgent\s+2k|are\s+you\s+home|where\s+are\s+you|call\s+me|am\s+in\s+\w+|see\s+you\s+later|how\s+far|idk\s+yet|yass+|abi)\b/i,
    score: -3,
  },
  {
    id: "vendor_or_spam",
    re: /chat\.whatsapp\.com\/|\b(declutter|thrift|preloved|boxers?|condoms?|for\s+sale|selling|waybill|dispatch|delivery\s+rider|same\s+price|discount\s+code|promo\s+code|pay\s+it\s+no\s+mind|automated\s+repl(?:y|ies)|please\s+help\s+(?:me\s+)?repost|join\s+my\s+whatsapp)\b/i,
    score: -4,
  },
];

const OTP_RE = /\b(otp|verification\s+code|one-?time\s+password|security\s+code|login\s+attempt|credit\s+alert|debit\s+alert|avail\s*bal)\b/i;
const ATTACHMENT_ONLY_RE =
  /^\[(?:Voice\s*\/\s*Audio\s*Note|Video\s*Attachment|Image\s*Attachment|Image\s*Receipt\s*Attached|Media\s*\/\s*Photo\s*Attachment|Document\s*Attachment|Sticker|Location\s*Shared)\]$/i;
const HARD_DISQUALIFIER_RE =
  /chat\.whatsapp\.com\/|\b(declutter|boxers?|condoms?|thrift|preloved|pay\s+it\s+no\s+mind|automated\s+repl(?:y|ies)|please\s+help\s+(?:me\s+)?repost|join\s+my\s+whatsapp)\b/i;
const CLOSER_RE =
  /^(?:ok(?:ay)?|k+|kk|oky|noted|noted\s+with\s+thanks|thanks?(?:\s+(?:you|u))?|thank\s+(?:you|u)|tnk\s+u|tnks|tnx|thx|thanx|alright|cool|nice|great|amen|got\s+it|will\s+do|i\s+am\s+(?:so\s+)?grateful|grateful|explain\s+more|tell\s+me\s+more|ok\s+cool|okay\s+cool|ok\s+no\s+problem|no\s+problem|never\s+mind|pay\s+it\s+no\s+mind|sorry|nothing|idk\s+yet|yh\s+you\s+can|hmmm+|yass+|lol|lmao|haha+|hahaha+|hi|hello|hey+|hii+|good\s+(?:morning|afternoon|evening|night))[\s!.,\u{1F44C}\u{1F44D}\u{1F64F}\u2764\u2728\u{1F60A}\u{1F5A4}\u{1F602}]*$/iu;
const ANSWER_RE = /^(?:yes|yeah|yep|sure|no|nope|nah|abi)[\s!.,]*$/i;

export function assess(
  text: string,
  ctx: { threadActive: boolean; isVerifiedClient?: boolean },
  th = { business: ASSISTANT_CONFIG.businessScore, personal: ASSISTANT_CONFIG.personalScore }
): Assessment {
  const normalized = text.replace(/\s+/g, " ").trim();
  const base = { intentScores: {} as Partial<Record<Intent, number>>, signals: [] as string[], usedAI: false };

  if (!normalized || OTP_RE.test(normalized)) {
    return { ...base, verdict: "automated", score: 0, confidence: 0.99, intent: null, ack: null };
  }

  // Raw media placeholders (voice note / video / sticker / image with no caption) or bare numbers ("6500") are NEVER new leads
  if (ATTACHMENT_ONLY_RE.test(normalized) || /^\d{1,7}$/.test(normalized)) {
    return { ...base, verdict: "personal", score: -2, confidence: 0.96, intent: null, ack: "closer" };
  }

  if (HARD_DISQUALIFIER_RE.test(normalized) && !/\b(lamsparks|osemene)\b/i.test(normalized)) {
    return { ...base, verdict: "personal", score: -4, confidence: 0.97, intent: null, ack: null };
  }

  const ack = !/[a-z0-9]/i.test(normalized) || CLOSER_RE.test(normalized) ? "closer" : ANSWER_RE.test(normalized) ? "answer" : null;
  if (ack) {
    return { ...base, verdict: "personal", score: 0, confidence: 0.92, intent: null, ack };
  }

  let score = 0;
  for (const r of RULES) {
    if (!r.re.test(normalized)) continue;
    score += r.score;
    base.signals.push(r.id);
    if (r.intent) base.intentScores[r.intent] = (base.intentScores[r.intent] ?? 0) + (r.intentWeight ?? 1);
  }
  if (ctx.threadActive && ctx.isVerifiedClient) {
    score += 1;
    base.signals.push("verified_active_thread");
  }

  const ranked = Object.entries(base.intentScores).sort((a, b) => (b[1] as number) - (a[1] as number));
  const intent = (ranked[0]?.[0] as Intent | undefined) ?? null;

  if (score >= th.business) {
    return { ...base, verdict: "business", score, confidence: Math.min(0.97, 0.65 + score * 0.06), intent, ack: null };
  }
  if (score <= th.personal) {
    return { ...base, verdict: "personal", score, confidence: Math.min(0.95, 0.72 + -score * 0.05), intent: null, ack: null };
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
  `Hello ${c.firstName}, thanks for reaching out! You can see rates and book in Abuja at ${c.facts.bookUrl}, or reply to chat with Osemene.`;

export const INTENT_POLICIES: Partial<Record<Intent, IntentPolicy>> = {
  price_question: {
    autonomy: "auto",
    useLLM: true,
    template: (c) =>
      `Hello ${c.firstName}, you can view our live rates and get an instant quote at ${c.facts.bookUrl}. Reply here if you'd like to talk to Osemene.`,
  },
  session_inquiry: { autonomy: "auto", useLLM: true, template: GENERIC },
  location: {
    autonomy: "auto",
    template: (c) =>
      `Hello ${c.firstName}, we shoot on-location across Abuja (no fixed studio). Share your plan at ${c.facts.bookUrl} and Osemene will take it from there.`,
  },
  referral: {
    autonomy: "auto",
    template: (c) =>
      `Hello ${c.firstName}, thank you for coming via a referral! Check our packages at ${c.facts.bookUrl}, or let me know if you'd like to talk to Osemene.`,
  },
  deposit_submission: {
    autonomy: "auto",
    minConfidence: 0.85,
    template: (c) =>
      `Hello ${c.firstName}, thank you for sending this. Our team will verify your transfer on ${OFFICIAL_STUDIO_BANK.bankName} and confirm your booking shortly.`,
  },
  availability: {
    autonomy: "draft",
    useLLM: true,
    template: (c) =>
      `Hello ${c.firstName}, you can view open dates at ${c.facts.bookUrl}. Osemene will confirm your slot personally.`,
  },
  rescheduling: {
    autonomy: "draft",
    template: (c) =>
      `Hello ${c.firstName}, share your new preferred day and time (or check ${c.facts.bookUrl}) and Osemene will confirm for you.`,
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
  return `You are LamSparks' WhatsApp concierge for Osemene in Abuja, Nigeria.
Write ONE crisp, warm WhatsApp reply (MAX 1 to 2 very short sentences, under 200 characters, plain text) to ${p.firstName}.
Match this brief style: "Hello ${p.firstName}, individual portraits start from ₦85,000. See packages and book at ${p.facts.bookUrl}, or reply to chat with Osemene."

FACTS (never invent anything outside these):
- On-location shoots across Abuja. There is NO fixed studio space or walk-in address. Never mention Maitama or any studio suite.
- Hours: 09:00-18:00 WAT, Mon-Sat
- Booking & rates: ${p.facts.bookUrl}
${p.facts.sessionsSummary ? `- Live starting rates:\n${p.facts.sessionsSummary}` : ""}

RULES:
1. Keep it ultra-brief — NO fluff, NO long intros. Max 220 characters.
2. Never say a date/slot is available or booked. Point to ${p.facts.bookUrl} or Osemene.
3. Never say a payment is confirmed or verified.
4. Only quote exact rates listed above. Never share bank details.
5. Detected intent: ${p.intent}

${hist ? `Recent chat:\n${hist}\n` : ""}Latest client message: "${p.text}"

Short reply text only:`;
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
  trace.push(`thread_active=${threadActive},verified=${Boolean(input.isVerifiedClient)}`);
  let a = assess(
    text,
    { threadActive, isVerifiedClient: Boolean(input.isVerifiedClient) },
    { business: cfg.businessScore, personal: cfg.personalScore }
  );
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

/**
 * Heavy Business-Only Gate for Inbound Channels (WhatsApp Baileys, Instagram Direct, Webhooks, Simulator).
 * Ensures ZERO personal/vendor/chit-chat/empty-media messages ever create Client or Conversation records.
 */
export async function evaluateInboxEligibility(
  input: InboundInput,
  opts: AssistantOptions = {}
): Promise<{ allowIntoInbox: boolean; decision: Decision }> {
  const decision = await handleInboundMessage(input, opts);

  // Verified booking / photography clients remain allowed in their active thread
  if (input.isVerifiedClient) {
    return { allowIntoInbox: true, decision };
  }

  // New / unverified contacts MUST pass high-confidence photography business triage
  const minConf = opts.autoReplyMinConfidence ?? ASSISTANT_CONFIG.inboxEntryMinConfidence;
  const allowIntoInbox =
    decision.assessment?.verdict === "business" && decision.confidence >= minConf;

  return { allowIntoInbox, decision };
}

export const ASSISTANT_FIXTURES: Array<{ text: string; thread: boolean; verified?: boolean; verdict: Verdict; intent?: Intent }> = [
  { text: "Hello, how much is a maternity shoot?", thread: false, verdict: "business", intent: "price_question" },
  { text: "Hi I paid the deposit for my photoshoot, sending Fidelity Bank receipt", thread: false, verdict: "business", intent: "deposit_submission" },
  { text: "how much", thread: false, verdict: "uncertain" },
  { text: "6500", thread: false, verdict: "personal" },
  { text: "[Voice / Audio Note]", thread: false, verdict: "personal" },
  { text: "For Condom Boxers", thread: false, verdict: "personal" },
  { text: "Sorry it's an automated reply. Pay it no mind", thread: false, verdict: "personal" },
  { text: "Okay\nCool", thread: false, verdict: "personal" },
  { text: "how much", thread: true, verified: true, verdict: "uncertain" },
  { text: "can we reschedule dinner tonight?", thread: false, verdict: "personal" },
  { text: "Am in Benin", thread: false, verdict: "personal" },
  { text: "Hi dear, how's your day", thread: false, verdict: "personal" },
  { text: "OTP 482910", thread: false, verdict: "automated" },
  { text: "Tnks", thread: false, verdict: "personal" },
];

export function runFixtures() {
  return ASSISTANT_FIXTURES.map((f) => {
    const a = assess(f.text, { threadActive: f.thread, isVerifiedClient: f.verified });
    return { ...f, got: a.verdict, gotIntent: a.intent, pass: a.verdict === f.verdict && (!f.intent || a.intent === f.intent) };
  });
}
