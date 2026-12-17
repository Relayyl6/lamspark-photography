import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

export type MessageCategory = "business" | "personal" | "automated";

export type MessageTriageLabel =
  | "price_question"
  | "session_inquiry"
  | "rescheduling"
  | "referral"
  | "complaint"
  | "personal"
  | "deposit_submission"
  | "spam";

export interface ModelVote {
  model: string;
  category: MessageCategory;
  label: MessageTriageLabel;
  isBusiness: boolean;
  confidence: number;
  reasoning: string;
}

export interface TriageResult {
  category: MessageCategory;
  isBusiness: boolean;
  label: MessageTriageLabel;
  confidence: number;
  suggestedAction: string;
  summary: string;
  highlightAlert?: string | null;
  aiConsensus?: {
    totalModels: number;
    agreeingModels: number;
    agreementPercentage: number;
    consensusSummary: string;
    modelVotes: ModelVote[];
  };
}

export interface ScreenshotCheckResult {
  detectedAmount: number | null;
  detectedDate: string | null;
  detectedReference: string | null;
  detectedSender: string | null;
  expectedAmount: number;
  amountMatches: boolean;
  notes: string;
}

export interface ReceiptAnalysisResult {
  success: boolean;
  extractedAmount: number | null;
  detectedBank: string | null;
  recipientBank: string | null;
  recipientAccount: string | null;
  recipientName: string | null;
  senderName: string | null;
  reference: string | null;
  date: string | null;
  confidence: "high" | "medium" | "low" | "none";
  humanVerificationRequired: true;
  summary: string;
  accountingCheck?: AccountingVerificationResult;
  error?: string;
}

export interface AccountingVerificationResult {
  expectedAmount: number;
  extractedAmount: number | null;
  status: "exact_match" | "full_session_paid" | "shortfall" | "beneficiary_mismatch" | "duplicate_reference" | "unverified";
  amountMatches: boolean;
  isOfficialAccount: boolean;
  shortfall: number;
  surplus: number;
  badge: {
    label: string;
    variant: "success" | "warning" | "danger" | "info";
  };
  notes: string;
}

export const OFFICIAL_STUDIO_BANK = {
  bankName: "Fidelity Bank",
  accountNumber: "5601662438",
  accountName: "Lamsparks Photography",
};

// User specification: "USE THE BEST MODELS FIRST AND THE SECOND BEST AND REST AS PER BACKUP"
const GEMINI_MODELS_FALLBACK_CHAIN = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.1-pro-preview",
  "gemini-pro-latest",
  "gemini-flash-latest",
];

function getApiKey(): string {
  const key = process.env.GOOGLE_AI_API_KEY;
  if (!key) {
    throw new Error("GOOGLE_AI_API_KEY environment variable is not configured.");
  }
  return key;
}

/**
 * Universal Gemini API caller with automatic fallback across the model hierarchy
 * and a hard wall-clock deadline cap across the entire chain.
 */
export async function callGemini(contents: any[], totalBudgetMs: number = 9500): Promise<string> {
  const apiKey = getApiKey();
  const startedAt = Date.now();
  let lastError: Error | null = null;

  for (const model of GEMINI_MODELS_FALLBACK_CHAIN) {
    const remainingMs = totalBudgetMs - (Date.now() - startedAt);
    if (remainingMs <= 400) break;

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents,
          generationConfig: {
            temperature: 0.1,
          },
        }),
        signal: AbortSignal.timeout(Math.min(5000, remainingMs)),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Model ${model} returned ${response.status}: ${errorText}`);
      }

      const data = await response.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) {
        return text;
      }
    } catch (err: unknown) {
      lastError = err instanceof Error ? err : new Error(String(err));
      // Continue to next model in fallback chain within budget
    }
  }

  throw lastError || new Error("All Gemini models in fallback chain failed.");
}

/**
 * Multimodal OCR & Receipt Inspector using Gemini Vision
 * Extracts bank transfer details strictly from customer screenshots.
 * Checks receiving bank against Lamsparks Photography Fidelity Bank account (5601662438).
 */
export async function analyzeReceiptWithGemini(
  base64Image: string,
  mimeType: string = "image/png"
): Promise<ReceiptAnalysisResult> {
  try {
    const prompt = `You are a financial verification OCR assistant for LamSparks Photography (Abuja, Nigeria).
