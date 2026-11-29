import { db } from "@/lib/db";
import { decryptSecret, encryptSecret, hasAiSecret, maskKey } from "@/lib/ai/secret";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

export type AiSource = "workspace" | "server" | "none";

export type AiCredentials = {
  apiKey: string;
  model: string;
  source: Exclude<AiSource, "none">;
};

export type AiStatus = {
  configured: boolean;
  source: AiSource;
  model: string;
  keyHint: string | null;
  serverFallback: boolean;
  personalKeyEnabled: boolean;
};

function serverCredentials(): AiCredentials | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  return { apiKey, model, source: "server" };
}

function readWorkspaceKey(config: { keyCipher: string; keyIv: string; keyTag: string }) {
  return decryptSecret({ cipher: config.keyCipher, iv: config.keyIv, tag: config.keyTag });
}

/** Key workspace diutamakan; kalau tidak ada/rusak, pakai key server. */
export async function getAiCredentials(workspaceId: string): Promise<AiCredentials | null> {
  const config = await db.aiConfig.findUnique({ where: { workspaceId } });
  if (config) {
    try {
      return { apiKey: readWorkspaceKey(config), model: config.model, source: "workspace" };
    } catch {
      // Secret berubah atau data rusak: jangan gagalkan seluruh fitur.
    }
  }
  return serverCredentials();
}

export async function getAiStatus(workspaceId: string): Promise<AiStatus> {
  const config = await db.aiConfig.findUnique({ where: { workspaceId } });
  const server = serverCredentials();

  let workspaceReady = false;
  if (config) {
    try {
      readWorkspaceKey(config);
      workspaceReady = true;
    } catch {
      workspaceReady = false;
    }
  }

  return {
    configured: workspaceReady || Boolean(server),
    source: workspaceReady ? "workspace" : server ? "server" : "none",
    model: workspaceReady && config ? config.model : server?.model ?? DEFAULT_GEMINI_MODEL,
    keyHint: workspaceReady && config ? config.keyHint : null,
    serverFallback: Boolean(server),
    personalKeyEnabled: hasAiSecret(),
  };
}

export async function saveAiConfig(workspaceId: string, apiKey: string, model: string) {
  const encrypted = encryptSecret(apiKey);
  const config = await db.aiConfig.upsert({
    where: { workspaceId },
    create: {
      workspaceId,
      model,
      keyCipher: encrypted.cipher,
      keyIv: encrypted.iv,
      keyTag: encrypted.tag,
      keyHint: maskKey(apiKey),
    },
    update: {
      model,
      keyCipher: encrypted.cipher,
      keyIv: encrypted.iv,
      keyTag: encrypted.tag,
      keyHint: maskKey(apiKey),
    },
  });
  return config;
}

export async function deleteAiConfig(workspaceId: string) {
  await db.aiConfig.deleteMany({ where: { workspaceId } });
}
