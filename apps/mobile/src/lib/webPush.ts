// R69 (11/12/2026): envio de notificação push (Web Push) direto do servidor, sem biblioteca externa.
// Implementa VAPID (RFC 8292) e a criptografia aes128gcm (RFC 8291) com o crypto do Node.
// Chaves nas variáveis de ambiente: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (base64url) e VAPID_SUBJECT.

import crypto from 'crypto';

export type PushSubscriptionKeys = { endpoint: string; p256dh: string; auth: string };
export type PushPayload = {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  kind?: string;
  orderId?: string;
};
export type PushSendResult = { ok: boolean; status: number; gone: boolean; error?: string };

// Só serviços de push conhecidos (evita usar o servidor para chamar endereços arbitrários)
const ALLOWED_PUSH_HOST = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/i;

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && ALLOWED_PUSH_HOST.test(u.hostname);
  } catch {
    return false;
  }
}

const b64url = (buf: Buffer) => buf.toString('base64url');
const fromB64url = (s: string) => Buffer.from(String(s || '').trim(), 'base64url');

export function getVapidPublicKey(): string {
  return String(process.env.VAPID_PUBLIC_KEY || '').trim();
}

export function isPushConfigured(): boolean {
  return !!(getVapidPublicKey() && String(process.env.VAPID_PRIVATE_KEY || '').trim());
}

let cachedPrivateKey: crypto.KeyObject | null = null;
function vapidPrivateKey(): crypto.KeyObject {
  if (cachedPrivateKey) return cachedPrivateKey;
  const pub = fromB64url(getVapidPublicKey());
  const d = fromB64url(String(process.env.VAPID_PRIVATE_KEY || ''));
  if (pub.length !== 65 || pub[0] !== 4 || d.length !== 32) {
    throw new Error('Chaves VAPID inválidas ou ausentes');
  }
  cachedPrivateKey = crypto.createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d: b64url(d), x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)) },
    format: 'jwk',
  });
  return cachedPrivateKey;
}

const jwtCache = new Map<string, { token: string; exp: number }>();
function vapidAuthHeader(endpoint: string): string {
  const audience = new URL(endpoint).origin;
  const now = Math.floor(Date.now() / 1000);
  const cached = jwtCache.get(audience);
  let token = cached && cached.exp - now > 3600 ? cached.token : '';
  if (!token) {
    const exp = now + 12 * 3600;
    const header = b64url(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
    const payload = b64url(Buffer.from(JSON.stringify({
      aud: audience,
      exp,
      sub: String(process.env.VAPID_SUBJECT || 'mailto:suporte@acaifood.app.br').trim(),
    })));
    const signingInput = `${header}.${payload}`;
    const signature = crypto.sign('sha256', Buffer.from(signingInput), { key: vapidPrivateKey(), dsaEncoding: 'ieee-p1363' });
    token = `${signingInput}.${b64url(signature)}`;
    jwtCache.set(audience, { token, exp });
  }
  return `vapid t=${token}, k=${getVapidPublicKey()}`;
}

function hmac(key: Buffer, data: Buffer): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

/** Criptografa a mensagem para o aparelho (RFC 8291, conteúdo aes128gcm, um único registro). */
export function encryptPayload(plaintext: Buffer, p256dhB64: string, authB64: string, salt = crypto.randomBytes(16), localEcdh?: crypto.ECDH): Buffer {
  const uaPublic = fromB64url(p256dhB64);
  const authSecret = fromB64url(authB64);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error('Chaves do aparelho inválidas');

  const ecdh = localEcdh || crypto.createECDH('prime256v1');
  if (!localEcdh) ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(uaPublic);

  const prkKey = hmac(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPublic, asPublic, Buffer.from([1])]);
  const ikm = hmac(prkKey, keyInfo);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'utf8')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'utf8')).subarray(0, 12);

  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const padded = Buffer.concat([plaintext, Buffer.from([2])]); // delimitador do último registro
  const encrypted = Buffer.concat([cipher.update(padded), cipher.final(), cipher.getAuthTag()]);

  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, encrypted]);
}

/** Envia uma notificação para um aparelho. `gone` = o aparelho não existe mais (desativar a inscrição). */
export async function sendWebPush(sub: PushSubscriptionKeys, payload: PushPayload, opts?: { ttlSeconds?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string }): Promise<PushSendResult> {
  if (!isAllowedPushEndpoint(sub.endpoint)) return { ok: false, status: 0, gone: true, error: 'endpoint não permitido' };
  let body: Buffer;
  let authorization: string;
  try {
    body = encryptPayload(Buffer.from(JSON.stringify(payload), 'utf8'), sub.p256dh, sub.auth);
    authorization = vapidAuthHeader(sub.endpoint);
  } catch (e: any) {
    return { ok: false, status: 0, gone: /aparelho/.test(String(e?.message)), error: String(e?.message || e) };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/octet-stream',
    'Content-Encoding': 'aes128gcm',
    TTL: String(Math.max(0, Math.round(opts?.ttlSeconds ?? 600))),
    Urgency: opts?.urgency || 'high',
    Authorization: authorization,
  };
  // Topic: no máximo 32 caracteres base64url; substitui aviso antigo do mesmo assunto ainda não entregue
  if (opts?.topic) headers.Topic = opts.topic.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(sub.endpoint, { method: 'POST', headers, body: new Uint8Array(body), signal: controller.signal });
    clearTimeout(timer);
    if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status, gone: false };
    const text = await res.text().catch(() => '');
    return { ok: false, status: res.status, gone: res.status === 404 || res.status === 410, error: text.slice(0, 300) };
  } catch (e: any) {
    return { ok: false, status: 0, gone: false, error: String(e?.message || e).slice(0, 300) };
  }
}
