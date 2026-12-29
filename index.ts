import { Hono, type Context } from 'hono';
import type { Env } from './env';
import {
  backupBookSafely,
  backupBooksForPartner,
  loadBookState,
  loadBootstrap,
  publishChange,
} from './state';
import {
  formatMoneyPaise,
  formatWeightHundredths,
  getVapidPublicKey,
  latestNotification,
  pushNotice,
} from './push';
import {
  asDateString,
  asOptionalText,
  asPin,
  asPositiveInt,
  asText,
  calculateSaleTotalPaise,
  hashPin,
  newToken,
  nextIso,
  nowIso,
  safeJson,
  sameName,
  verifyPin,
} from './utils';

export { LedgerRoom } from './room';

type AppContext = Context<{ Bindings: Env }>;
type FailStatus = 400 | 401 | 403 | 404 | 409 | 422 | 500;

interface PartnerDbRow {
  id: number;
  name: string;
  phone: string;
  pin_hash: string;
  is_dealer: number;
}

interface ExpenseDbRow {
  id: number;
  book_id: number;
  partner_id: number;
  entry_date: string;
  description: string;
  amount_paise: number;
  quantity: string;
  created_at: string;
  updated_at: string;
}

interface SaleDbRow {
  id: number;
  book_id: number;
  entry_date: string;
  party: string;
  pieces: number;
  weight_hundredths: number;
  price_paise: number;
  total_paise: number;
  created_at: string;
  updated_at: string;
}

interface BookNameRow {
  id: number;
  name: string;
}

const MAX_AMOUNT_PAISE = 9_999_999_999_999;
const MAX_PIECES = 10_000_000;
const MAX_WEIGHT_HUNDREDTHS = 10_000_000;
const MAX_PRICE_PAISE = 100_000_000;

const app = new Hono<{ Bindings: Env }>();

function fail(c: AppContext, status: FailStatus, message: string) {
  return c.json({ error: message }, status);
}

async function readJson(c: AppContext): Promise<Record<string, unknown> | null> {
  try {
    const data = await c.req.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return data as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parseId(value: string | undefined): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function actorFrom(body: Record<string, unknown>): string {
  return typeof body.actorName === 'string' ? body.actorName.trim().slice(0, 40) : '';
}

const SESSION_COOKIE = 'khamar_session';

function parseCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

async function sessionPartner(
  c: AppContext,
): Promise<{ id: number; name: string; isDealer: boolean } | null> {
  const token = parseCookie(c.req.header('cookie'), SESSION_COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await c.env.DB.prepare(
    `SELECT p.id, p.name, p.is_dealer
     FROM sessions s JOIN partners p ON p.id = s.partner_id
     WHERE s.token = ?`,
  )
    .bind(token)
    .first<{ id: number; name: string; is_dealer: number }>();
  if (!row) return null;
  return { id: row.id, name: row.name, isDealer: row.is_dealer === 1 };
}

async function requireWriter(
  c: AppContext,
  targetPartnerId: number,
): Promise<{ id: number; name: string; isDealer: boolean } | Response> {
  const session = await sessionPartner(c);
  if (!session) {
    return fail(c, 401, 'লিখতে হলে আগে নিজের নাম ও পিন দিয়ে ঢুকুন।');
  }
  if (session.id !== targetPartnerId && !session.isDealer) {
    const target = await c.env.DB.prepare('SELECT is_dealer FROM partners WHERE id = ?')
      .bind(targetPartnerId)
      .first<{ is_dealer: number }>();
    if (!target || target.is_dealer !== 1) {
      return fail(c, 403, 'অন্য পার্টনারের খাতায় লেখার অনুমতি নেই।');
    }
  }
  return session;
}

async function requireWriterId(c: AppContext): Promise<{ id: number; name: string } | Response> {
  const session = await sessionPartner(c);
  if (!session) {
    return fail(c, 401, 'লিখতে হলে আগে নিজের নাম ও পিন দিয়ে ঢুকুন।');
  }
  return session;
}

function schedule(c: AppContext, task: Promise<unknown>): void {
  const safe = task.catch((error) => console.error('background task failed', error));
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    void safe;
  }
}

function noticeBase(actor: { id: number; name: string }, bookId: number | null) {
  return { actorPartnerId: actor.id, actorName: actor.name, bookId };
}

async function placeLabel(env: Env, partnerId: number): Promise<string> {
  const row = await env.DB.prepare('SELECT name, is_dealer FROM partners WHERE id = ?')
    .bind(partnerId)
    .first<{ name: string; is_dealer: number }>();
  if (!row) return 'খাতে';
  return row.is_dealer === 1 ? 'ডিলারে' : `${row.name}-এর খাতে`;
}

function expenseLine(
  place: string,
  amountPaise: number,
  description: string,
  quantity?: string,
): string {
  const qty = quantity ? ` (${quantity})` : '';
  return `${place} ${formatMoneyPaise(amountPaise)} — ${description}${qty}`;
}

function saleLine(
  party: string,
  pieces: number,
  weightHundredths: number,
  totalPaise: number,
): string {
  return `${party} — ${pieces} পিস, ${formatWeightHundredths(weightHundredths)} কেজি, ${formatMoneyPaise(totalPaise)}`;
}

async function announce(
  c: AppContext,
  scope: 'book' | 'partners' | 'books',
  bookId: number | null,
  notice: {
    title: string;
    body: string;
    actorPartnerId: number | null;
    actorName: string;
    bookId: number | null;
  },
): Promise<void> {
  const saved = await publishChange(c.env, { scope, bookId }, notice);
  if (saved) schedule(c, pushNotice(c.env, saved));
}

function parseIntList(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  const output: number[] = [];
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item <= 0) return null;
    if (!output.includes(item)) output.push(item);
  }
  return output;
}

