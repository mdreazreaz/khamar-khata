export interface Partner {
  id: number;
  name: string;
  phone: string;
  isDealer: boolean;
}

export interface BookListItem {
  id: number;
  name: string;
  createdAt: string;
  partnerCount: number;
}

export interface Bootstrap {
  books: BookListItem[];
  partners: Partner[];
}

export interface ExpenseEntry {
  id: number;
  partnerId: number;
  entryDate: string;
  description: string;
  amountPaise: number;
  quantity: string;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerPage extends Partner {
  position: number;
  totalPaise: number;
  entries: ExpenseEntry[];
}

export interface SaleEntry {
  id: number;
  entryDate: string;
  party: string;
  pieces: number;
  weightHundredths: number;
  pricePaise: number;
  totalPaise: number;
  createdAt: string;
  updatedAt: string;
}

export interface BookTotals {
  totalExpensePaise: number;
  totalSalesPaise: number;
  profitPaise: number;
  totalPieces: number;
  totalWeightHundredths: number;
}

export interface BookState {
  book: { id: number; name: string; createdAt: string };
  partners: PartnerPage[];
  sales: SaleEntry[];
  totals: BookTotals;
}

export interface LoginInput {
  partnerId: number;
  pin: string;
}

export interface LoginResult {
  token: string;
  partner: Partner;
}

export interface CreateBookInput {
  name: string;
  partnerIds: number[];
  newPartnerNames: string[];
  newPartnerPins: string[];
  actorName?: string;
}

export interface ExpenseInput {
  partnerId: number;
  entryDate: string;
  description: string;
  amountPaise: number;
  quantity?: string;
  actorName?: string;
}

export interface ExpenseUpdateInput {
  entryDate: string;
  description: string;
  amountPaise: number;
  quantity?: string;
  expectedUpdatedAt?: string;
  actorName?: string;
}

export interface SaleInput {
  entryDate: string;
  party: string;
  pieces: number;
  weightHundredths: number;
  pricePaise: number;
  actorName?: string;
}

export interface SaleUpdateInput {
  entryDate: string;
  party: string;
  pieces: number;
  weightHundredths: number;
  pricePaise: number;
  expectedUpdatedAt?: string;
  actorName?: string;
}

export interface PartnerUpdateInput {
  name: string;
  phone?: string;
  newPin?: string;
  oldPin?: string;
  actorName?: string;
}

export interface DeleteInput {
  expectedUpdatedAt?: string;
  actorName?: string;
}

export interface ChangeNotice {
  id: number;
  title: string;
  body: string;
  actorPartnerId: number | null;
  actorName: string;
  bookId: number | null;
}

export interface ChangeEvent {
  type: 'changed' | 'connected';
  scope?: 'book' | 'partners' | 'books';
  bookId?: number | null;
  notice?: ChangeNotice;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushKeyResult {
  publicKey: string;
}
