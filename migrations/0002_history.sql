-- "version" goes up on every save, so two people editing the same item can't overwrite each other unseen.
ALTER TABLE entries ADD COLUMN version INTEGER NOT NULL DEFAULT 1;

-- Every change ever made in the admin page. "before" and "after" hold the item as JSON.
-- "places" is the list's order before it was rearranged or before something was deleted, so undo can put it back.
CREATE TABLE changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  entry INTEGER,
  action TEXT NOT NULL,
  who TEXT NOT NULL,
  at TEXT NOT NULL,
  before TEXT,
  after TEXT,
  places TEXT
);