function parseNameList(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const output: string[] = [];
  for (const item of value) {
    const name = asText(item, 40);
    if (!name) return null;
    output.push(name);
  }
  return output;
}

app.get('/api/health', (c) => c.json({ ok: true, at: nowIso() }));



app.get('/api/bootstrap', async (c) => {
  return c.json(await loadBootstrap(c.env));
});

app.get('/api/books/:id', async (c) => {
  const bookId = parseId(c.req.param('id'));
  if (!bookId) return fail(c, 400, 'খাতার নম্বর ঠিক নেই।');
  const state = await loadBookState(c.env, bookId);
  if (!state) return fail(c, 404, 'খাতা পাওয়া যায়নি।');
  return c.json(state);
});

app.post('/api/login', async (c) => {
  const body = await readJson(c);
  if (!body) return fail(c, 400, 'তথ্য ঠিক নেই।');
  const partnerId = asPositiveInt(body.partnerId, 1, 2_000_000_000);
  const pin = asPin(body.pin);
  if (!partnerId || !pin) return fail(c, 400, 'নাম ও পিন দিন।');

  const row = await c.env.DB.prepare(
    'SELECT id, name, phone, pin_hash, is_dealer FROM partners WHERE id = ?',
  )
    .bind(partnerId)
    .first<PartnerDbRow>();
  if (!row || !row.pin_hash) return fail(c, 401, 'নাম বা পিন ভুল।');
  const ok = await verifyPin(pin, row.pin_hash);
  if (!ok) return fail(c, 401, 'নাম বা পিন ভুল।');

  const token = newToken();
  await c.env.DB.prepare('INSERT INTO sessions (token, partner_id, created_at) VALUES (?, ?, ?)')
    .bind(token, row.id, nowIso())
    .run();

  const secure = new URL(c.req.url).protocol === 'https:' ? '; Secure' : '';
  c.header(
    'set-cookie',
    `${SESSION_COOKIE}=${token}; Path=/; HttpOnly${secure}; SameSite=Lax; Max-Age=31536000`,
  );
  return c.json({
    token,
    partner: { id: row.id, name: row.name, phone: row.phone, isDealer: row.is_dealer === 1 },
  });
});

