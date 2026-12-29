import type {
  BookListItem,
  BookState,
  Bootstrap,
  ChangeEvent,
  ChangeNotice,
  ExpenseEntry,
  Partner,
  PartnerPage,
  SaleEntry,
} from '../shared/types';
import type { Env } from './env';
import { recordNotice } from './push';

interface BookRow {
  id: number;
  name: string;
  created_at: string;
}

interface PartnerRow {
  id: number;
  name: string;
  phone: string;
  is_dealer: number;
}

interface BookPartnerRow extends PartnerRow {
  position: number;
}

interface ExpenseRow {
  id: number;
  partner_id: number;
  entry_date: string;
  description: string;
  amount_paise: number;
  quantity: string;
  created_at: string;
  updated_at: string;
}

interface SaleRow {
  id: number;
  entry_date: string;
  party: string;
  pieces: number;
  weight_hundredths: number;
  price_paise: number;
  total_paise: number;
  created_at: string;
  updated_at: string;
}

export async function loadBookState(env: Env, bookId: number): Promise<BookState | null> {
  const book = await env.DB.prepare('SELECT id, name, created_at FROM books WHERE id = ?')
    .bind(bookId)
    .first<BookRow>();
  if (!book) return null;

  const [partnerResult, expenseResult, saleResult] = await Promise.all([
    env.DB.prepare(
      `SELECT p.id, p.name, p.phone, p.is_dealer, bp.position
       FROM book_partners bp
       JOIN partners p ON p.id = bp.partner_id
       WHERE bp.book_id = ?
       ORDER BY bp.position ASC, p.id ASC`,
    )
      .bind(bookId)
      .all<BookPartnerRow>(),
    env.DB.prepare(
      `SELECT id, partner_id, entry_date, description, amount_paise, quantity, created_at, updated_at
       FROM expenses
       WHERE book_id = ?
       ORDER BY entry_date ASC, id ASC`,
    )
      .bind(bookId)
      .all<ExpenseRow>(),
    env.DB.prepare(
      `SELECT id, entry_date, party, pieces, weight_hundredths, price_paise, total_paise,
              created_at, updated_at
       FROM sales
       WHERE book_id = ?
       ORDER BY entry_date ASC, id ASC`,
    )
      .bind(bookId)
      .all<SaleRow>(),
  ]);

  const partnerPages: PartnerPage[] = partnerResult.results.map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    isDealer: row.is_dealer === 1,
    position: row.position,
    totalPaise: 0,
    entries: [],
  }));
  const pageById = new Map<number, PartnerPage>();
  for (const page of partnerPages) pageById.set(page.id, page);

  for (const row of expenseResult.results) {
    const page = pageById.get(row.partner_id);
    if (!page) continue;
    const entry: ExpenseEntry = {
      id: row.id,
      partnerId: row.partner_id,
      entryDate: row.entry_date,
      description: row.description,
      amountPaise: row.amount_paise,
      quantity: row.quantity,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
    page.entries.push(entry);
    page.totalPaise += row.amount_paise;
  }

  const sales: SaleEntry[] = saleResult.results.map((row) => ({
    id: row.id,
    entryDate: row.entry_date,
    party: row.party,
    pieces: row.pieces,
    weightHundredths: row.weight_hundredths,
    pricePaise: row.price_paise,
    totalPaise: row.total_paise,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  const totals = {
    totalExpensePaise: partnerPages.reduce((sum, page) => sum + page.totalPaise, 0),
    totalSalesPaise: sales.reduce((sum, sale) => sum + sale.totalPaise, 0),
    profitPaise: 0,
    totalPieces: sales.reduce((sum, sale) => sum + sale.pieces, 0),
    totalWeightHundredths: sales.reduce((sum, sale) => sum + sale.weightHundredths, 0),
  };
  totals.profitPaise = totals.totalSalesPaise - totals.totalExpensePaise;

  return {
    book: { id: book.id, name: book.name, createdAt: book.created_at },
    partners: partnerPages,
    sales,
    totals,
  };
}

export async function loadBootstrap(env: Env): Promise<Bootstrap> {
  const [bookResult, partnerResult] = await Promise.all([
    env.DB.prepare(
      `SELECT b.id, b.name, b.created_at,
              (SELECT COUNT(*) FROM book_partners bp WHERE bp.book_id = b.id) AS partner_count
       FROM books b
       ORDER BY b.id ASC`,
    ).all<BookRow & { partner_count: number }>(),
    env.DB.prepare('SELECT id, name, phone, is_dealer FROM partners ORDER BY id ASC').all<PartnerRow>(),
  ]);

  const books: BookListItem[] = bookResult.results.map((row) => ({
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    partnerCount: row.partner_count,
  }));
  const partners: Partner[] = partnerResult.results.map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    isDealer: row.is_dealer === 1,
  }));

  return { books, partners };
}

export async function backupBook(env: Env, bookId: number): Promise<void> {
  if (!env.BACKUPS) return;
  const state = await loadBookState(env, bookId);
  if (!state) return;
  const now = new Date().toISOString();
  const body = JSON.stringify({ backedUpAt: now, state });
  const stamp = `${now.replace(/[:.]/g, '-')}-${crypto.randomUUID().slice(0, 8)}`;
  await Promise.all([
    env.BACKUPS.put(`books/${bookId}/latest.json`, body, {
      httpMetadata: { contentType: 'application/json' },
    }),
    env.BACKUPS.put(`books/${bookId}/history/${stamp}.json`, body, {
      httpMetadata: { contentType: 'application/json' },
    }),
  ]);
}

export async function backupBookSafely(env: Env, bookId: number): Promise<void> {
  try {
    await backupBook(env, bookId);
  } catch (error) {
    console.error('backup failed', bookId, error);
  }
}

export async function backupBooksForPartner(env: Env, partnerId: number): Promise<void> {
  const result = await env.DB.prepare('SELECT book_id FROM book_partners WHERE partner_id = ?')
    .bind(partnerId)
    .all<{ book_id: number }>();
  await Promise.all(result.results.map((row) => backupBookSafely(env, row.book_id)));
}

export async function notifyChange(env: Env, event: ChangeEvent): Promise<void> {
  try {
    const stub = env.LEDGER_ROOM.get(env.LEDGER_ROOM.idFromName('global'));
    await stub.fetch('https://ledger-room/broadcast', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(event),
    });
  } catch (error) {
    console.error('broadcast failed', error);
  }
}

export async function publishChange(
  env: Env,
  event: { scope: NonNullable<ChangeEvent['scope']>; bookId?: number | null },
  notice: Omit<ChangeNotice, 'id'>,
): Promise<ChangeNotice | null> {
  let saved: ChangeNotice | null = null;
  try {
    saved = await recordNotice(env, notice);
  } catch (error) {
    console.error('notice failed', error);
  }
  await notifyChange(env, {
    type: 'changed',
    scope: event.scope,
    bookId: event.bookId ?? null,
    ...(saved ? { notice: saved } : {}),
  });
  return saved;
}
