import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export interface SessionPayload {
  refreshToken: string;
  email: string;
  name: string;
  picture?: string;
}

function deriveKey(secret: string): Buffer {
  return createHash('sha256').update(secret).digest();
}

export function encryptSession(payload: SessionPayload, secret: string): string {
  const key = deriveKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const json = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64url');
}

export function decryptSession(token: string, secret: string): SessionPayload | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const authTag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const key = deriveKey(secret);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as SessionPayload;
    if (!parsed.refreshToken) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function hashToken(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