app.post('/api/logout', async (c) => {
  const token = parseCookie(c.req.header('cookie'), SESSION_COOKIE);
  if (token) {
    await c.env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
  }
  const secure = new URL(c.req.url).protocol === 'https:' ? '; Secure' : '';
  c.header('set-cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly${secure}; SameSite=Lax; Max-Age=0`);
  return c.json({ ok: true });
});

app.get('/api/me', async (c) => {
  const session = await sessionPartner(c);
  if (!session) return fail(c, 401, 'লগইন করা নেই।');
  return c.json({ partner: session });
});

app.post('/api/books', async (c) => {
  const body = await readJson(c);
  if (!body) return fail(c, 400, 'তথ্য ঠিক নেই।');

  const name = asText(body.name, 60);
  if (!name) return fail(c, 400, 'খাতার নাম দিন (সর্বোচ্চ ৬০ অক্ষর)।');

  const partnerIds = parseIntList(body.partnerIds ?? []);
  const newPartnerNames = parseNameList(body.newPartnerNames);
  const newPartnerPins = Array.isArray(body.newPartnerPins)
    ? body.newPartnerPins.map((pin) => (typeof pin === 'string' ? pin : ''))
    : [];
  if (!partnerIds || !newPartnerNames) return fail(c, 400, 'পার্টনারের তথ্য ঠিক নেই।');
  if (partnerIds.length + newPartnerNames.length === 0) {
    return fail(c, 400, 'অন্তত একজন পার্টনার থাকতে হবে।');
  }
  if (partnerIds.length + newPartnerNames.length > 60) {
    return fail(c, 400, 'এক খাতায় সর্বোচ্চ ৬০ জন পার্টনার রাখা যাবে।');
  }

  const [existingPartners, existingBooks] = await Promise.all([
    c.env.DB.prepare('SELECT id, name, phone FROM partners').all<PartnerDbRow>(),
    c.env.DB.prepare('SELECT id, name FROM books').all<BookNameRow>(),
  ]);
  if (existingBooks.results.some((book) => sameName(book.name, name))) {
    return fail(c, 409, 'এই নামে আরেকটি খাতা আছে। অন্য নাম দিন।');
  }

  const knownIds = new Set(existingPartners.results.map((partner) => partner.id));
  for (const partnerId of partnerIds) {
    if (!knownIds.has(partnerId)) return fail(c, 400, 'পার্টনার খুঁজে পাওয়া যায়নি।');
  }
  if (newPartnerPins.length !== newPartnerNames.length) {
    return fail(c, 400, 'প্রত্যেক নতুন পার্টনারের জন্য পিন দিতে হবে।');
  }
  for (const newPin of newPartnerPins) {
    if (!/^\d{4,6}$/.test(newPin)) {
      return fail(c, 400, 'পিন হবে ৪ থেকে ৬ অঙ্কের, শুধু সংখ্যা।');
    }
  }

  const allNames = [...existingPartners.results.map((partner) => partner.name)];
  for (const newName of newPartnerNames) {
    if (allNames.some((existing) => sameName(existing, newName))) {
      return fail(c, 409, `‘${newName}’ নামে পার্টনার আগে থেকেই আছে।`);
    }
    allNames.push(newName);
  }

  const now = nowIso();
  const actor = actorFrom(body);
  const creator = await requireWriterId(c);
  if (creator instanceof Response) return creator;
  let bookId: number | null = null;
  const createdPartnerIds: number[] = [];

  try {
    const bookResult = await c.env.DB.prepare('INSERT INTO books (name, created_at) VALUES (?, ?)')
      .bind(name, now)
      .run();
    bookId = Number(bookResult.meta.last_row_id);

    const orderedPartnerIds = [...partnerIds];
    const dealerIdResult = await c.env.DB.prepare(
      'SELECT id FROM partners WHERE is_dealer = 1 LIMIT 1',
    ).first<{ id: number }>();
    const dealerId = dealerIdResult ? Number(dealerIdResult.id) : null;
    const orderedPartnerRows = orderedPartnerIds.map((partnerId, index) => ({
      partnerId,
      position: index + 1,
    }));
    if (dealerId && !orderedPartnerRows.some((row) => row.partnerId === dealerId)) {
      orderedPartnerRows.push({ partnerId: dealerId, position: orderedPartnerRows.length + 1 });
    }
    for (const newName of newPartnerNames) {
      const newPin = newPartnerPins[createdPartnerIds.length] ?? '';
      const pinHash = newPin ? await hashPin(newPin) : '';
      const partnerResult = await c.env.DB.prepare(
        'INSERT INTO partners (name, phone, created_at, pin_hash) VALUES (?, ?, ?, ?)',
      )
        .bind(newName, '', now, pinHash)
        .run();
      const partnerId = Number(partnerResult.meta.last_row_id);
      createdPartnerIds.push(partnerId);
      orderedPartnerRows.push({ partnerId, position: orderedPartnerRows.length + 1 });
    }

    const inserts = orderedPartnerRows.map((row) =>
      c.env.DB.prepare(
        'INSERT INTO book_partners (book_id, partner_id, position) VALUES (?, ?, ?)',
      ).bind(bookId, row.partnerId, row.position),
    );
    if (inserts.length > 0) await c.env.DB.batch(inserts);

    const state = await loadBookState(c.env, bookId);
    await c.env.DB.prepare(
      `INSERT INTO audit_log
        (book_id, entity, entity_id, action, before_json, after_json, actor_name, created_at)
       VALUES (?, 'book', ?, 'create', NULL, ?, ?, ?)`,
    )
      .bind(
        bookId,
        bookId,
        safeJson({ name, partnerIds: orderedPartnerIds, newPartnerNames }),
        actor,
        now,
      )
      .run();

    await announce(c, 'books', bookId, {
      ...noticeBase(creator, bookId),
      title: `${creator.name} নতুন খাতা খুলেছেন`,
      body: `“${name}”`,
    });
    schedule(c, backupBookSafely(c.env, bookId));
    return c.json({ ok: true, bookId, state }, 201);
  } catch (error) {
    console.error('book create failed', error);
    if (bookId) {
      for (const partnerId of createdPartnerIds) {
        await c.env.DB.prepare('DELETE FROM book_partners WHERE partner_id = ?').bind(partnerId).run().catch(() => {});
      }
      await c.env.DB.prepare('DELETE FROM books WHERE id = ?').bind(bookId).run().catch(() => {});
      for (const partnerId of createdPartnerIds) {
        await c.env.DB.prepare('DELETE FROM partners WHERE id = ?').bind(partnerId).run().catch(() => {});
      }
    }
    return fail(c, 500, 'নতুন খাতা তৈরি করা যায়নি। আবার চেষ্টা করুন।');
  }
});

app.patch('/api/partners/:id', async (c) => {
  const partnerId = parseId(c.req.param('id'));
  if (!partnerId) return fail(c, 400, 'পার্টনারের নম্বর ঠিক নেই।');
  const body = await readJson(c);
  if (!body) return fail(c, 400, 'তথ্য ঠিক নেই।');

  const name = asText(body.name, 40);
  if (!name) return fail(c, 400, 'পার্টনারের নাম দিন (সর্বোচ্চ ৪০ অক্ষর)।');

  const session = await sessionPartner(c);
  if (!session) return fail(c, 401, 'নাম বদলাতে আগে লগইন করুন।');
  const canResetPin = session.id === 1 && session.id !== partnerId;
  if (session.id !== partnerId && !session.isDealer && !canResetPin) {
    return fail(c, 403, 'নিজের নামই বদলাতে পারবেন।');
  }

  const existing = await c.env.DB.prepare('SELECT id, name, phone, pin_hash FROM partners WHERE id = ?')
    .bind(partnerId)
    .first<PartnerDbRow>();
  if (!existing) return fail(c, 404, 'পার্টনার পাওয়া যায়নি।');

  let pinHash = existing.pin_hash;
  if (body.newPin !== undefined) {
    const newPin = asPin(body.newPin);
    if (!newPin) return fail(c, 400, 'পিন হবে ৪ থেকে ৬ অঙ্কের, শুধু সংখ্যা।');
    if (!canResetPin) {
      if (!existing.pin_hash) return fail(c, 400, 'এই পার্টনারের এখনো কোনো পিন সেট করা নেই।');
      const oldPin = asPin(body.oldPin);
      const oldOk = oldPin ? await verifyPin(oldPin, existing.pin_hash) : false;
      if (!oldOk) return fail(c, 403, 'পুরনো পিন ঠিক নেই।');
    }
    pinHash = await hashPin(newPin);
  }

  const phone = body.phone === undefined ? existing.phone : asOptionalText(body.phone, 30);
  if (phone === null) return fail(c, 400, 'ফোন নম্বর ঠিক নেই।');

  const others = await c.env.DB.prepare('SELECT id, name, phone FROM partners').all<PartnerDbRow>();
  if (others.results.some((partner) => partner.id !== partnerId && sameName(partner.name, name))) {
    return fail(c, 409, `‘${name}’ নামে আরেকজন পার্টনার আছে।`);
  }

  const now = nowIso();
  await c.env.DB.prepare('UPDATE partners SET name = ?, phone = ?, pin_hash = ? WHERE id = ?')
    .bind(name, phone, pinHash, partnerId)
    .run();
  await c.env.DB.prepare(
    `INSERT INTO audit_log
      (book_id, entity, entity_id, action, before_json, after_json, actor_name, created_at)
     VALUES (NULL, 'partner', ?, 'update', ?, ?, ?, ?)`,
  )
    .bind(
      partnerId,
      safeJson({ name: existing.name, phone: existing.phone }),
      safeJson({ name, phone }),
      actorFrom(body),
      now,
    )
    .run();

  await announce(c, 'partners', null, {
    ...noticeBase(session, null),
    title: `${session.name} পার্টনারের তথ্য বদলেছেন`,
    body: existing.name !== name ? `“${existing.name}” → “${name}”` : `“${name}”`,
  });
  schedule(c, backupBooksForPartner(c.env, partnerId));
  return c.json({ ok: true });
});

app.post('/api/books/:id/expenses', async (c) => {
  const bookId = parseId(c.req.param('id'));
  if (!bookId) return fail(c, 400, 'খাতার নম্বর ঠিক নেই।');
  const body = await readJson(c);
  if (!body) return fail(c, 400, 'তথ্য ঠিক নেই।');

  const partnerId = asPositiveInt(body.partnerId);
  const entryDate = asDateString(body.entryDate);
  const description = asText(body.description, 120);
  const amountPaise = asPositiveInt(body.amountPaise, 1, MAX_AMOUNT_PAISE);
  const quantity = asOptionalText(body.quantity ?? '', 40);

  if (!partnerId) return fail(c, 400, 'পার্টনার ঠিক নেই।');
  if (!entryDate) return fail(c, 400, 'তারিখ ঠিক নেই।');
  if (!description) return fail(c, 400, 'কোন কাজে খরচ হয়েছে তা লিখুন (সর্বোচ্চ ১২০ অক্ষর)।');
  if (!amountPaise) return fail(c, 400, 'টাকার পরিমাণ সঠিকভাবে লিখুন (শূন্যের বেশি, সর্বোচ্চ দুই দশমিক)।');
  if (quantity === null) return fail(c, 400, 'পিজ/বস্তার লেখা খুব বড়।');

  const writer = await requireWriter(c, partnerId);
  if (writer instanceof Response) return writer;

  const [book, member] = await Promise.all([
    c.env.DB.prepare('SELECT id FROM books WHERE id = ?').bind(bookId).first<{ id: number }>(),
    c.env.DB.prepare('SELECT 1 AS ok FROM book_partners WHERE book_id = ? AND partner_id = ?')
      .bind(bookId, partnerId)
      .first<{ ok: number }>(),
  ]);
  if (!book) return fail(c, 404, 'খাতা পাওয়া যায়নি।');
  if (!member) return fail(c, 404, 'এই পার্টনারের পাতা এই খাতায় নেই।');

  const now = nowIso();
  const after = {
    id: 0,
    bookId,
    partnerId,
    entryDate,
    description,
    amountPaise,
    quantity,
    createdAt: now,
    updatedAt: now,
  };

  const [insertResult] = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO expenses
        (book_id, partner_id, entry_date, description, amount_paise, quantity, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(bookId, partnerId, entryDate, description, amountPaise, quantity, now, now),
    c.env.DB.prepare(
      `INSERT INTO audit_log
        (book_id, entity, entity_id, action, before_json, after_json, actor_name, created_at)
       VALUES (?, 'expense', (SELECT last_insert_rowid()), 'create', NULL, ?, ?, ?)`,
    ).bind(bookId, safeJson(after), actorFrom(body), now),
  ]);

  await announce(c, 'book', bookId, {
    ...noticeBase(writer, bookId),
    title: `${writer.name} নতুন খরচ যোগ করেছেন`,
    body: expenseLine(await placeLabel(c.env, partnerId), amountPaise, description, quantity),
  });
  schedule(c, backupBookSafely(c.env, bookId));
  return c.json({ ok: true, id: Number(insertResult.meta.last_row_id) }, 201);
});