Analyze this Nigerian bank transfer receipt/screenshot.
Extract only what is clearly and visibly present. Do not guess or fabricate information.
Return strict JSON format without Markdown formatting:
{
  "amount": number or null (integer in Naira if clearly stated, otherwise null),
  "bank": string or null (name of sending bank if visible, otherwise null),
  "recipientBank": string or null (name of receiving bank e.g. Fidelity Bank, otherwise null),
  "recipientAccount": string or null (account number of beneficiary if visible, otherwise null),
  "recipientName": string or null (name of beneficiary e.g. Lamsparks Photography, otherwise null),
  "sender": string or null (name of sender if visible, otherwise null),
  "reference": string or null (transaction/session reference ID if clearly visible, otherwise null),
  "date": string or null (date of transaction if visible, otherwise null),
  "confidence": "high" | "medium" | "low",
  "summary": string (concise objective factual description of what was extracted)
}`;

    const contents = [
      {
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Image,
            },
          },
        ],
      },
    ];

    const rawJson = await callGemini(contents);
    const cleaned = rawJson.replace(/```json/g, "").replace(/```/g, "").trim();
    const parsed = JSON.parse(cleaned);

    const extractedAmount = typeof parsed.amount === "number" ? parsed.amount : null;
    const recipientBank = typeof parsed.recipientBank === "string" ? parsed.recipientBank : null;
    const recipientAccount = typeof parsed.recipientAccount === "string" ? parsed.recipientAccount : null;
    const recipientName = typeof parsed.recipientName === "string" ? parsed.recipientName : null;

    return {
      success: true,
      extractedAmount,
      detectedBank: typeof parsed.bank === "string" ? parsed.bank : null,
      recipientBank,
      recipientAccount,
      recipientName,
      senderName: typeof parsed.sender === "string" ? parsed.sender : null,
      reference: typeof parsed.reference === "string" ? parsed.reference : null,
      date: typeof parsed.date === "string" ? parsed.date : null,
      confidence: parsed.confidence || "medium",
      humanVerificationRequired: true, // HARD RULE: AI never confirms deposit alone
      summary: parsed.summary || "Receipt analyzed. Staff confirmation required.",
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      extractedAmount: null,
      detectedBank: null,
      recipientBank: null,
      recipientAccount: null,
      recipientName: null,
      senderName: null,
      reference: null,
      date: null,
      confidence: "none",
      humanVerificationRequired: true,
      summary: "Automated OCR could not extract receipt details. Studio staff must manually inspect screenshot and input verified bank reference.",
      error: errorMsg,
    };
  }
}

/**
 * Intelligent Accounting Verification
 * Checks:
 * 1. Shortfall (underpayment) vs Expected Deposit
 * 2. 100% Full Session Payment (covers full price)
 * 3. Beneficiary mismatch (did client pay into wrong bank instead of Fidelity 5601662438?)
 */
export function verifyDepositAccounting(
  analysis: Partial<ReceiptAnalysisResult>,
  expectedDeposit: number,
  fullTotal?: number
): AccountingVerificationResult {
  const extracted = analysis.extractedAmount ?? null;
  const recipBank = (analysis.recipientBank || "").toLowerCase();
  const recipAcc = (analysis.recipientAccount || "").replace(/\D/g, "");
  const recipName = (analysis.recipientName || "").toLowerCase();

  // 1. Check Beneficiary Account
  let isOfficialAccount = true;
  let beneficiaryMismatch = false;

  if (recipAcc && recipAcc !== OFFICIAL_STUDIO_BANK.accountNumber) {
    isOfficialAccount = false;
    beneficiaryMismatch = true;
  } else if (recipBank && !recipBank.includes("fidelity") && !recipName.includes("lamsparks")) {
    // If bank is explicitly stated and not Fidelity or Lamsparks
    isOfficialAccount = false;
    beneficiaryMismatch = true;
  }

  if (beneficiaryMismatch) {
    return {
      expectedAmount: expectedDeposit,
      extractedAmount: extracted,
      status: "beneficiary_mismatch",
      amountMatches: false,
      isOfficialAccount: false,
      shortfall: 0,
      surplus: 0,
      badge: {
        label: "🚨 Beneficiary Mismatch",
        variant: "danger",
      },
      notes: `Receipt shows transfer to ${analysis.recipientBank || "Unknown Bank"} (Acc: ${analysis.recipientAccount || "Unclear"}). Does NOT match official Fidelity Bank account 5601662438 (Lamsparks Photography).`,
    };
  }

  // 2. If amount wasn't cleanly extracted
  if (extracted === null || isNaN(extracted)) {
    return {
      expectedAmount: expectedDeposit,
      extractedAmount: null,
      status: "unverified",
      amountMatches: false,
      isOfficialAccount,
      shortfall: expectedDeposit,
      surplus: 0,
      badge: {
        label: "⚠️ Manual Audit Required",
        variant: "warning",
      },
      notes: "Could not cleanly detect numeric amount from screenshot. Studio staff must manually check bank statement.",
    };
  }

  // 3. Full Session Payment (covers entire photoshoot total)
  if (fullTotal && extracted >= fullTotal) {
    return {
      expectedAmount: expectedDeposit,
      extractedAmount: extracted,
      status: "full_session_paid",
      amountMatches: true,
      isOfficialAccount,
      shortfall: 0,
      surplus: extracted - fullTotal,
      badge: {
        label: "⭐ 100% Full Payment",
        variant: "info",
      },
      notes: `Full session payment detected (₦${extracted.toLocaleString()}). Exceeds required deposit and covers entire ₦${fullTotal.toLocaleString()} session fee. Balance remaining at shoot: ₦0.`,
    };
  }

  // 4. Exact Deposit Match
  const diff = extracted - expectedDeposit;
  if (Math.abs(diff) < 10) {
    return {
      expectedAmount: expectedDeposit,
      extractedAmount: extracted,
      status: "exact_match",
      amountMatches: true,
      isOfficialAccount,
      shortfall: 0,
      surplus: 0,
      badge: {
        label: "✅ Exact Deposit Match",
        variant: "success",
      },
      notes: `Extracted ₦${extracted.toLocaleString()} matches expected deposit of ₦${expectedDeposit.toLocaleString()} exactly.`,
    };
  }

  // 5. Shortfall (underpayment)
  if (extracted < expectedDeposit) {
    const deficit = expectedDeposit - extracted;
    return {
      expectedAmount: expectedDeposit,
      extractedAmount: extracted,
      status: "shortfall",
      amountMatches: false,
      isOfficialAccount,
      shortfall: deficit,
      surplus: 0,
      badge: {
        label: `⚠️ Shortfall (Deficit: ₦${deficit.toLocaleString()})`,
        variant: "warning",
      },
      notes: `Payment shortfall: Client paid ₦${extracted.toLocaleString()}, but required deposit is ₦${expectedDeposit.toLocaleString()}. Deficit of ₦${deficit.toLocaleString()} remaining.`,
    };
  }

  // 6. Overpayment on Deposit
  return {
    expectedAmount: expectedDeposit,
    extractedAmount: extracted,
    status: "exact_match",
    amountMatches: true,
    isOfficialAccount,
    shortfall: 0,
    surplus: diff,
    badge: {
      label: `✅ Deposit Covered (+₦${diff.toLocaleString()})`,
      variant: "success",
    },
    notes: `Extracted ₦${extracted.toLocaleString()} exceeds required deposit of ₦${expectedDeposit.toLocaleString()} by ₦${diff.toLocaleString()}.`,
  };
}

/**
 * Editorial Studio Response Drafter
 * Drafts bespoke, warm, magazine-editorial replies for staff to review in Studio Inbox.
 */
export async function draftEditorialReply(
  incomingMessage: string,
  clientName: string = "Friend",
  sessionType: string = "portrait"
): Promise<string> {
  const prompt = `You are the executive studio assistant for LamSparks Photography Abuja, owned by Osemene.
The brand voice is: warm, refined, editorial, gentle, calm, like a luxury art magazine.
NEVER sound like a fast-food delivery service or chatbot. Do not mention countdowns, carts, or rigid bots.
Client Name: ${clientName}
Session Interest: ${sessionType}
Client's Message: "${incomingMessage}"

Draft a short, elegant, warm response (2 to 4 sentences) for the studio team to send on WhatsApp.`;

  const contents = [{ parts: [{ text: prompt }] }];
  return await callGemini(contents);
}

/**
 * Background AI Helper 1: Inbox Triage
 * Analyzes client inbound message and suggests a categorization label and summary.
 * Client NEVER talks to AI directly. Output is presented only to studio team in human inbox.
 */
const STOP_OPT_OUT_REGEX =
  /^(?:stop|unsubscribe)(?:\s+(?:all|messages|messaging|texts|sending(?:\s+me)?(?:\s+messages|\s+texts)?|please))*[.!]*$/i;

const EXPLICIT_PHOTOGRAPHY_REGEX =
  /\b(lamsparks|osemene|photo\s?shoots?|photograph(?:y|ers?|ing)|portraits?|maternity\s+(?:shoot|session|photos?|pictures?)|newborn\s+(?:shoot|session|photos?|pictures?)|toddler\s+(?:shoot|session|photos?|pictures?)|family\s+(?:shoot|session|photos?|pictures?|portraits?)|wedding\s+(?:photography|photographer|coverage|shoot|packages?|photos?|pictures?)|traditional\s+wedding\s+(?:coverage|shoot|photography)|bridal\s+(?:shoot|photos?|coverage)|pre[-\s]?wedding|event\s+(?:photography|photographer|coverage)|head\s?shots?|editorial\s+shoot|birthday\s+(?:photo)?shoot|motherhood\s+bundle|shoot\s+date|book\s+(?:a\s+)?(?:photo\s?shoot|session)|booking\s+deposit|session\s+(?:rate|rates|price|package|packages)|retouch(?:ed|ing)?|edited\s+(?:gallery|pictures|photos)|outdoor\s+shoot|fidelity\s*bank|5601662438)\b|\[Bank Transfer Receipt/i;

const ATTACHMENT_ONLY_REGEX =
  /^\[(?:Voice\s*\/\s*Audio\s*Note|Video\s*Attachment|Image\s*Attachment|Image\s*Receipt\s*Attached|Media\s*\/\s*Photo\s*Attachment|Document\s*Attachment|Sticker|Location\s*Shared)\]$/i;

const NON_STUDIO_SPAM_OR_VENDOR_REGEX =
  /chat\.whatsapp\.com\/|\b(declutter|thrift|preloved|boxers?|condoms?|for\s+sale|waybill|dispatch\s+rider|delivery\s+rider|same\s+price|pay\s+it\s+no\s+mind|automated\s+repl(?:y|ies)|please\s+help\s+(?:me\s+)?repost|join\s+my\s+whatsapp|urgent\s+2k|send\s+me\s+(?:credit|momo)|credit\s+alert|debit\s+alert|avail\s*bal)\b/i;

const NON_ACTIONABLE_REGEX =
  /^(?:ok|okay|k|kk|oky|alright|alright\s+then|noted|cool|nice|fine|sure|yes|yeah|yep|no|nah|nope|tnks|tnx|thx|thanx|thanks|thank\s+you|thank\s+u|tnk\s+u|grateful|i\s+am\s+(?:so\s+)?grateful|noted\s+with\s+thanks|hi|hey|hello|heyy+|hii+|yo|sup|what'?s\s+up|how\s+far|good\s+(?:morning|afternoon|evening|night)|morning|afternoon|evening|amen|congrats|congratulations|wow|lol|lmao|haha+|hahaha+|explain\s+more|tell\s+me\s+more|now\*?|you'?re\s+welcome|no\s+worries|no\s+problem|ok\s+no\s+problem|never\s+mind|ok\s+cool|okay\s+cool|alright\s+cool|nothing|idk\s+yet|yh\s+you\s+can|hmmm+|yass+|abi|sorry)[\s!.,👌👍🙏❤️🖤✨😊😂😍]*$/iu;

export function isStopOptOutMessage(text: string): boolean {
  return STOP_OPT_OUT_REGEX.test(text.replace(/\s+/g, " ").trim());
}

export function isNonActionableOrCasualMessage(text: string): boolean {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return true;
  if (isStopOptOutMessage(normalized)) return false;
  if (ATTACHMENT_ONLY_REGEX.test(normalized)) return true;
  // Pure numeric strings (e.g. "6500") without booking/photography keywords are non-studio chat
  if (/^\d{1,7}$/.test(normalized)) return true;
  // Emoji / punctuation only
  if (!/[a-z0-9]/i.test(normalized)) return true;
  if (NON_ACTIONABLE_REGEX.test(normalized)) return true;
  if (NON_STUDIO_SPAM_OR_VENDOR_REGEX.test(normalized) && !/\b(lamsparks|osemene)\b/i.test(normalized)) {
    return true;
  }
  const words = normalized.split(/\s+/);
  // Short ambiguous 1-3 word messages without explicit photography terms
  if (words.length <= 3 && !EXPLICIT_PHOTOGRAPHY_REGEX.test(normalized)) {
    return true;
  }
  return false;
}

export function hasExplicitPhotographySignal(text: string): boolean {
  return EXPLICIT_PHOTOGRAPHY_REGEX.test(text);
}

/**
 * Background AI Helper 1: Inbox Triage & Business vs. Personal Classifier
 * Protects privacy: fails closed toward `personal` (`isBusiness: false`) unless there
 * is clear photography/booking/deposit intent for LamSparks Photography.
 */
export function triageInboundMessage(messageText: string): TriageResult {
  const trimmed = messageText.trim();
  const lower = trimmed.toLowerCase();

  // 0. Explicit STOP / Opt-Out
  if (isStopOptOutMessage(trimmed)) {
    return {
      category: "automated",
      isBusiness: false,
      label: "spam",
      confidence: 0.99,
      suggestedAction: "Client opted out via STOP. Pause automation and respect opt-out.",
      summary: "SMS/WhatsApp opt-out command (STOP).",
      highlightAlert: "🛑 Opt-Out (STOP)",
    };
  }

  // 0b. Pure acknowledgments, emojis, bare greetings & 1-2 word casual texts never trigger AI auto-replies
  if (isNonActionableOrCasualMessage(trimmed)) {
    return {
      category: "personal",
      isBusiness: false,
      label: "personal",
      confidence: 0.95,
      suggestedAction: "Casual acknowledgment or short greeting without studio booking context.",
      summary: "Casual message or acknowledgment — no automated reply needed.",
      highlightAlert: "👤 Casual / No Reply",
    };
  }

  // 1. Automated System Notifications & OTPs
  if (
    lower.includes("otp") ||
    lower.includes("verification code") ||
    lower.includes("one-time password") ||
    lower.includes("authorization code") ||
    lower.includes("security code") ||
    lower.includes("login attempt")
  ) {
    return {
      category: "automated",
      isBusiness: false,
      label: "spam",
      confidence: 0.99,
      suggestedAction: "Automated verification / system security code. Filtered from client queue.",
      summary: "Automated OTP or security code.",
      highlightAlert: "🤖 Automated Code / OTP",
    };
  }

  // 2. Deposit Submission & Payment Reporting (require LamSparks / photography / Fidelity 5601662438 context)
  if (
    /\b(?:5601662438|lamsparks\s+photography)\b|\[Bank Transfer Receipt/i.test(trimmed) ||
    (/\b(fidelity|deposit|proof\s+of\s+payment|payment\s+proof|bank\s+transfer|paid|transfer|transferred|receipt)\b/i.test(trimmed) &&
      EXPLICIT_PHOTOGRAPHY_REGEX.test(trimmed))
  ) {
    return {
      category: "business",
      isBusiness: true,
      label: "deposit_submission",
      confidence: 0.96,
      suggestedAction: "Check deposit queue to inspect payment screenshot against Fidelity Bank statement (5601662438).",
      summary: "Client reporting bank transfer/deposit payment for photography.",
      highlightAlert: "📸 Deposit / Payment Reported",
    };
  }

  // 3. Price & Package Inquiries (strictly requires explicit photography/studio context)
  if (
    /\b(how\s+much|price|pricing|cost|rates?|fees?|packages?|quote)\b/i.test(trimmed) &&
    EXPLICIT_PHOTOGRAPHY_REGEX.test(trimmed)
  ) {
    return {
      category: "business",
      isBusiness: true,
      label: "price_question",
      confidence: 0.93,
      suggestedAction: "Direct client to booking estimator or share catalog starting rates.",
      summary: "Client inquiring about photography package pricing and fees.",
      highlightAlert: "💰 Pricing Inquiry",
    };
  }

  // 4. Rescheduling & Date Changes (strictly requires shoot/session/booking/LamSparks context)
  if (
    /\b(reschedule|postpone|change\s+(?:my\s+|the\s+)?(?:shoot|session|booking)\s+date|another\s+day|different\s+date)\b/i.test(trimmed) &&
    /\b(shoot|session|booking|portrait|maternity|newborn|toddler|family|wedding|lamsparks|osemene)\b/i.test(trimmed)
  ) {
    return {
      category: "business",
      isBusiness: true,
      label: "rescheduling",
      confidence: 0.91,
      suggestedAction: "Check 48-hour policy window and studio calendar availability.",
      summary: "Client requesting shoot date change or rescheduling.",
      highlightAlert: "📅 Rescheduling Request",
    };
  }

  // 5. Complaints & Issues (requires photo/session/gallery/delivery context)
  if (
    /\b(unhappy|disappointed|delayed?|still\s+waiting)\b/i.test(trimmed) &&
    /\b(photo|photos|pictures|gallery|shoot|session|retouch|editing|delivery|lamsparks|osemene)\b/i.test(trimmed)
  ) {
    return {
      category: "business",
      isBusiness: true,
      label: "complaint",
      confidence: 0.89,
      suggestedAction: "Route immediately to Osemene (Owner) for personal, prioritized response.",
      summary: "Client expressing concern regarding shoot or photo delivery.",
      highlightAlert: "⚠️ Client Feedback / Attention Needed",
    };
  }

  // 6. Referrals (strictly photography buyer referrals)
  if (
    /\b(referred|recommended|told\s+me\s+about\s+you|gave\s+me\s+your\s+number)\b/i.test(trimmed) &&
    (/\b(shoot|session|photo|portrait|wedding|maternity|family|newborn|lamsparks|osemene|book)\b/i.test(trimmed))
  ) {
    return {
      category: "business",
      isBusiness: true,
      label: "referral",
      confidence: 0.87,
      suggestedAction: "Note referral source and warmly welcome to LamSparks.",
      summary: "Client referred for a photography session.",
      highlightAlert: "🤝 Client Referral",
    };
  }

  // 7. Explicit Photography Studio & Booking Intent (Word-bounded only; zero loose substring matching)
  if (EXPLICIT_PHOTOGRAPHY_REGEX.test(trimmed)) {
    return {
      category: "business",
      isBusiness: true,
      label: "session_inquiry",
      confidence: 0.88,
      suggestedAction: "Review session specifics and guide through personal booking journey.",
      summary: "Explicit photography session enquiry.",
      highlightAlert: "📸 Studio Inquiry",
    };
  }

  // 8. Personal Chit-Chat, Family & Friends Vocabulary
  const personalKeywords = [
    "mom",
    "dad",
    "babe",
    "sweetheart",
    "darling",
    "bro",
    "brother",
    "sis",
    "sister",
    "cousin",
    "aunty",
    "uncle",
    "dinner",
    "lunch",
    "food",
    "are you home",
    "pick up",
    "groceries",
    "where are you",
    "see you later",
    "call me",
    "call when you see this",
    "how was your day",
    "good night",
    "happy birthday bro",
    "gym",
    "church",
    "how far",
    "send me credit",
    "urgent 2k",
    "oya na",
  ];

  const isPersonal = personalKeywords.some((pk) => lower.includes(pk));
  if (isPersonal) {
    return {
      category: "personal",
      isBusiness: false,
      label: "personal",
      confidence: 0.92,
      suggestedAction: "Personal text from friend/family. Excluded from client workflow.",
      summary: "Non-business personal contact or family chat.",
      highlightAlert: "👤 Personal / Non-Studio",
    };
  }

  // 9. Short ambiguous greetings without studio context
  const wordCount = lower.split(/\s+/).length;
  if (wordCount <= 3 && (lower === "hey" || lower === "hello" || lower === "hi" || lower === "what's up" || lower === "good morning" || lower === "good afternoon")) {
    return {
      category: "personal",
      isBusiness: false,
      label: "personal",
      confidence: 0.7,
      suggestedAction: "Casual greeting with no studio booking context. Placed in personal review.",
      summary: "Casual greeting without booking context.",
      highlightAlert: "💬 Casual Greeting",
    };
  }

  // 10. Default Fail-Closed (NEVER assume ambiguous non-photography messages are clients)
  return {
    category: "personal",
    isBusiness: false,
    label: "personal",
    confidence: 0.72,
    suggestedAction: "No explicit photography or booking context detected. Kept out of automated client replies.",
    summary: "Non-studio or ambiguous chat — skipped from automated sales replies.",
    highlightAlert: "👤 Personal / Filtered",
  };
}

/**
 * Multi-Model AI Consensus Classifier
 * Runs several independent frontier/flash AI models across a single message, gathers
 * their individual judgments, and computes a robust smart consensus.
 *
 * User specification: "incorporate actual AI models i.e. several running through a single message
 * to class it into any of business or personal and then make a conclusion smartly based on each of their responses."
 */
export const CLASSIFICATION_ENSEMBLE_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
];

export async function classifyInboundMessageWithMultiAI(
  messageText: string,
  recentHistory?: Array<{ direction: string; body: string }>
): Promise<TriageResult> {
  const cleanText = messageText.trim();
  if (!cleanText || isStopOptOutMessage(cleanText) || isNonActionableOrCasualMessage(cleanText)) {
    return triageInboundMessage(cleanText);
  }

  const historyBlock =
    recentHistory && recentHistory.length > 0
      ? `\nRecent conversation context:\n${recentHistory
          .slice(-4)
          .map((h) => `- ${h.direction === "outbound" ? "PhoneOwner" : "Contact"}: "${h.body.slice(0, 140)}"`)
          .join("\n")}\n`
      : "";

  const prompt = `You are a STRICT privacy-first firewall classifier for Osemene (founder of LamSparks Photography in Abuja, Nigeria).
CRITICAL CONTEXT: Osemene connects her personal WhatsApp & Instagram accounts. Over 90% of incoming messages are PERSONAL friends, family, clothing/declutter/food/dispatch vendors, group reposts, voice notes, or social chatter — NOT photography clients. Any mistake leaks private chats into her studio CRM!
${historyBlock}
Classify this newly received message:
"${cleanText}"

STRICT RULES (FAIL CLOSED TOWARD "personal"):
- Mark "category": "business" and "isBusiness": true ONLY IF the sender is clearly contacting LamSparks Photography as a photography client/lead (or continuing an active photography shoot booking): asking about photoshoots, portraits, maternity/newborn/toddler/family/wedding/event photography coverage, photography packages/rates, booking/rescheduling a photoshoot date, edited photo delivery, or sending a shoot deposit transfer.
- Mark "category": "personal" and "isBusiness": false for EVERYTHING ELSE:
  * Shopping / vendor / declutter / thrift / merchandise / delivery chats (e.g. "For Condom Boxers", "6500", "Same price", "Am in Benin", "Sorry it's an automated reply. Pay it no mind")
  * Friend / family conversations, slang, voice notes, stickers, videos without photo-booking captions, WhatsApp group invites / repost requests ("Please help me repost")
  * Acknowledgments, greetings, vague or short replies ("Okay Cool", "Nothing", "Yass", "Ok no problem", "I am so grateful", "Explain more", "Alright")
  * Test messages ("Still testing", "Not Maitama")
- Mark "category": "automated" and "isBusiness": false for OTPs, bank/security alerts, system codes, or STOP opt-outs.

Determine:
1. category: "business" | "personal" | "automated"
2. label: "session_inquiry" | "price_question" | "deposit_submission" | "rescheduling" | "complaint" | "referral" | "personal" | "spam"
3. isBusiness: boolean (true ONLY for explicit photography/booking business, otherwise false)
4. confidence: number between 0 and 1
5. reasoning: 1 concise sentence explaining your conclusion

Respond ONLY in strict JSON:
{"category": "personal", "label": "personal", "isBusiness": false, "confidence": 0.95, "reasoning": "..."}`;

  const apiKey = getApiKey();
  const votes: ModelVote[] = [];

  // Query multiple actual Gemini models in parallel
  const calls = CLASSIFICATION_ENSEMBLE_MODELS.map(async (model) => {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 200 },
        }),
        signal: AbortSignal.timeout(7500),
      });

      if (!res.ok) return null;
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) return null;

      const cleanJson = rawText.replace(/```json/g, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleanJson);

      const category = (parsed.category || "personal").toLowerCase() as MessageCategory;
      const isBusiness = parsed.isBusiness !== undefined ? Boolean(parsed.isBusiness) && category === "business" : category === "business";
      const label = (parsed.label || (isBusiness ? "session_inquiry" : "personal")) as MessageTriageLabel;
      const confidence = typeof parsed.confidence === "number" ? parsed.confidence : 0.85;
      const reasoning = parsed.reasoning || "Classified by AI model.";

      return {
        model,
        category,
        label,
        isBusiness,
        confidence,
        reasoning,
      } as ModelVote;
    } catch {
      return null;
    }
  });

  const results = await Promise.all(calls);
  for (const r of results) {
    if (r) votes.push(r);
  }

  // Graceful fallback to strict rule-based triage if network AI calls fail
  if (votes.length === 0) {
    return triageInboundMessage(cleanText);
  }

  // Synthesize Smart Consensus (FAIL CLOSED: require strict business majority & high confidence)
  let businessVotes = 0;
  let personalVotes = 0;
  let automatedVotes = 0;

  for (const v of votes) {
    if (v.category === "personal") personalVotes++;
    else if (v.category === "automated") automatedVotes++;
    else businessVotes++;
  }

  const businessAvgConf =
    businessVotes > 0
      ? votes.filter((v) => v.category === "business").reduce((a, b) => a + b.confidence, 0) / businessVotes
      : 0;

  const majorityCategory: MessageCategory =
    automatedVotes >= businessVotes && automatedVotes > personalVotes
      ? "automated"
      : businessVotes > personalVotes &&
        businessVotes > automatedVotes &&
        (votes.length === 1 ? businessAvgConf >= 0.9 : businessVotes >= 2 && businessAvgConf >= 0.85)
      ? "business"
      : "personal";

  const isBusiness = majorityCategory === "business";
  const agreeingVotes = votes.filter((v) => v.category === majorityCategory);
  const totalAgreed = agreeingVotes.length;
  const agreementPct = Math.round((totalAgreed / votes.length) * 100);

  // Pick the winning label from agreeing models with highest confidence
  agreeingVotes.sort((a, b) => b.confidence - a.confidence);
  const winner = agreeingVotes[0] || votes[0];
  const avgConfidence =
    agreeingVotes.reduce((acc, v) => acc + v.confidence, 0) / agreeingVotes.length;

  // Derive suggested action and highlight alert
  let suggestedAction = winner.reasoning;
  let highlightAlert = isBusiness ? "📸 Studio Client Lead" : "👤 Personal Contact";

  if (winner.label === "deposit_submission") {
    suggestedAction = "Check deposit queue to inspect payment screenshot against Fidelity Bank statement (5601662438).";
    highlightAlert = "📸 Deposit / Payment Reported";
  } else if (winner.label === "price_question") {
    suggestedAction = "Direct client to two-step estimate builder or share catalog starting rates.";
    highlightAlert = "💰 Pricing Inquiry";
  } else if (winner.label === "rescheduling") {
    suggestedAction = "Check 48-hour policy window and studio calendar availability.";
    highlightAlert = "📅 Rescheduling Request";
  } else if (winner.label === "complaint") {
    suggestedAction = "Route immediately to Osemene (Owner) for personal, prioritized response.";
    highlightAlert = "⚠️ Client Attention Needed";
  } else if (winner.label === "referral") {
    suggestedAction = "Note referral source and warmly welcome to LamSparks.";
    highlightAlert = "🤝 Client Referral";
  } else if (!isBusiness) {
    suggestedAction = "Personal or non-studio text. Filtered from client queue to protect studio privacy.";
    highlightAlert = majorityCategory === "automated" ? "🤖 Automated Code / OTP" : "👤 Personal / Filtered";
  }

  const consensusSummary = `${totalAgreed}/${votes.length} models agreed (${agreementPct}% consensus): ${winner.reasoning}`;

  return {
    category: majorityCategory,
    isBusiness,
    label: winner.label,
    confidence: Number(avgConfidence.toFixed(2)),
    suggestedAction,
    summary: winner.reasoning,
    highlightAlert,
    aiConsensus: {
      totalModels: votes.length,
      agreeingModels: totalAgreed,
      agreementPercentage: agreementPct,
      consensusSummary,
      modelVotes: votes,
    },
  };
}

