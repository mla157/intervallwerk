import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from './db';

export function getAppSecret(): string {
  const fromEnv = process.env.APP_SECRET?.trim();
  if (fromEnv) return fromEnv;
  const file = path.join(dataDir(), 'secret.key');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch {
    // create below
  }
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(file, generated, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    return generated;
  } catch {
    // Another process created it concurrently, or filesystem does not support flags.
    const existing = fs.readFileSync(file, 'utf8').trim();
    return existing.length >= 32 ? existing : generated;
  }
}

function deriveKey(purpose: string): Buffer {
  return crypto.createHash('sha256').update(`${purpose}:${getAppSecret()}`).digest();
}

export function encryptSecret(plain: string): string {
  const key = deriveKey('enc');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function decryptSecret(value: string | null | undefined): string {
  if (!value) return '';
  if (!value.startsWith('v1.')) {
    // Legacy/plain values are not expected; refuse rather than guessing.
    throw new Error('Unsupported secret format');
  }
  const [, ivB64, tagB64, dataB64] = value.split('.');
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('Malformed secret');
  const key = deriveKey('enc');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]).toString('utf8');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [scheme, saltHex, hashHex] = stored.split('$');
    if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function createSessionToken(ttlDays = 30): string {
  const exp = Date.now() + ttlDays * 86_400_000;
  const sig = crypto.createHmac('sha256', deriveKey('session')).update(String(exp)).digest('base64url');
  return `${exp}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const [expStr, sig] = token.split('.');
  if (!expStr || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = crypto.createHmac('sha256', deriveKey('session')).update(expStr).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