app.patch('/api/expenses/:id', async (c) => {
  const expenseId = parseId(c.req.param('id'));
  if (!expenseId) return fail(c, 400, 'এন্ট্রির নম্বর ঠিক নেই।');
  const body = await readJson(c);
  if (!body) return fail(c, 400, 'তথ্য ঠিক নেই।');

  const entryDate = asDateString(body.entryDate);
  const description = asText(body.description, 120);
  const amountPaise = asPositiveInt(body.amountPaise, 1, MAX_AMOUNT_PAISE);
  const quantity = asOptionalText(body.quantity ?? '', 40);
  if (!entryDate) return fail(c, 400, 'তারিখ ঠিক নেই।');
  if (!description) return fail(c, 400, 'কোন কাজে খরচ হয়েছে তা লিখুন।');
  if (!amountPaise) return fail(c, 400, 'টাকার পরিমাণ সঠিকভাবে লিখুন।');
  if (quantity === null) return fail(c, 400, 'পিজ/বস্তার লেখা খুব বড়।');

  const existing = await c.env.DB.prepare(
    `SELECT id, book_id, partner_id, entry_date, description, amount_paise, quantity, created_at, updated_at
     FROM expenses WHERE id = ?`,
  )
    .bind(expenseId)
    .first<ExpenseDbRow>();
  if (!existing) return fail(c, 404, 'এন্ট্রি পাওয়া যায়নি।');

  const writer = await requireWriter(c, existing.partner_id);
  if (writer instanceof Response) return writer;

  if (
    typeof body.expectedUpdatedAt === 'string' &&
    body.expectedUpdatedAt !== existing.updated_at
  ) {
    return fail(c, 409, 'অন্য কেউ এই এন্ট্রি পরিবর্তন করেছে। পাতাটি রিফ্রেশ করুন।');
  }

  const updatedAt = nextIso(existing.updated_at);
  const updateResult = await c.env.DB.prepare(
    `UPDATE expenses
     SET entry_date = ?, description = ?, amount_paise = ?, quantity = ?, updated_at = ?
     WHERE id = ? AND updated_at = ?`,
  )
    .bind(entryDate, description, amountPaise, quantity, updatedAt, expenseId, existing.updated_at)
    .run();
  if (updateResult.meta.changes === 0) {
    return fail(c, 409, 'অন্য কেউ এই এন্ট্রি পরিবর্তন করেছে। পাতাটি রিফ্রেশ করুন।');
  }

  await c.env.DB.prepare(
    `INSERT INTO audit_log
      (book_id, entity, entity_id, action, before_json, after_json, actor_name, created_at)
     VALUES (?, 'expense', ?, 'update', ?, ?, ?, ?)`,
  )
    .bind(
      existing.book_id,
      expenseId,
      safeJson({
        entryDate: existing.entry_date,
        description: existing.description,
        amountPaise: existing.amount_paise,
        quantity: existing.quantity,
      }),
      safeJson({ entryDate, description, amountPaise, quantity }),
      actorFrom(body),
      updatedAt,
    )
    .run();

  await announce(c, 'book', existing.book_id, {
    ...noticeBase(writer, existing.book_id),
    title: `${writer.name} খরচ এডিট করেছেন`,
    body: expenseLine(
      await placeLabel(c.env, existing.partner_id),
      amountPaise,
      description,
      quantity,
    ),
  });
  schedule(c, backupBookSafely(c.env, existing.book_id));
  return c.json({ ok: true });
});