/**
 * Background AI Helper 2: Deposit Screenshot Checking
 * Strictly adheres to Hard Rule #1: The AI NEVER confirms or records a deposit.
 * It solely highlights whether expected fields match for human review.
 */
export function checkDepositScreenshot(
  extractedText: string,
  expectedDepositAmount: number
): ScreenshotCheckResult {
  const amountRegex = /(?:₦|ngn|naira|\b)?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?|[0-9]{4,9})\b/gi;
  const matches = Array.from(extractedText.matchAll(amountRegex));

  let detectedAmount: number | null = null;
  for (const m of matches) {
    const cleaned = m[1].replace(/,/g, "");
    const parsed = parseFloat(cleaned);
    if (!isNaN(parsed) && parsed >= 10000 && parsed <= 5000000) {
      if (detectedAmount === null || Math.abs(parsed - expectedDepositAmount) < Math.abs(detectedAmount - expectedDepositAmount)) {
        detectedAmount = parsed;
      }
    }
  }

  const refRegex = /\b(?:ref|reference|session|txn|trans id|id)[:\s]*([a-z0-9\-_]{8,35})\b/i;
  const refMatch = extractedText.match(refRegex);
  const detectedReference = refMatch ? refMatch[1] : null;

  const dateRegex = /\b([0-9]{1,2}[\/\-\.][0-9]{1,2}[\/\-\.][0-9]{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+[0-9]{1,2},?\s+[0-9]{4})\b/i;
  const dateMatch = extractedText.match(dateRegex);
  const detectedDate = dateMatch ? dateMatch[1] : null;

  const amountMatches = detectedAmount !== null && Math.abs(detectedAmount - expectedDepositAmount) < 1;

  let notes = "";
  if (amountMatches) {
    notes = `Extracted amount ₦${detectedAmount?.toLocaleString()} matches expected deposit ₦${expectedDepositAmount.toLocaleString()}.`;
  } else if (detectedAmount !== null) {
    notes = `Attention: Extracted amount ₦${detectedAmount.toLocaleString()} differs from expected deposit ₦${expectedDepositAmount.toLocaleString()}.`;
  } else {
    notes = "Could not cleanly detect numeric amount from screenshot. Manual human verification required.";
  }

  return {
    detectedAmount,
    detectedDate,
    detectedReference,
    detectedSender: null,
    expectedAmount: expectedDepositAmount,
    amountMatches,
    notes,
  };
}

