// Turns content.json into import.sql, which fills an empty database.
// To run it: node scripts/make-import.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const content = JSON.parse(readFileSync(join(root, 'content.json'), 'utf8'));
const quote = (text) => `'${text.replaceAll("'", "''")}'`;
const now = new Date().toISOString();

const lines = Object.entries(content).flatMap(([kind, items]) => items.map((item, i) =>
  `INSERT INTO entries (kind, position, data, updated_at) VALUES (${quote(kind)}, ${i + 1}, ${quote(JSON.stringify(item))}, ${quote(now)});`));
writeFileSync(join(root, 'import.sql'), lines.join('\n') + '\n');
console.log(`${lines.length} rows written to import.sql`);