app.delete('/api/expenses/:id', async (c) => {
  const expenseId = parseId(c.req.param('id'));
  if (!expenseId) return fail(c, 400, 'এন্ট্রির নম্বর ঠিক নেই।');
  const body = (await readJson(c)) ?? {};

  const existing = await c.env.DB.prepare(
    `SELECT id, book_id, partner_id, entry_date, description, amount_paise, created_at, updated_at
     FROM expenses WHERE id = ?`,
  )
    .bind(expenseId)
    .first<ExpenseDbRow>();
  if (!existing) return fail(c, 404, 'এন্ট্রি পাওয়া যায়নি।');

  const deleteWriter = await requireWriter(c, existing.partner_id);
  if (deleteWriter instanceof Response) return deleteWriter;

  if (
    typeof body.expectedUpdatedAt === 'string' &&
    body.expectedUpdatedAt !== existing.updated_at
  ) {
    return fail(c, 409, 'অন্য কেউ এই এন্ট্রি পরিবর্তন করেছে। পাতাটি রিফ্রেশ করুন।');
  }

  const deleteResult = await c.env.DB.prepare(
    'DELETE FROM expenses WHERE id = ? AND updated_at = ?',
  )
    .bind(expenseId, existing.updated_at)
    .run();
  if (deleteResult.meta.changes === 0) {
    return fail(c, 409, 'অন্য কেউ এই এন্ট্রি পরিবর্তন করেছে। পাতাটি রিফ্রেশ করুন।');
  }

  await c.env.DB.prepare(
    `INSERT INTO audit_log
      (book_id, entity, entity_id, action, before_json, after_json, actor_name, created_at)
     VALUES (?, 'expense', ?, 'delete', ?, NULL, ?, ?)`,
  )
    .bind(
      existing.book_id,
      expenseId,
      safeJson({
        entryDate: existing.entry_date,
        description: existing.description,
        amountPaise: existing.amount_paise,
      }),
      actorFrom(body),
      nowIso(),
    )
    .run();

  await announce(c, 'book', existing.book_id, {
    ...noticeBase(deleteWriter, existing.book_id),
    title: `${deleteWriter.name} খরচ মুছে ফেলেছেন`,
    body: expenseLine(
      await placeLabel(c.env, existing.partner_id),
      existing.amount_paise,
      existing.description,
    ),
  });
  schedule(c, backupBookSafely(c.env, existing.book_id));
  return c.json({ ok: true });
});

