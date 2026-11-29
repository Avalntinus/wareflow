import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";

export class AiSecretMissingError extends Error {
  constructor() {
    super("AI_KEY_SECRET belum diatur (butuh 32 byte, base64 atau hex).");
    this.name = "AiSecretMissingError";
  }
}

function encryptionKey() {
  const raw = process.env.AI_KEY_SECRET?.trim();
  if (!raw) throw new AiSecretMissingError();
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) throw new AiSecretMissingError();
  return key;
}

export function hasAiSecret() {
  try {
    encryptionKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plain: string) {
  const key = encryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return {
    cipher: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptSecret(payload: { cipher: string; iv: string; tag: string }) {
  const key = encryptionKey();
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(payload.iv, "base64"));
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(payload.cipher, "base64")), decipher.final()]).toString("utf8");
}

export function maskKey(key: string) {
  return `••••••${key.slice(-4)}`;
}
