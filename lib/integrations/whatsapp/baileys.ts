import QRCode from "qrcode";
import pino from "pino";
import { neon } from "@neondatabase/serverless";
import {
  type TriageResult,
} from "@/lib/ai/service";
import {
  assess,
  evaluateInboxEligibility,
  handleInboundMessage,
  type ConversationState,
} from "@/lib/ai/studio-assistant";
import { usePostgresAuthState } from "./postgres-auth";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  extractMessageContent,
  fetchLatestBaileysVersion,
  jidNormalizedUser,
  makeCacheableSignalKeyStore,
  normalizeMessageContent,
} from "@whiskeysockets/baileys";

export interface BaileysDiagnostics {
  upsertBatches: number;
  lastUpsertAt: string | null;
  lastUpsertType: string | null;
  ingestedCount: number;
  lastIngestAt: string | null;
  cipherStubCount: number;
  lastError: string | null;
  lastCloseReason: string | null;
  wsIsOpen: boolean | null;
  skipped: {
    noMessage: number;
    disallowedJid: number;
    staleAppend: number;
    noPhone: number;
    emptyBody: number;
    fromMeUnknown: number;
    recentEcho: number;
    deduped: number;
    filteredNonBusiness: number;
  };
}

export interface BaileysStatus {
  state: "disconnected" | "connecting" | "qr_ready" | "connected";
  qrCodeDataUrl: string | null;
  pairingCode: string | null;
  user: {
    id: string;
    name?: string;
    phone?: string;
  } | null;
  lastConnectedAt?: string;
  error?: string | null;
  statusMessage?: string | null;
  statusDetail?: string | null;
  statusTone?: "info" | "success" | "warning" | "error";
  workerHost?: string;
  diagnostics?: BaileysDiagnostics;
}

interface BaileysGlobal {
  sock: any;
  status: BaileysStatus;
  isInitializing: boolean;
  reconnectTimer: NodeJS.Timeout | null;
  recentSentMessageIds: Set<string>;
  recentSentMessages: Map<string, any>;
  diagnostics: BaileysDiagnostics;
}

const g = globalThis as unknown as { __lamsparks_baileys?: BaileysGlobal };

function createDefaultDiagnostics(): BaileysDiagnostics {
  return {
    upsertBatches: 0,
    lastUpsertAt: null,
    lastUpsertType: null,
    ingestedCount: 0,
    lastIngestAt: null,
    cipherStubCount: 0,
    lastError: null,
    lastCloseReason: null,
    wsIsOpen: null,
    skipped: {
      noMessage: 0,
      disallowedJid: 0,
      staleAppend: 0,
      noPhone: 0,
      emptyBody: 0,
      fromMeUnknown: 0,
      recentEcho: 0,
      deduped: 0,
      filteredNonBusiness: 0,
    },
  };
}

if (!g.__lamsparks_baileys) {
  g.__lamsparks_baileys = {
    sock: null,
    status: {
      state: "disconnected",
      qrCodeDataUrl: null,
      pairingCode: null,
      user: null,
      error: null,
      statusMessage: "Device unlinked",
      statusDetail: "Click Start WhatsApp Link or Pair with Phone Number.",
      statusTone: "info",
    },
    isInitializing: false,
    reconnectTimer: null,
    recentSentMessageIds: new Set<string>(),
    recentSentMessages: new Map<string, any>(),
    diagnostics: createDefaultDiagnostics(),
  };
}
if (!g.__lamsparks_baileys.recentSentMessageIds) {
  g.__lamsparks_baileys.recentSentMessageIds = new Set<string>();
}
if (!g.__lamsparks_baileys.recentSentMessages) {
  g.__lamsparks_baileys.recentSentMessages = new Map<string, any>();
}
if (!g.__lamsparks_baileys.diagnostics) {
  g.__lamsparks_baileys.diagnostics = createDefaultDiagnostics();
}

function trackSentMessage(sentMsg?: any) {
  const msgId = sentMsg?.key?.id;
  if (!msgId) return;
  const ref = g.__lamsparks_baileys!;
  ref.recentSentMessageIds.add(msgId);
  if (sentMsg?.message) {
    ref.recentSentMessages.set(msgId, sentMsg.message);
    if (ref.recentSentMessages.size > 100) {
      const oldest = ref.recentSentMessages.keys().next().value;
      if (oldest) ref.recentSentMessages.delete(oldest);
    }
  }
  setTimeout(() => {
    ref.recentSentMessageIds.delete(msgId);
    ref.recentSentMessages.delete(msgId);
  }, 5 * 60 * 1000);
}

function isDisallowedJid(jid: string): boolean {
  const j = (jid || "").toLowerCase();
  return (
    !j ||
    j === "status@broadcast" ||
    j.startsWith("status@") ||
    j.includes("@g.us") ||
    j.includes("@newsletter") ||
    j.includes("@broadcast")
  );
}

// Per-phone mutex queue prevents duplicate client/conversation rows on concurrent message events
const phoneProcessLocks = new Map<string, Promise<void>>();
function withPhoneLock(phoneKey: string, task: () => Promise<void>): Promise<void> {
  const prev = phoneProcessLocks.get(phoneKey) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(task)
    .finally(() => {
      if (phoneProcessLocks.get(phoneKey) === next) {
        phoneProcessLocks.delete(phoneKey);
      }
    });
  phoneProcessLocks.set(phoneKey, next);
  return next;
}