app.post('/api/books/:id/sales', async (c) => {
  const bookId = parseId(c.req.param('id'));
  if (!bookId) return fail(c, 400, 'খাতার নম্বর ঠিক নেই।');
  const body = await readJson(c);
  if (!body) return fail(c, 400, 'তথ্য ঠিক নেই।');

  const entryDate = asDateString(body.entryDate);
  const party = asText(body.party, 60);
  const pieces = asPositiveInt(body.pieces, 1, MAX_PIECES);
  const weightHundredths = asPositiveInt(body.weightHundredths, 1, MAX_WEIGHT_HUNDREDTHS);
  const pricePaise = asPositiveInt(body.pricePaise, 1, MAX_PRICE_PAISE);

  if (!entryDate) return fail(c, 400, 'তারিখ ঠিক নেই।');
  if (!party) return fail(c, 400, 'কে বিক্রি করেছে বা কিনেছে তার নাম লিখুন (সর্বোচ্চ ৬০ অক্ষর)।');
  if (!pieces) return fail(c, 400, 'পিসের সংখ্যা সঠিকভাবে লিখুন।');
  if (!weightHundredths) return fail(c, 400, 'ওজন কেজিতে সঠিকভাবে লিখুন (সর্বোচ্চ দুই দশমিক)।');
  if (!pricePaise) return fail(c, 400, 'প্রতি কেজির দাম সঠিকভাবে লিখুন (সর্বোচ্চ দুই দশমিক)।');

  const saleWriter = await requireWriterId(c);
  if (saleWriter instanceof Response) return saleWriter;

  const book = await c.env.DB.prepare('SELECT id FROM books WHERE id = ?')
    .bind(bookId)
    .first<{ id: number }>();
  if (!book) return fail(c, 404, 'খাতা পাওয়া যায়নি।');

  const totalPaise = calculateSaleTotalPaise(weightHundredths, pricePaise);
  const now = nowIso();
  const after = {
    id: 0,
    entryDate,
    party,
    pieces,
    weightHundredths,
    pricePaise,
    totalPaise,
    createdAt: now,
    updatedAt: now,
  };

  const [insertResult] = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO sales
        (book_id, entry_date, party, pieces, weight_hundredths, price_paise, total_paise, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(bookId, entryDate, party, pieces, weightHundredths, pricePaise, totalPaise, now, now),
    c.env.DB.prepare(
      `INSERT INTO audit_log
        (book_id, entity, entity_id, action, before_json, after_json, actor_name, created_at)
       VALUES (?, 'sale', (SELECT last_insert_rowid()), 'create', NULL, ?, ?, ?)`,
    ).bind(bookId, safeJson(after), actorFrom(body), now),
  ]);

  await announce(c, 'book', bookId, {
    ...noticeBase(saleWriter, bookId),
    title: `${saleWriter.name} নতুন বিক্রি যোগ করেছেন`,
    body: saleLine(party, pieces, weightHundredths, totalPaise),
  });
  schedule(c, backupBookSafely(c.env, bookId));
  return c.json({ ok: true, id: Number(insertResult.meta.last_row_id) }, 201);
});