/**
 * Generates a grounded WhatsApp auto-reply for LamSparks Photography when a conversation
 * is in AI Mode (`state === 'bot'`) and the incoming message is classified as studio business.
 * Reads live rates from Neon (`getLiveSessionTypes`) and never auto-confirms bank deposits.
 */
export async function generateStudioAutoReply(params: {
  clientName: string;
  incomingText: string;
  triage: TriageResult;
  recentHistory?: Array<{ direction: string; body: string }>;
}): Promise<string> {
  const { getLiveSessionTypes } = await import("@/lib/catalog/live");
  const { getSiteUrl } = await import("@/lib/metadata");

  const nameParts = (params.clientName || "").trim().split(/\s+/).filter(Boolean);
  const honorifics = /^(?:dr|mr|mrs|ms|miss|prof|engr|chief|pastor|alhaji|hajiya)\.?$/i;
  const rawFirst =
    nameParts.length >= 2 && honorifics.test(nameParts[0])
      ? `${nameParts[0]} ${nameParts[1]}`
      : nameParts[0] || "";
  const firstName = rawFirst.replace(/[^a-zA-Z.'-\s]/g, "").trim() || "there";
  const siteUrl = getSiteUrl();
  const bookUrl = `${siteUrl}/book`;

  let sessionsSummary = "";
  try {
    const liveSessions = await getLiveSessionTypes();
    sessionsSummary = Object.values(liveSessions)
      .filter((s) => s.slug !== "not-sure")
      .map((s) => {
        const rate = s.promoPrice ?? s.fromPrice;
        const rateLabel = rate ? `from ₦${Number(rate).toLocaleString()}` : "Custom quote";
        return `- ${s.title}: ${rateLabel} (${s.depositPercent ?? s.defaultDepositPercent}% deposit, delivery: ${s.standardDeliveryDays})`;
      })
      .join("\n");
  } catch {}

  const historyLines = (params.recentHistory || [])
    .slice(-6)
    .map((h) => `${h.direction === "outbound" ? "LamSparks" : "Client"}: ${h.body}`)
    .join("\n");

  const prompt = `You are LamSparks' WhatsApp concierge for Osemene in Abuja, Nigeria.
Write ONE crisp, warm WhatsApp reply (MAX 1 to 2 very short sentences, under 200 characters, plain text, no markdown) directly to ${firstName}.

STUDIO FACTS (NEVER invent locations, addresses, rates, or policies outside these facts):
- Service coverage: On-location shoots across Abuja (NO fixed studio space; never mention Maitama or any walk-in studio address).
- Hours: 09:00 – 18:00 WAT (Mon–Sat)
- Booking & instant estimate portal: ${bookUrl}
- Official Fidelity Bank account (only share if asking to pay deposit): ${OFFICIAL_STUDIO_BANK.accountName} · ${OFFICIAL_STUDIO_BANK.bankName} · ${OFFICIAL_STUDIO_BANK.accountNumber}
${sessionsSummary ? `- Live Session Starting Rates:\n${sessionsSummary}` : ""}

STRICT RULES:
1. Keep it ultra-brief (under 200 characters), warm, and direct — no long intros or filler.
2. NEVER promise a date/time slot is open or booked — point to ${bookUrl} or say Osemene will confirm.
3. NEVER say a deposit is confirmed/verified — say our team will verify it on Fidelity Bank shortly.
4. Quote exact matching live rate(s) if asked, and link ${bookUrl}.
5. Client intent detected: ${params.triage.label}

${historyLines ? `Recent chat:\n${historyLines}\n` : ""}Latest client message: "${params.incomingText}"

Short reply text only:`;

  try {
    const reply = await callGemini([{ parts: [{ text: prompt }] }]);
    const cleaned = reply.trim().replace(/^["']|["']$/g, "");
    if (cleaned.length >= 10 && cleaned.length <= 240) {
      return cleaned;
    }
  } catch (err) {
    console.warn("[AI Auto-Reply Gemini Fallback]", err);
  }

  // Deterministic grounded fallback when Gemini is unavailable
  if (params.triage.label === "deposit_submission") {
    return `Hello ${firstName}, thank you for sending this. Our team will verify your transfer on ${OFFICIAL_STUDIO_BANK.bankName} and confirm your booking shortly.`;
  }
  if (params.triage.label === "rescheduling") {
    return `Hello ${firstName}, share your new preferred day and time (or check ${bookUrl}) and Osemene will confirm for you.`;
  }
  if (params.triage.label === "complaint") {
    return `Hello ${firstName}, thank you for telling us. I've flagged this for Osemene so she can look into it personally and respond shortly.`;
  }
  return `Hello ${firstName}, thanks for reaching out! See our rates and book in Abuja at ${bookUrl}, or reply to chat with Osemene.`;
}
