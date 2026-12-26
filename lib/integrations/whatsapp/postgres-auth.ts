import { neon } from "@neondatabase/serverless";
import type {
  AuthenticationCreds,
  AuthenticationState,
  SignalDataTypeMap,
} from "@whiskeysockets/baileys";
import { initAuthCreds, BufferJSON, proto } from "@whiskeysockets/baileys";
import { queryIgnoreMissingTable } from "@/lib/db-utils";

const BATCH_SIZE = 200;
const REGISTERED_CREDS_DEBOUNCE_MS = 5000;
let whatsappTableEnsured = false;

export async function usePostgresAuthState(): Promise<{
  state: AuthenticationState;
  saveCreds: (partialUpdate?: Partial<AuthenticationCreds>) => Promise<void>;
  flushCreds: () => Promise<void>;
  clearAuth: () => Promise<void>;
}> {
  const sql = neon(process.env.DATABASE_URL!);

  // Ensure auth session storage table exists once per process instead of running DDL on every load.
  if (!whatsappTableEnsured) {
    await sql.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_auth_session (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    whatsappTableEnsured = true;
  }

  // 1. Load or initialize credentials (do not mask DB outage/quota errors)
  const credsRow = await queryIgnoreMissingTable(
    sql,
    `SELECT data FROM whatsapp_auth_session WHERE id = $1 LIMIT 1`,
    ["creds"]
  );

  let creds: AuthenticationCreds;
  if (credsRow.length > 0 && credsRow[0].data) {
    try {
      creds = JSON.parse(JSON.stringify(credsRow[0].data), BufferJSON.reviver);
    } catch {
      creds = initAuthCreds();
    }
  } else {
    creds = initAuthCreds();
  }

  // Serialized creds write queue with coalescing debounce once registered to avoid waking Neon on minor creds bursts
  let writeChain: Promise<void> = Promise.resolve();
  let debounceTimer: NodeJS.Timeout | null = null;
  let dirtyPending = false;

  const enqueueCredsWrite = () => {
    dirtyPending = false;
    const snapshot = JSON.stringify(JSON.parse(JSON.stringify(creds, BufferJSON.replacer)));
    writeChain = writeChain
      .then(async () => {
        await sql.query(
          `INSERT INTO whatsapp_auth_session (id, data, updated_at)
           VALUES ($1, $2::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
          ["creds", snapshot]
        );
      })
      .catch((err) => {
        console.error("[PostgresAuthState] Failed to save creds:", err);
      });
    return writeChain;
  };

  const saveCreds = (partialUpdate?: Partial<AuthenticationCreds>) => {
    if (partialUpdate && typeof partialUpdate === "object") {
      Object.assign(creds, partialUpdate);
    }

    // During pairing or explicit registration updates, persist immediately
    if (!creds.registered || partialUpdate?.registered) {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      return enqueueCredsWrite();
    }

    // Once registered, coalesce rapid creds.update ticks into one batched write
    dirtyPending = true;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (dirtyPending) void enqueueCredsWrite();
    }, REGISTERED_CREDS_DEBOUNCE_MS);
    return writeChain;
  };

  const flushCreds = () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (dirtyPending) return enqueueCredsWrite();
    return writeChain;
  };

  // 3. Clear auth keys (Used when unlinking device or resetting stale half-paired session)
  const clearAuth = async () => {
    try {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      dirtyPending = false;
      await writeChain.catch(() => {});
      await sql.query(`DELETE FROM whatsapp_auth_session`);
      creds = initAuthCreds();
      console.log("[PostgresAuthState] Cleared WhatsApp authentication session from Neon DB");
    } catch (err) {
      console.error("[PostgresAuthState] Failed to clear auth session:", err);
    }
  };

  // 4. Return full Baileys AuthenticationState adapter with batched key persistence
  return {
    state: {
      creds,
      keys: {
        get: async <T extends keyof SignalDataTypeMap>(
          type: T,
          ids: string[]
        ): Promise<{ [id: string]: SignalDataTypeMap[T] }> => {
          const data: { [id: string]: SignalDataTypeMap[T] } = {};
          if (!ids || ids.length === 0) return data;

          try {
            const keyIds = ids.map((id) => `${type}-${id}`);
            const rows = await sql.query(
              `SELECT id, data FROM whatsapp_auth_session WHERE id = ANY($1::text[])`,
              [keyIds]
            );

            const prefix = `${type}-`;
            for (const row of rows) {
              const rawId = String(row.id).startsWith(prefix)
                ? String(row.id).slice(prefix.length)
                : String(row.id);
              try {
                let value = JSON.parse(JSON.stringify(row.data), BufferJSON.reviver);
                if (type === "app-state-sync-key" && value) {
                  value = proto.Message.AppStateSyncKeyData.fromObject(value) as any;
                }
                data[rawId] = value;
              } catch {
                data[rawId] = row.data;
              }
            }
          } catch (err) {
            console.error(`[PostgresAuthState] Error fetching keys for ${type}:`, err);
          }

          return data;
        },
        set: async (dataset: any) => {
          const upserts: Array<{ keyId: string; json: string }> = [];
          const deletes: string[] = [];

          for (const category in dataset) {
            for (const id in dataset[category]) {
              const value = dataset[category][id];
              const keyId = `${category}-${id}`;
              if (value) {
                upserts.push({
                  keyId,
                  json: JSON.stringify(JSON.parse(JSON.stringify(value, BufferJSON.replacer))),
                });
              } else {
                deletes.push(keyId);
              }
            }
          }

          try {
            for (let i = 0; i < upserts.length; i += BATCH_SIZE) {
              const chunk = upserts.slice(i, i + BATCH_SIZE);
              const keysArr = chunk.map((c) => c.keyId);
              const valsArr = chunk.map((c) => c.json);
              await sql.query(
                `INSERT INTO whatsapp_auth_session (id, data, updated_at)
                 SELECT k, d::jsonb, NOW()
                 FROM UNNEST($1::text[], $2::text[]) AS t(k, d)
                 ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
                [keysArr, valsArr]
              );
            }

            if (deletes.length > 0) {
              await sql.query(
                `DELETE FROM whatsapp_auth_session WHERE id = ANY($1::text[])`,
                [deletes]
              );
            }
          } catch (err) {
            console.error("[PostgresAuthState] Error saving keys batch:", err);
          }
        },
      },
    },
    saveCreds,
    flushCreds,
    clearAuth,
  };
}