let keepAliveTimer: NodeJS.Timeout | null = null;

function startKeepAlive() {
  if (process.env.VERCEL || keepAliveTimer) return;
  const targetUrl =
    process.env.RENDER_EXTERNAL_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://lamspark-photography.onrender.com";

  keepAliveTimer = setInterval(async () => {
    try {
      const pingUrl = `${targetUrl}/api/keepalive`;
      await fetch(pingUrl, { method: "GET" });
    } catch (err) {
      console.warn("[Render Keep-Alive] Self-ping error:", err);
    }
  }, 13.5 * 60 * 1000);
}

function setStatusUpdate(
  patch: Partial<BaileysStatus>
) {
  const ref = g.__lamsparks_baileys!;
  ref.diagnostics.wsIsOpen = typeof ref.sock?.ws?.isOpen === "boolean" ? ref.sock.ws.isOpen : null;
  ref.status = {
    ...ref.status,
    ...patch,
    workerHost: process.env.VERCEL ? "vercel" : process.env.RENDER ? "render" : "node",
    diagnostics: ref.diagnostics,
  };
}

export function getWhatsAppStatus(): BaileysStatus {
  const ref = g.__lamsparks_baileys!;
  ref.diagnostics.wsIsOpen = typeof ref.sock?.ws?.isOpen === "boolean" ? ref.sock.ws.isOpen : null;
  return {
    ...ref.status,
    diagnostics: ref.diagnostics,
  };
}

/**
 * Checks whether the active socket died silently (half-open/zombie) and triggers a clean reconnect if needed.
 */
export async function checkWhatsAppSocketHealth(): Promise<void> {
  if (process.env.VERCEL) return;
  const ref = g.__lamsparks_baileys!;
  if (ref.status.state === "connected" && ref.sock?.ws && ref.sock.ws.isOpen === false && !ref.isInitializing) {
    console.warn("[Baileys Health] Detected closed WebSocket while status was connected — reconnecting...");
    ref.diagnostics.wsIsOpen = false;
    ref.diagnostics.lastCloseReason = "Silent ws.isOpen === false detected by health check";
    ref.sock = null;
    await initWhatsApp({ isReconnect: true }).catch(() => {});
  }
}

/**
 * Checks Neon Postgres auth creds on boot (Render / local Node) and resumes registered sessions.
 */
export async function getWhatsAppStatusAsync(): Promise<BaileysStatus> {
  const stateRef = g.__lamsparks_baileys!;
  if (stateRef.status.state !== "disconnected" || stateRef.isInitializing) {
    return stateRef.status;
  }

  try {
    const sql = neon(process.env.DATABASE_URL!);
    const rows = await sql
      .query(`SELECT data, updated_at FROM whatsapp_auth_session WHERE id = 'creds' LIMIT 1`)
      .catch(() => []);

    const creds = rows[0]?.data;
    if (creds?.registered && creds?.me?.id) {
      if (!process.env.VERCEL) {
        initWhatsApp({ isReconnect: true }).catch(() => {});
        return {
          ...stateRef.status,
          state: "connecting",
          statusTone: "info",
          statusMessage: "Resuming saved WhatsApp session...",
          statusDetail: "Reconnecting to WhatsApp Multi-Device socket.",
        };
      }
    }
  } catch {}

  return stateRef.status;
}

