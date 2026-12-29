CREATE TABLE partners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE books (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE book_partners (
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  partner_id INTEGER NOT NULL REFERENCES partners(id),
  position INTEGER NOT NULL,
  PRIMARY KEY (book_id, partner_id)
);

CREATE INDEX idx_book_partners_book ON book_partners(book_id, position);

CREATE TABLE expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  partner_id INTEGER NOT NULL REFERENCES partners(id),
  entry_date TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_expenses_book_partner_date ON expenses(book_id, partner_id, entry_date, id);

CREATE TABLE sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  entry_date TEXT NOT NULL,
  party TEXT NOT NULL,
  pieces INTEGER NOT NULL CHECK (pieces > 0),
  weight_hundredths INTEGER NOT NULL CHECK (weight_hundredths > 0),
  price_paise INTEGER NOT NULL CHECK (price_paise > 0),
  total_paise INTEGER NOT NULL CHECK (total_paise > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_sales_book_date ON sales(book_id, entry_date, id);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER,
  entity TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  actor_name TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO partners (id, name, phone, created_at) VALUES
  (1, 'রিয়াজ', '', '2026-12-25T00:00:00.000Z'),
  (2, 'মাঈন', '', '2026-12-25T00:00:00.000Z'),
  (3, 'হোসেন', '', '2026-12-25T00:00:00.000Z'),
  (4, 'পার্টনার ৪', '', '2026-12-25T00:00:00.000Z');

INSERT INTO books (id, name, created_at) VALUES
  (1, 'প্রথম খাতা', '2026-12-25T00:00:00.000Z');

INSERT INTO book_partners (book_id, partner_id, position) VALUES
  (1, 1, 1),
  (1, 2, 2),
  (1, 3, 3),
  (1, 4, 4);
