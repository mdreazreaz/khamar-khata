ALTER TABLE partners ADD COLUMN pin_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE partners ADD COLUMN is_dealer INTEGER NOT NULL DEFAULT 0;
ALTER TABLE expenses ADD COLUMN quantity TEXT NOT NULL DEFAULT '';

CREATE TABLE sessions (
  token TEXT PRIMARY KEY,
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

UPDATE partners SET pin_hash = 'pbkdf2$100000$e0c32c1fb3527c7015f0e2f64a718d2c$1800d62a67018363ec015ebf3e6f2214f761e03a466326d4b00685edf98107a1' WHERE id = 1;
UPDATE partners SET pin_hash = 'pbkdf2$100000$2e44004292a1fb24dde76f49266319a5$aeff0b5c50c28c49ba9b562c68fa5903ba022700986ac1396df80f0222364c11' WHERE id = 2;
UPDATE partners SET pin_hash = 'pbkdf2$100000$8fe02927582bc596ee36ab73020b7477$ae12685460a9841995970208c1f896da51ca750df47253380416a35d231a9ad8' WHERE id = 3;

DELETE FROM book_partners WHERE partner_id = 4;
DELETE FROM expenses WHERE partner_id = 4;
DELETE FROM partners WHERE id = 4;

INSERT INTO partners (id, name, phone, created_at, is_dealer) VALUES
  (100, 'ডিলার', '', '2026-12-25T00:00:00.000Z', 1);

INSERT INTO book_partners (book_id, partner_id, position)
  SELECT b.id, 100, COALESCE((SELECT MAX(position) FROM book_partners WHERE book_id = b.id), 0) + 1
  FROM books b;