export async function initWhatsApp(
  options: { phoneNumber?: string; forceRefresh?: boolean; isReconnect?: boolean } = {}
): Promise<BaileysStatus> {
  const stateRef = g.__lamsparks_baileys!;

  if (stateRef.status.state === "connected" && stateRef.sock && !options.forceRefresh) {
    return stateRef.status;
  }

  if (stateRef.isInitializing && !options.forceRefresh) {
    return stateRef.status;
  }

  if (stateRef.reconnectTimer) {
    clearTimeout(stateRef.reconnectTimer);
    stateRef.reconnectTimer = null;
  }

  if (options.forceRefresh && stateRef.sock) {
    try {
      stateRef.sock.ev?.removeAllListeners?.("connection.update");
      stateRef.sock.end(undefined);
    } catch {}
    stateRef.sock = null;
  }

  stateRef.isInitializing = true;
  setStatusUpdate({
    state: "connecting",
    error: null,
    qrCodeDataUrl: options.forceRefresh ? null : stateRef.status.qrCodeDataUrl,
    pairingCode: options.forceRefresh ? null : stateRef.status.pairingCode,
    statusTone: "info",
    statusMessage: options.isReconnect
      ? "Reconnecting encrypted socket..."
      : "Connecting to WhatsApp servers...",
    statusDetail: options.phoneNumber
      ? "Negotiating Noise handshake for pairing code."
      : "Preparing fresh QR handshake with WhatsApp Web.",
  });

  startKeepAlive();

  try {
    let authBundle = await usePostgresAuthState();

    // If user clicked Start/Pair fresh and stored creds are only half-paired (registered: false + me set),
    // wipe them so Baileys performs fresh registration instead of failing login on broken creds.me.
    if (
      options.forceRefresh &&
      !authBundle.state.creds.registered &&
      authBundle.state.creds.me
    ) {
      await authBundle.clearAuth();
      authBundle = await usePostgresAuthState();
    }

    const { state, saveCreds, flushCreds, clearAuth } = authBundle;
    const { version } = await fetchLatestBaileysVersion();
    const logger = pino({ level: "warn" });

    const sock = makeWASocket({
      version,
      logger,
      printQRInTerminal: false,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      browser: Browsers.ubuntu("Chrome"),
      syncFullHistory: false,
      markOnlineOnConnect: false,
      connectTimeoutMs: 30000,
      getMessage: async (key: any) => {
        if (key?.id && stateRef.recentSentMessages.has(key.id)) {
          return stateRef.recentSentMessages.get(key.id);
        }
        return undefined;
      },
    });

    stateRef.sock = sock;

    let pairingRequested = false;
    let firstPromptResolve: (() => void) | null = null;
    const firstPromptPromise = new Promise<void>((resolve) => {
      firstPromptResolve = resolve;
    });
    const finishFirstPromptWait = () => {
      if (firstPromptResolve) {
        firstPromptResolve();
        firstPromptResolve = null;
      }
    };

    // Persist credentials synchronously-in-order whenever updated
    sock.ev.on("creds.update", async (update: any) => {
      await saveCreds(update);
    });

    // Connection lifecycle handler
    sock.ev.on("connection.update", async (update: any) => {
      const { connection, lastDisconnect, qr, isNewLogin } = update;

      if (isNewLogin) {
        setStatusUpdate({
          state: "connecting",
          qrCodeDataUrl: null,
          pairingCode: null,
          statusTone: "info",
          statusMessage: "Phone verified! Completing setup...",
          statusDetail: "Syncing Signal keys and restarting stream (step 2/2).",
        });
      }

      if (qr) {
        if (options.phoneNumber && !state.creds.registered) {
          // Canonical moment for Pairing Code: socket has completed validateConnection() & pair-device init
          if (!pairingRequested) {
            pairingRequested = true;
            try {
              const cleanPhone = options.phoneNumber.replace(/[^0-9]/g, "");
              const code = await sock.requestPairingCode(cleanPhone);
              setStatusUpdate({
                state: "qr_ready",
                pairingCode: code,
                qrCodeDataUrl: null,
                error: null,
                statusTone: "info",
                statusMessage: "Pairing code ready — enter on phone",
                statusDetail: "Open WhatsApp → Linked Devices → Link with phone number.",
              });
            } catch (pairErr: any) {
              setStatusUpdate({
                state: "disconnected",
                pairingCode: null,
                error: pairErr?.message || "Failed to generate pairing code",
                statusTone: "error",
                statusMessage: "Pairing code request failed",
                statusDetail: pairErr?.message || "Verify number format with country code (e.g. 234...).",
              });
            } finally {
              finishFirstPromptWait();
            }
          }
        } else {
          try {
            const qrDataUrl = await QRCode.toDataURL(qr, {
              margin: 2,
              width: 320,
              color: { dark: "#1E1A17", light: "#FAF8F5" },
            });
            setStatusUpdate({
              state: "qr_ready",
              qrCodeDataUrl: qrDataUrl,
              pairingCode: null,
              error: null,
              statusTone: "info",
              statusMessage: "QR code active — scan now",
              statusDetail: "Open WhatsApp → Linked Devices → Link a Device.",
            });
          } catch (qrErr: any) {
            setStatusUpdate({
              error: qrErr?.message || "Failed to render QR code",
              statusTone: "error",
              statusMessage: "QR render failed",
              statusDetail: qrErr?.message || "Retry generating QR code.",
            });
          } finally {
            finishFirstPromptWait();
          }
        }
      }

      if (connection === "close") {
        const errObj = lastDisconnect?.error as any;
        const statusCode: number | undefined = errObj?.output?.statusCode;
        const errMessage: string = errObj?.message || "Connection closed";
        stateRef.diagnostics.lastCloseReason = `${statusCode || "closed"}: ${errMessage} (${new Date().toISOString()})`;

        const isRestartRequired =
          statusCode === DisconnectReason.restartRequired || statusCode === 515;
        const isLoggedOut =
          statusCode === DisconnectReason.loggedOut ||
          statusCode === 401 ||
          statusCode === 403;
        const isReplaced = statusCode === DisconnectReason.connectionReplaced || statusCode === 440;
        const isHalfPaired = Boolean(state.creds.me && !state.creds.registered);

        console.warn(
          `[Baileys Connection Closed] statusCode=${statusCode}, registered=${Boolean(
            state.creds.registered
          )}, halfPaired=${isHalfPaired}, msg=${errMessage}`
        );

        stateRef.sock = null;
        stateRef.isInitializing = false;
        finishFirstPromptWait();

        // Always flush pending creds writes before evaluating reconnect
        await flushCreds().catch(() => {});

        if (isRestartRequired) {
          // Mandatory second socket login immediately after QR/pairing scan (creds.registered is still false here!)
          setStatusUpdate({
            state: "connecting",
            qrCodeDataUrl: null,
            pairingCode: null,
            error: null,
            statusTone: "info",
            statusMessage: "Handshake accepted (step 2/2)...",
            statusDetail: "Reconnecting socket to finalize device link & upload keys.",
          });
          stateRef.reconnectTimer = setTimeout(() => {
            initWhatsApp({ isReconnect: true }).catch(() => {});
          }, 400);
        } else if (isLoggedOut) {
          await clearAuth().catch(() => {});
          setStatusUpdate({
            state: "disconnected",
            qrCodeDataUrl: null,
            pairingCode: null,
            user: null,
            error: `WhatsApp rejected or logged out session (${statusCode}).`,
            statusTone: "error",
            statusMessage: "Device session logged out",
            statusDetail: "Cleared old session. Click Start Link to pair again.",
          });
        } else if (isReplaced) {
          setStatusUpdate({
            state: "disconnected",
            qrCodeDataUrl: null,
            pairingCode: null,
            error: "Session replaced by another active connection (440).",
            statusTone: "warning",
            statusMessage: "Replaced by another session (440)",
            statusDetail: "Another host opened this WhatsApp link. Re-link if needed.",
          });
        } else if (state.creds.registered || isHalfPaired) {
          setStatusUpdate({
            state: "connecting",
            error: null,
            statusTone: "warning",
            statusMessage: `Connection interrupted (${statusCode || "network"})`,
            statusDetail: "Retrying encrypted WhatsApp connection in 3s...",
          });
          stateRef.reconnectTimer = setTimeout(() => {
            initWhatsApp({ isReconnect: true }).catch(() => {});
          }, 3000);
        } else {
          await clearAuth().catch(() => {});
          setStatusUpdate({
            state: "disconnected",
            qrCodeDataUrl: null,
            pairingCode: null,
            user: null,
            error: `${errMessage}${statusCode ? ` (code ${statusCode})` : ""}`,
            statusTone: "error",
            statusMessage: `Link failed (${statusCode || "timeout"})`,
            statusDetail: `${errMessage}. Click Refresh / Get Code to retry.`,
          });
        }
      } else if (connection === "open") {
        console.log("[Baileys Connected to WhatsApp Web successfully!]");
        const userJid = sock.user?.id || "";
        const cleanUserPhone = userJid.split(":")[0] || userJid.split("@")[0];

        // Guarantee registered flag is committed to Neon
        await saveCreds({ registered: true }).catch(() => {});

        setStatusUpdate({
          state: "connected",
          qrCodeDataUrl: null,
          pairingCode: null,
          error: null,
          lastConnectedAt: new Date().toISOString(),
          user: {
            id: userJid,
            name: sock.user?.name || "LamSparks Studio Line",
            phone: cleanUserPhone ? `+${cleanUserPhone}` : undefined,
          },
          statusTone: "success",
          statusMessage: "WhatsApp linked & active",
          statusDetail: `Connected as +${cleanUserPhone || "Studio Line"} · Ready to send & receive.`,
        });
        stateRef.isInitializing = false;
        finishFirstPromptWait();
        void drainOutboundWhatsAppQueue().catch(() => {});
      }
    });

    // Inbound & Self-Chat Messages Handler (handles @lid, ephemeral, viewOnce, status block, and AI Auto-Reply)
    sock.ev.on("messages.upsert", async ({ messages, type }: any) => {
      stateRef.diagnostics.upsertBatches += 1;
      stateRef.diagnostics.lastUpsertAt = new Date().toISOString();
      stateRef.diagnostics.lastUpsertType = String(type || "unknown");

      if (type !== "notify" && type !== "append") return;

      const sql = neon(process.env.DATABASE_URL!);

      for (const m of messages) {
        try {
          if (m.messageStubType === 2) {
            stateRef.diagnostics.cipherStubCount += 1;
          }
          if (!m.message) {
            stateRef.diagnostics.skipped.noMessage += 1;
            continue;
          }
          if (m.key?.id && stateRef.recentSentMessageIds.has(m.key.id)) {
            stateRef.diagnostics.skipped.recentEcho += 1;
            continue;
          }

          const rawJid = m.key.remoteJid || "";
          if (isDisallowedJid(rawJid)) {
            stateRef.diagnostics.skipped.disallowedJid += 1;
            continue;
          }

          // For queued "append" bursts on reconnect, ingest delayed deliveries up to 24h old (never AI-reply to append)
          const rawTs = m.messageTimestamp;
          const msgEpochSec =
            typeof rawTs === "number"
              ? rawTs
              : Number(rawTs?.toNumber?.() ?? rawTs?.low ?? rawTs ?? 0);
          if (type === "append" && msgEpochSec > 0) {
            const ageSec = Math.floor(Date.now() / 1000) - msgEpochSec;
            if (ageSec > 86400) {
              stateRef.diagnostics.skipped.staleAppend += 1;
              continue;
            }
          }

          // Resolve real WhatsApp phone number when Baileys v7 emits an @lid JID
          let resolvedJid: string = m.key.remoteJidAlt || m.key.senderPn || rawJid;
          if (isDisallowedJid(resolvedJid)) {
            stateRef.diagnostics.skipped.disallowedJid += 1;
            continue;
          }
          if (resolvedJid.endsWith("@lid")) {
            const mappedPn = await sock.signalRepository?.lidMapping
              ?.getPNForLID?.(resolvedJid)
              .catch(() => null);
            if (mappedPn) {
              resolvedJid = mappedPn;
            } else {
              const lidNum = resolvedJid.split(":")[0].split("@")[0];
              const lidRows = await sql
                .query(`SELECT data FROM whatsapp_auth_session WHERE id = $1 LIMIT 1`, [
                  `lid-mapping-${lidNum}_reverse`,
                ])
                .catch(() => []);
              if (lidRows[0]?.data) {
                resolvedJid = `${String(lidRows[0].data).replace(/\D/g, "")}@s.whatsapp.net`;
              }
            }
          }
          if (isDisallowedJid(resolvedJid)) {
            stateRef.diagnostics.skipped.disallowedJid += 1;
            continue;
          }

          const normalizedJid = jidNormalizedUser(resolvedJid);
          const myPhoneDigits = (sock.user?.id || "").split(":")[0].split("@")[0].replace(/\D/g, "");
          const myLidDigits = (state.creds.me?.lid || "").split(":")[0].split("@")[0].replace(/\D/g, "");
          const remoteDigits = normalizedJid.split("@")[0].replace(/\D/g, "");
          const rawDigits = rawJid.split(":")[0].split("@")[0].replace(/\D/g, "");

          // Strictly reject non-phone identifiers (prevents "+status" / system broadcasts ever creating clients)
          const phoneDigits = /^\d{7,15}$/.test(remoteDigits)
            ? remoteDigits
            : /^\d{7,15}$/.test(rawDigits)
            ? rawDigits
            : "";
          if (!phoneDigits) {
            stateRef.diagnostics.skipped.noPhone += 1;
            continue;
          }

          const isSelfChat =
            (Boolean(myPhoneDigits) && (remoteDigits === myPhoneDigits || rawDigits === myPhoneDigits)) ||
            (Boolean(myLidDigits) && (remoteDigits === myLidDigits || rawDigits === myLidDigits));

          // Unwrap ephemeral, viewOnce, edited, and document caption wrappers
          const rawMsg =
            m.message?.protocolMessage?.editedMessage ||
            m.message?.editedMessage?.message ||
            m.message;
          const unwrapped =
            extractMessageContent(rawMsg) || normalizeMessageContent(rawMsg) || rawMsg;
          const isImage = Boolean(unwrapped?.imageMessage);
          let bodyText =
            unwrapped?.conversation ||
            unwrapped?.extendedTextMessage?.text ||
            unwrapped?.imageMessage?.caption ||
            unwrapped?.videoMessage?.caption ||
            unwrapped?.documentWithCaptionMessage?.message?.documentMessage?.caption ||
            unwrapped?.documentMessage?.caption ||
            unwrapped?.buttonsResponseMessage?.selectedDisplayText ||
            unwrapped?.listResponseMessage?.title ||
            "";

          if (!bodyText.trim()) {
            if (isImage) bodyText = "[Image Attachment]";
            else if (unwrapped?.videoMessage) bodyText = "[Video Attachment]";
            else if (unwrapped?.audioMessage) bodyText = "[Voice / Audio Note]";
            else if (unwrapped?.documentMessage || unwrapped?.documentWithCaptionMessage) bodyText = "[Document Attachment]";
            else if (unwrapped?.stickerMessage) bodyText = "[Sticker]";
            else if (unwrapped?.locationMessage || unwrapped?.liveLocationMessage) bodyText = "[Location Shared]";
          }

          if (!bodyText.trim()) {
            stateRef.diagnostics.skipped.emptyBody += 1;
            continue;
          }

          const cleanBody = bodyText.trim();
          const formattedPhone = `+${phoneDigits}`;
          const senderName = isSelfChat ? "Self Test (Studio Line)" : m.pushName || formattedPhone;
          const hostPhone = myPhoneDigits ? `+${myPhoneDigits}` : "+2348130847299";

          await withPhoneLock(formattedPhone, async () => {
            try {
              const client = await sql.query(
                `SELECT c.id, c.name, c.whatsapp_e164, c.messaging_consent,
                   EXISTS(SELECT 1 FROM enquiry e WHERE e.client_id = c.id) AS has_enquiry
                 FROM client c
                 WHERE c.whatsapp_e164 = $1
                 LIMIT 1`,
                [formattedPhone]
              );

              const existingClientId: string | null = client[0]?.id || null;
              let existingConv: any = null;
              let isVerifiedStudioClient = Boolean(client[0]?.has_enquiry);
              let recentHistory: Array<{ direction: string; body: string; isBusiness: boolean }> = [];

              if (existingClientId) {
                const convRows = await sql.query(
                  `SELECT cv.id, cv.state,
                     EXISTS(
                       SELECT 1 FROM message m2
                       WHERE m2.conversation_id = cv.id
                         AND m2.direction = 'inbound'
                         AND m2.is_business = true
                         AND m2.category = 'business'
                     ) AS has_biz_msg
                   FROM conversation cv
                   WHERE cv.client_id = $1 AND cv.channel = 'whatsapp'
                   ORDER BY cv.updated_at DESC LIMIT 1`,
                  [existingClientId]
                );
                existingConv = convRows[0] || null;
                if (existingConv?.has_biz_msg) {
                  isVerifiedStudioClient = true;
                }
                if (existingConv?.id) {
                  const histRows = await sql.query(
                    `SELECT direction, body, is_business FROM message WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT 6`,
                    [existingConv.id]
                  );
                  recentHistory = [...histRows].reverse().map((r) => ({
                    direction: String(r.direction || "inbound"),
                    body: String(r.body || ""),
                    isBusiness: Boolean(r.is_business),
                  }));
                }
              }

              const direction = m.key.fromMe && !isSelfChat ? "outbound" : "inbound";

              // Outbound messages sent from phone owner only enter if contact is already a verified studio client
              if (direction === "outbound" && !isVerifiedStudioClient) {
                stateRef.diagnostics.skipped.fromMeUnknown += 1;
                return;
              }

              let hasConsent = existingClientId ? client[0].messaging_consent !== false : true;
              let convState: string = existingConv?.state || "bot";
              let precomputedDecision: Awaited<ReturnType<typeof evaluateInboxEligibility>>["decision"] | null = null;

              // STRICT BUSINESS-ONLY GATE BEFORE CREATING ANY CLIENT / CONVERSATION / MESSAGE ROWS
              if (direction === "inbound" && !isVerifiedStudioClient) {
                const { allowIntoInbox, decision } = await evaluateInboxEligibility(
                  {
                    text: cleanBody,
                    clientName: senderName,
                    history: recentHistory.map((h) => ({ direction: h.direction, body: h.body })),
                    state: {
                      mode: !hasConsent ? "paused" : convState === "human" ? "human" : convState === "paused" ? "paused" : "bot",
                      botReplyTimes: [],
                    },
                    isVerifiedClient: false,
                  },
                  {
                    onDecision: (d) => {
                      console.log(`[StudioFilter][${formattedPhone}] action=${d.action} trace=${d.trace.join(" -> ")}`);
                    },
                  }
                );

                if (!allowIntoInbox) {
                  stateRef.diagnostics.skipped.filteredNonBusiness =
                    (stateRef.diagnostics.skipped.filteredNonBusiness || 0) + 1;
                  return;
                }
                precomputedDecision = decision;
              }

              // Passed strict business gate (or verified studio client) -> now safely persist to CRM & Inbox
              let clientId: string;
              if (existingClientId) {
                clientId = existingClientId;
              } else {
                const newClient = await sql.query(
                  `INSERT INTO client (
                    id, name, whatsapp_e164, source_first, messaging_consent, created_at, updated_at
                  ) VALUES (
                    gen_random_uuid(), $1, $2, 'whatsapp_baileys', true, NOW(), NOW()
                  ) RETURNING id`,
                  [senderName, formattedPhone]
                );
                clientId = newClient[0].id;
              }

              let convId: string;
              if (existingConv?.id) {
                convId = existingConv.id;
                await sql.query(
                  `UPDATE conversation SET host_account = COALESCE(host_account, $1), account_phone = COALESCE(account_phone, $1) WHERE id = $2`,
                  [hostPhone, convId]
                );
              } else {
                const newConv = await sql.query(
                  `INSERT INTO conversation (
                    id, client_id, channel, state, host_account, account_phone, last_inbound_at, created_at, updated_at
                  ) VALUES (
                    gen_random_uuid(), $1, 'whatsapp', 'bot', $2, $2, NOW(), NOW(), NOW()
                  ) RETURNING id`,
                  [clientId, hostPhone]
                );
                convId = newConv[0].id;
              }

              // Deduplicate rapid retries / phone-echoes of messages just written
              const dupe = await sql.query(
                `SELECT id FROM message WHERE conversation_id = $1 AND body = $2 AND created_at > NOW() - INTERVAL '2 minutes' LIMIT 1`,
                [convId, cleanBody]
              );
              if (dupe.length > 0) {
                stateRef.diagnostics.skipped.deduped += 1;
                return;
              }

              // Human phone takeover: if phone owner texts this studio client manually, switch conversation to human mode
              if (direction === "outbound" && convState === "bot") {
                convState = "human";
                await sql
                  .query(`UPDATE conversation SET state = 'human', updated_at = NOW() WHERE id = $1`, [convId])
                  .catch(() => {});
              }

              let label = "session_inquiry";
              let draft = "";
              let category = "business";
              let isBusiness = true;
              let autoReplyText: string | null = null;
              let isOptOut = false;

              if (direction === "inbound") {
                const timingRows = await sql.query(
                  `SELECT
                    MAX(CASE WHEN is_business = true AND direction = 'inbound' THEN EXTRACT(EPOCH FROM created_at) * 1000 END) AS last_biz_ms,
                    MAX(CASE WHEN direction = 'outbound' AND COALESCE(sent_by, '') <> 'LamSparks AI Assistant' THEN EXTRACT(EPOCH FROM created_at) * 1000 END) AS last_human_ms
                   FROM message
                   WHERE conversation_id = $1`,
                  [convId]
                );
                const botTimeRows = await sql.query(
                  `SELECT EXTRACT(EPOCH FROM created_at) * 1000 AS ts
                   FROM message
                   WHERE conversation_id = $1
                     AND direction = 'outbound'
                     AND sent_by = 'LamSparks AI Assistant'
                     AND created_at > NOW() - INTERVAL '1 hour'
                   ORDER BY created_at DESC LIMIT 10`,
                  [convId]
                );

                const assistantState: ConversationState = {
                  mode: !hasConsent ? "paused" : convState === "human" ? "human" : convState === "paused" ? "paused" : "bot",
                  lastBusinessAt: timingRows[0]?.last_biz_ms ? Number(timingRows[0].last_biz_ms) : undefined,
                  lastHumanReplyAt: timingRows[0]?.last_human_ms ? Number(timingRows[0].last_human_ms) : undefined,
                  botReplyTimes: botTimeRows.map((r: any) => Number(r.ts)).filter((n: number) => Number.isFinite(n)),
                };

                const decision =
                  precomputedDecision ||
                  (await handleInboundMessage(
                    {
                      text: cleanBody,
                      clientName: senderName,
                      history: recentHistory.map((h) => ({ direction: h.direction, body: h.body })),
                      state: assistantState,
                      isVerifiedClient: isVerifiedStudioClient,
                    },
                    {
                      onDecision: (d) => {
                        console.log(`[StudioAssistant][${formattedPhone}] action=${d.action} trace=${d.trace.join(" -> ")}`);
                      },
                    }
                  ));

                const threadActive = Boolean(
                  assistantState.lastBusinessAt && Date.now() - assistantState.lastBusinessAt < 24 * 3600e3
                );
                const assessed = decision.assessment ?? assess(cleanBody, { threadActive, isVerifiedClient: isVerifiedStudioClient });
                isBusiness = assessed.verdict === "business" || isVerifiedStudioClient;
                category =
                  assessed.verdict === "automated"
                    ? "automated"
                    : isBusiness
                    ? "business"
                    : "personal";
                label = decision.intent || assessed.intent || (isBusiness ? "session_inquiry" : "personal");
                draft = decision.reply ? `${decision.reason} | Draft: ${decision.reply}` : decision.reason;

                if (decision.action === "opt_out") {
                  isOptOut = true;
                  hasConsent = false;
                  convState = "paused";
                  await sql.query(`UPDATE client SET messaging_consent = false, updated_at = NOW() WHERE id = $1`, [clientId]).catch(() => {});
                  await sql.query(`UPDATE conversation SET state = 'paused', updated_at = NOW() WHERE id = $1`, [convId]).catch(() => {});
                } else if (type === "notify" && decision.action === "auto_reply" && decision.reply && hasConsent) {
                  autoReplyText = decision.reply;
                }
              } else {
                isBusiness = true;
                category = "business";
                label = "session_inquiry";
              }

            await sql.query(
              `INSERT INTO message (
                id, conversation_id, direction, body, sent_by, status, ai_label, ai_draft, category, is_business, created_at, updated_at
              ) VALUES (
                gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW()
              )`,
              [
                convId,
                direction,
                cleanBody,
                direction === "outbound" ? "Osemene (WhatsApp)" : null,
                direction === "outbound" ? "sent" : "delivered",
                label,
                draft,
                category,
                isBusiness,
              ]
            );

            await sql.query(
              `UPDATE conversation SET last_inbound_at = CASE WHEN $2 = 'inbound' THEN NOW() ELSE last_inbound_at END, updated_at = NOW() WHERE id = $1`,
              [convId, direction]
            );

            setStatusUpdate({
              statusDetail: `Last ${direction}: ${senderName} ("${cleanBody.slice(0, 28)}${cleanBody.length > 28 ? "…" : ""}")`,
            });
            stateRef.diagnostics.ingestedCount += 1;
            stateRef.diagnostics.lastIngestAt = new Date().toISOString();

            if (autoReplyText && !isOptOut) {
              try {
                const replyTargetJid = rawJid.endsWith("@lid")
                  ? rawJid
                  : `${phoneDigits}@s.whatsapp.net`;
                const sentMsg = await sock.sendMessage(replyTargetJid, { text: autoReplyText });
                trackSentMessage(sentMsg);

                await sql.query(
                  `INSERT INTO message (
                    id, conversation_id, direction, body, sent_by, status, ai_label, category, is_business, created_at, updated_at
                  ) VALUES (
                    gen_random_uuid(), $1, 'outbound', $2, 'LamSparks AI Assistant', 'sent', $3, 'business', true, NOW(), NOW()
                  )`,
                  [convId, autoReplyText, label]
                );

                await sql.query(
                  `UPDATE conversation SET updated_at = NOW() WHERE id = $1`,
                  [convId]
                );

                console.log(`[Baileys AI Auto-Reply] Replied to ${senderName} (${formattedPhone})`);
              } catch (aiErr: any) {
                stateRef.diagnostics.lastError = `AI Reply: ${aiErr?.message || String(aiErr)}`;
                console.error("[Baileys AI Auto-Reply Error]", aiErr);
              }
            }
          } catch (dbErr: any) {
            stateRef.diagnostics.lastError = `DB Ingest: ${dbErr?.message || String(dbErr)}`;
            console.error("[Baileys Inbound DB Ingest Error]", dbErr);
          }
        });
        } catch (msgErr: any) {
          stateRef.diagnostics.lastError = `Msg Parse: ${msgErr?.message || String(msgErr)}`;
          console.error("[Baileys Upsert Parse Error]", msgErr);
        }
      }
    });

    // Wait up to 12 seconds for the QR or Pairing Code (or immediate open) before replying to HTTP caller
    if (!options.isReconnect) {
      await Promise.race([
        firstPromptPromise,
        new Promise<void>((resolve) => setTimeout(resolve, 12000)),
      ]);
    }

    stateRef.isInitializing = false;
    return stateRef.status;
  } catch (err: any) {
    stateRef.isInitializing = false;
    setStatusUpdate({
      state: "disconnected",
      error: err?.message || "Failed to initialize WhatsApp Web",
      statusTone: "error",
      statusMessage: "Initialization error",
      statusDetail: err?.message || "Could not connect to WhatsApp WebSocket.",
    });
    console.error("[Baileys Initialization Error]", err);
    return stateRef.status;
  }
}