app.patch('/api/sales/:id', async (c) => {
  const saleId = parseId(c.req.param('id'));
  if (!saleId) return fail(c, 400, 'এন্ট্রির নম্বর ঠিক নেই।');
  const body = await readJson(c);
  if (!body) return fail(c, 400, 'তথ্য ঠিক নেই।');

  const entryDate = asDateString(body.entryDate);
  const party = asText(body.party, 60);
  const pieces = asPositiveInt(body.pieces, 1, MAX_PIECES);
  const weightHundredths = asPositiveInt(body.weightHundredths, 1, MAX_WEIGHT_HUNDREDTHS);
  const pricePaise = asPositiveInt(body.pricePaise, 1, MAX_PRICE_PAISE);
  if (!entryDate) return fail(c, 400, 'তারিখ ঠিক নেই।');
  if (!party) return fail(c, 400, 'কে বিক্রি করেছে বা কিনেছে তার নাম লিখুন।');
  if (!pieces) return fail(c, 400, 'পিসের সংখ্যা সঠিকভাবে লিখুন।');
  if (!weightHundredths) return fail(c, 400, 'ওজন কেজিতে সঠিকভাবে লিখুন।');
  if (!pricePaise) return fail(c, 400, 'প্রতি কেজির দাম সঠিকভাবে লিখুন।');

  const existing = await c.env.DB.prepare(
    `SELECT id, book_id, entry_date, party, pieces, weight_hundredths, price_paise, total_paise,
            created_at, updated_at
     FROM sales WHERE id = ?`,
  )
    .bind(saleId)
    .first<SaleDbRow>();
  if (!existing) return fail(c, 404, 'এন্ট্রি পাওয়া যায়নি।');

  const saleWriter = await requireWriterId(c);
  if (saleWriter instanceof Response) return saleWriter;

  if (
    typeof body.expectedUpdatedAt === 'string' &&
    body.expectedUpdatedAt !== existing.updated_at
  ) {
    return fail(c, 409, 'অন্য কেউ এই এন্ট্রি পরিবর্তন করেছে। পাতাটি রিফ্রেশ করুন।');
  }

  const totalPaise = calculateSaleTotalPaise(weightHundredths, pricePaise);
  const updatedAt = nextIso(existing.updated_at);
  const updateResult = await c.env.DB.prepare(
    `UPDATE sales
     SET entry_date = ?, party = ?, pieces = ?, weight_hundredths = ?, price_paise = ?,
         total_paise = ?, updated_at = ?
     WHERE id = ? AND updated_at = ?`,
  )
    .bind(
      entryDate,
      party,
      pieces,
      weightHundredths,
      pricePaise,
      totalPaise,
      updatedAt,
      saleId,
      existing.updated_at,
    )
    .run();
  if (updateResult.meta.changes === 0) {
    return fail(c, 409, 'অন্য কেউ এই এন্ট্রি পরিবর্তন করেছে। পাতাটি রিফ্রেশ করুন।');
  }

  await c.env.DB.prepare(
    `INSERT INTO audit_log
      (book_id, entity, entity_id, action, before_json, after_json, actor_name, created_at)
     VALUES (?, 'sale', ?, 'update', ?, ?, ?, ?)`,
  )
    .bind(
      existing.book_id,
      saleId,
      safeJson({
        entryDate: existing.entry_date,
        party: existing.party,
        pieces: existing.pieces,
        weightHundredths: existing.weight_hundredths,
        pricePaise: existing.price_paise,
        totalPaise: existing.total_paise,
      }),
      safeJson({ entryDate, party, pieces, weightHundredths, pricePaise, totalPaise }),
      actorFrom(body),
      updatedAt,
    )
    .run();

  await announce(c, 'book', existing.book_id, {
    ...noticeBase(saleWriter, existing.book_id),
    title: `${saleWriter.name} বিক্রি এডিট করেছেন`,
    body: saleLine(party, pieces, weightHundredths, totalPaise),
  });
  schedule(c, backupBookSafely(c.env, existing.book_id));
  return c.json({ ok: true });
});

