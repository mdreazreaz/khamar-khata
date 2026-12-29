import type { Env } from './env';
import type { ChangeNotice } from '../shared/types';
import { nowIso } from './utils';

const VAPID_SUBJECT = 'mailto:admin@khamarkhata.app';
const encoder = new TextEncoder();

interface VapidKeys {
  publicKey: string;
  privateJwk: JsonWebKey;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function loadOrCreateVapidKeys(env: Env): Promise<VapidKeys> {
  const select = () =>
    env.DB.prepare("SELECT value FROM app_settings WHERE key = 'vapid'").first<{ value: string }>();
  let row = await select();
  if (!row) {
    const pair = (await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    const publicJwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
    const privateJwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
    const raw = new Uint8Array(65);
    raw[0] = 4;
    raw.set(base64UrlDecode(publicJwk.x ?? ''), 1);
    raw.set(base64UrlDecode(publicJwk.y ?? ''), 33);
    const value = JSON.stringify({ publicKey: base64UrlEncode(raw), privateJwk });
    await env.DB.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('vapid', ?)")
      .bind(value)
      .run();
    row = await select();
  }
  return JSON.parse(row!.value) as VapidKeys;
}

export async function getVapidPublicKey(env: Env): Promise<string> {
  const keys = await loadOrCreateVapidKeys(env);
  return keys.publicKey;
}

async function vapidAuthorization(keys: VapidKeys, audience: string): Promise<string> {
  const signingKey = await crypto.subtle.importKey(
    'jwk',
    keys.privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const header = base64UrlEncode(
    encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })),
  );
  const payload = base64UrlEncode(
    encoder.encode(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        sub: VAPID_SUBJECT,
      }),
    ),
  );
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    encoder.encode(`${header}.${payload}`),
  );
  return `vapid t=${header}.${payload}.${base64UrlEncode(new Uint8Array(signature))}, k=${keys.publicKey}`;
}

export async function recordNotice(
  env: Env,
  notice: Omit<ChangeNotice, 'id'>,
): Promise<ChangeNotice> {
  const result = await env.DB.prepare(
    `INSERT INTO notifications (book_id, actor_partner_id, actor_name, title, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      notice.bookId,
      notice.actorPartnerId,
      notice.actorName,
      notice.title,
      notice.body,
      nowIso(),
    )
    .run();
  const id = Number(result.meta.last_row_id);
  await env.DB.prepare('DELETE FROM notifications WHERE id < ?')
    .bind(id - 100)
    .run()
    .catch(() => {});
  return { ...notice, id };
}

export async function pushNotice(env: Env, notice: ChangeNotice): Promise<void> {
  try {
    const subscriptions = await env.DB.prepare(
      'SELECT id, partner_id, endpoint FROM push_subscriptions',
    ).all<{ id: number; partner_id: number; endpoint: string }>();
    const targets = subscriptions.results.filter(
      (sub) => notice.actorPartnerId === null || sub.partner_id !== notice.actorPartnerId,
    );
    if (targets.length === 0) return;

    const keys = await loadOrCreateVapidKeys(env);
    const authByOrigin = new Map<string, string>();

    await Promise.all(
      targets.map(async (sub) => {
        try {
          const endpointUrl = new URL(sub.endpoint);
          if (endpointUrl.protocol !== 'https:') return;
          let authorization = authByOrigin.get(endpointUrl.origin);
          if (!authorization) {
            authorization = await vapidAuthorization(keys, endpointUrl.origin);
            authByOrigin.set(endpointUrl.origin, authorization);
          }
          const response = await fetch(sub.endpoint, {
            method: 'POST',
            headers: {
              TTL: '86400',
              Urgency: 'high',
              Authorization: authorization,
            },
          });
          if (response.status === 404 || response.status === 410) {
            await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(sub.id).run();
          }
        } catch (error) {
          console.error('push send failed', sub.id, error);
        }
      }),
    );
  } catch (error) {
    console.error('push fan-out failed', error);
  }
}

export async function latestNotification(
  env: Env,
): Promise<{ id: number; title: string; body: string; createdAt: string } | null> {
  const row = await env.DB.prepare(
    'SELECT id, title, body, created_at FROM notifications ORDER BY id DESC LIMIT 1',
  ).first<{ id: number; title: string; body: string; created_at: string }>();
  if (!row) return null;
  return { id: row.id, title: row.title, body: row.body, createdAt: row.created_at };
}

const moneyFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoneyPaise(paise: number): string {
  return `৳${moneyFormatter.format(paise / 100)}`;
}

export function formatWeightHundredths(hundredths: number): string {
  const whole = Math.floor(hundredths / 100);
  const fraction = hundredths % 100;
  return `${whole}.${String(fraction).padStart(2, '0')}`;
}