let isDrainingOutboundQueue = false;

/**
 * Drains queued outbound WhatsApp replies on demand (on socket connect or when nudged by Vercel relay)
 * rather than polling Neon every 3 seconds, which keeps Neon compute awake 24/7.
 */
export async function drainOutboundWhatsAppQueue(): Promise<number> {
  if (process.env.VERCEL) return 0;
  const stateRef = g.__lamsparks_baileys!;
  if (isDrainingOutboundQueue || !stateRef.sock || stateRef.status.state !== "connected") return 0;

  isDrainingOutboundQueue = true;
  let sentCount = 0;
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const queued = await sql.query(
      `SELECT m.id, m.body, c.whatsapp_e164
       FROM message m
       JOIN conversation conv ON conv.id = m.conversation_id
       JOIN client c ON c.id = conv.client_id
       WHERE m.direction = 'outbound'
         AND m.status = 'queued'
         AND conv.channel = 'whatsapp'
         AND c.whatsapp_e164 IS NOT NULL
       ORDER BY m.created_at ASC
       LIMIT 10`
    );

    for (const row of queued) {
      try {
        const cleanNumber = String(row.whatsapp_e164).replace(/[^0-9]/g, "");
        if (!cleanNumber) continue;
        const jid = `${cleanNumber}@s.whatsapp.net`;
        const sentMsg = await stateRef.sock.sendMessage(jid, { text: String(row.body).trim() });
        trackSentMessage(sentMsg);
        await sql.query(
          `UPDATE message SET status = 'sent', updated_at = NOW() WHERE id = $1`,
          [row.id]
        );
        sentCount++;
      } catch (sendErr) {
        console.error(`[Baileys Queue Worker] Failed sending message ${row.id}:`, sendErr);
      }
    }
  } catch (err) {
    console.warn("[Baileys Queue Worker Warning]", err);
  } finally {
    isDrainingOutboundQueue = false;
  }
  return sentCount;
}