app.delete('/api/sales/:id', async (c) => {
  const saleId = parseId(c.req.param('id'));
  if (!saleId) return fail(c, 400, 'এন্ট্রির নম্বর ঠিক নেই।');
  const body = (await readJson(c)) ?? {};

  const existing = await c.env.DB.prepare(
    `SELECT id, book_id, entry_date, party, pieces, weight_hundredths, price_paise, total_paise,
            created_at, updated_at
     FROM sales WHERE id = ?`,
  )
    .bind(saleId)
    .first<SaleDbRow>();
  if (!existing) return fail(c, 404, 'এন্ট্রি পাওয়া যায়নি।');

  const saleDeleteWriter = await requireWriterId(c);
  if (saleDeleteWriter instanceof Response) return saleDeleteWriter;

  if (
    typeof body.expectedUpdatedAt === 'string' &&
    body.expectedUpdatedAt !== existing.updated_at
  ) {
    return fail(c, 409, 'অন্য কেউ এই এন্ট্রি পরিবর্তন করেছে। পাতাটি রিফ্রেশ করুন।');
  }

  const deleteResult = await c.env.DB.prepare('DELETE FROM sales WHERE id = ? AND updated_at = ?')
    .bind(saleId, existing.updated_at)
    .run();
  if (deleteResult.meta.changes === 0) {
    return fail(c, 409, 'অন্য কেউ এই এন্ট্রি পরিবর্তন করেছে। পাতাটি রিফ্রেশ করুন।');
  }

  await c.env.DB.prepare(
    `INSERT INTO audit_log
      (book_id, entity, entity_id, action, before_json, after_json, actor_name, created_at)
     VALUES (?, 'sale', ?, 'delete', ?, NULL, ?, ?)`,
  )
    .bind(
      existing.book_id,
      saleId,
      safeJson({
        entryDate: existing.entry_date,
        party: existing.party,
        pieces: existing.pieces,
        weightHundredths: existing.weight_hundredths,
        pricePaise: existing.price_paise,
        totalPaise: existing.total_paise,
      }),
      actorFrom(body),
      nowIso(),
    )
    .run();

  await announce(c, 'book', existing.book_id, {
    ...noticeBase(saleDeleteWriter, existing.book_id),
    title: `${saleDeleteWriter.name} বিক্রি মুছে ফেলেছেন`,
    body: saleLine(
      existing.party,
      existing.pieces,
      existing.weight_hundredths,
      existing.total_paise,
    ),
  });
  schedule(c, backupBookSafely(c.env, existing.book_id));
  return c.json({ ok: true });
});

app.get('/api/books/:id/backup-info', async (c) => {
  const bookId = parseId(c.req.param('id'));
  if (!bookId) return fail(c, 400, 'খাতার নম্বর ঠিক নেই।');
  if (!c.env.BACKUPS) return c.json({ configured: false, backedUp: false });
  const object = await c.env.BACKUPS.head(`books/${bookId}/latest.json`);
  return c.json({
    configured: true,
    backedUp: Boolean(object),
    uploaded: object?.uploaded?.toISOString() ?? null,
    size: object?.size ?? null,
  });
});

app.get('/api/push/key', async (c) => {
  try {
    const publicKey = await getVapidPublicKey(c.env);
    return c.json({ publicKey });
  } catch (error) {
    console.error('push key failed', error);
    return fail(c, 500, 'নোটিফিকেশনের চাবি তৈরি করা যায়নি।');
  }
});

app.post('/api/push/subscribe', async (c) => {
  const session = await sessionPartner(c);
  if (!session) return fail(c, 401, 'নোটিফিকেশন চালু করতে আগে লগইন করুন।');
  const body = await readJson(c);
  if (!body) return fail(c, 400, 'তথ্য ঠিক নেই।');
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
  const keys = (body.keys ?? {}) as Record<string, unknown>;
  const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh.trim() : '';
  const auth = typeof keys.auth === 'string' ? keys.auth.trim() : '';
  let endpointUrl: URL | null = null;
  try {
    endpointUrl = new URL(endpoint);
  } catch {
    endpointUrl = null;
  }
  if (!endpointUrl || endpointUrl.protocol !== 'https:') {
    return fail(c, 400, 'পুশ ঠিকানা ঠিক নেই।');
  }
  if (!p256dh || !auth) return fail(c, 400, 'পুশ চাবি ঠিক নেই।');
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (partner_id, endpoint, p256dh, auth, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET
       partner_id = excluded.partner_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       updated_at = excluded.updated_at`,
  )
    .bind(session.id, endpoint, p256dh, auth, now, now)
    .run();
  return c.json({ ok: true });
});

app.post('/api/push/unsubscribe', async (c) => {
  const session = await sessionPartner(c);
  if (!session) return fail(c, 401, 'নোটিফিকেশন বন্ধ করতে আগে লগইন করুন।');
  const body = await readJson(c);
  if (!body) return fail(c, 400, 'তথ্য ঠিক নেই।');
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
  if (!endpoint) return fail(c, 400, 'পুশ ঠিকানা ঠিক নেই।');
  await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND partner_id = ?')
    .bind(endpoint, session.id)
    .run();
  return c.json({ ok: true });
});

app.get('/api/notifications/latest', async (c) => {
  const notification = await latestNotification(c.env);
  return c.json({ notification });
});

app.get('/api/ws', async (c) => {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') {
    return fail(c, 400, 'WebSocket সংযোগ প্রয়োজন।');
  }
  const stub = c.env.LEDGER_ROOM.get(c.env.LEDGER_ROOM.idFromName('global'));
  const roomUrl = new URL(c.req.url);
  roomUrl.protocol = 'https:';
  roomUrl.hostname = 'ledger-room';
  roomUrl.port = '';
  return stub.fetch(new Request(roomUrl, c.req.raw));
});

app.notFound((c) => c.json({ error: 'ঠিকানা পাওয়া যায়নি।' }, 404));

app.onError((error, c) => {
  console.error('request failed', error);
  return c.json({ error: 'সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।' }, 500);
});

export default app;
