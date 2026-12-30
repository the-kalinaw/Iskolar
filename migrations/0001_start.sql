-- Every list on the site, one row per item. "kind" says which list, "position" its order,
-- and "data" holds the item itself as JSON. The kinds are listed in kinds.ts.
CREATE TABLE entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  position INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX entries_in_order ON entries (kind, position);