export async function sendWhatsAppMessage(recipientPhone: string, text: string): Promise<boolean> {
  const stateRef = g.__lamsparks_baileys!;

  if (!stateRef.sock || stateRef.status.state !== "connected") {
    if (!process.env.VERCEL) {
      try {
        const { state } = await usePostgresAuthState();
        if (state.creds?.registered) {
          await initWhatsApp({ isReconnect: true });
          for (let i = 0; i < 15; i++) {
            if (stateRef.sock && stateRef.status.state === "connected") break;
            await new Promise((r) => setTimeout(r, 300));
          }
        }
      } catch {}
    }
  }

  if (!stateRef.sock || stateRef.status.state !== "connected") {
    throw new Error("WhatsApp Web is not currently connected. Please link your device via QR or Pairing Code.");
  }

  const cleanNumber = recipientPhone.replace(/[^0-9]/g, "");
  const jid = `${cleanNumber}@s.whatsapp.net`;

  const sentMsg = await stateRef.sock.sendMessage(jid, { text: text.trim() });
  trackSentMessage(sentMsg);
  return true;
}

export async function disconnectWhatsApp(): Promise<boolean> {
  const stateRef = g.__lamsparks_baileys!;
  if (stateRef.reconnectTimer) {
    clearTimeout(stateRef.reconnectTimer);
    stateRef.reconnectTimer = null;
  }

  try {
    if (stateRef.sock) {
      await stateRef.sock.logout();
    }
  } catch {}

  try {
    stateRef.sock?.end?.(undefined);
  } catch {}

  stateRef.sock = null;
  stateRef.isInitializing = false;
  setStatusUpdate({
    state: "disconnected",
    qrCodeDataUrl: null,
    pairingCode: null,
    user: null,
    error: null,
    statusTone: "info",
    statusMessage: "Device unlinked",
    statusDetail: "Session cleared cleanly. Chat history preserved in Neon.",
  });

  try {
    const { clearAuth } = await usePostgresAuthState();
    await clearAuth();
  } catch (dbErr) {
    console.error("[disconnectWhatsApp] Failed to clear Postgres auth session:", dbErr);
  }

  return true;
}
