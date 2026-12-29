import type {
  BookState,
  Bootstrap,
  CreateBookInput,
  DeleteInput,
  ExpenseInput,
  ExpenseUpdateInput,
  PartnerUpdateInput,
  PushKeyResult,
  PushSubscriptionInput,
  SaleInput,
  SaleUpdateInput,
} from '../../shared/types';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(init?.headers ?? {}),
      },
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না। অনলাইনে আবার চেষ্টা করুন।', 0);
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।';
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export function fetchBootstrap(): Promise<Bootstrap> {
  return request<Bootstrap>('/api/bootstrap');
}

export async function login(partnerId: number, pin: string): Promise<void> {
  await request('/api/login', {
    method: 'POST',
    body: JSON.stringify({ partnerId, pin }),
  });
}

export async function logout(): Promise<void> {
  await request('/api/logout', { method: 'POST' });
}

export async function fetchMe(): Promise<number | null> {
  try {
    const data = await request<{ partner?: { id: number } }>('/api/me');
    return data.partner?.id ?? null;
  } catch {
    return null;
  }
}

export function fetchBook(bookId: number): Promise<BookState> {
  return request<BookState>(`/api/books/${bookId}`);
}

export function createBook(input: CreateBookInput): Promise<{ ok: true; bookId: number; state: BookState }> {
  return request('/api/books', { method: 'POST', body: JSON.stringify(input) });
}

export function updatePartner(partnerId: number, input: PartnerUpdateInput): Promise<{ ok: true }> {
  return request(`/api/partners/${partnerId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function createExpense(
  bookId: number,
  input: ExpenseInput,
): Promise<{ ok: true; id: number }> {
  return request(`/api/books/${bookId}/expenses`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateExpense(
  expenseId: number,
  input: ExpenseUpdateInput,
): Promise<{ ok: true }> {
  return request(`/api/expenses/${expenseId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteExpense(expenseId: number, input: DeleteInput): Promise<{ ok: true }> {
  return request(`/api/expenses/${expenseId}`, {
    method: 'DELETE',
    body: JSON.stringify(input),
  });
}

export function createSale(bookId: number, input: SaleInput): Promise<{ ok: true; id: number }> {
  return request(`/api/books/${bookId}/sales`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateSale(saleId: number, input: SaleUpdateInput): Promise<{ ok: true }> {
  return request(`/api/sales/${saleId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteSale(saleId: number, input: DeleteInput): Promise<{ ok: true }> {
  return request(`/api/sales/${saleId}`, {
    method: 'DELETE',
    body: JSON.stringify(input),
  });
}

export function fetchPushKey(): Promise<PushKeyResult> {
  return request('/api/push/key');
}

export function savePushSubscription(input: PushSubscriptionInput): Promise<{ ok: true }> {
  return request('/api/push/subscribe', { method: 'POST', body: JSON.stringify(input) });
}

export function removePushSubscription(endpoint: string): Promise<{ ok: true }> {
  return request('/api/push/unsubscribe', {
    method: 'POST',
    body: JSON.stringify({ endpoint }),
  });
}
