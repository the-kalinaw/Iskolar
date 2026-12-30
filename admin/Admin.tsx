import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, ExternalLink, Eye, History, LogOut, Plus, Search, Trash2, X } from 'lucide-react';
import { isEmpty, problems } from './check';
import { LISTS, type Field, type Item, type ListSettings } from './fields';
import { plain, type Scene } from './words';
import SiteView, { type Click } from './SiteView';
import { Clash, Refused, SignedOut, type Change, type Entry, type Store } from './store';

const SITE = '/';
const SIGN_OUT = '/cdn-cgi/access/logout';

const listOf = (kind: string) => LISTS.find((list) => list.kind === kind);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const loose = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const fullTime = (when: string) => new Date(when).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const groupsOf = (list: ListSettings) => list.groups ?? [{ name: '', has: () => true }];

/** What a click on the site points at: the texts, matched with everything this item says. */
function whichField(list: ListSettings, item: Item, click: Click) {
  const said = list.fields.flatMap((field) => {
    const value = item[field.key];
    if (field.seen) return [{ field, row: -1, text: plain(field.seen(item)) }];
    return Array.isArray(value) ? value.map((row, i) => ({ field, row: i, text: plain(String(row)) })) : [{ field, row: -1, text: plain(String(value ?? '')) }];
  }).filter((one) => one.text);
  const link = click.href && said.find((one) => one.text === plain(click.href));
  if (link) return link;
  for (const text of click.texts) { const hit = said.find((one) => one.text === text); if (hit) return hit; }
  for (const text of click.texts) { const hit = said.filter((one) => text.includes(one.text) && text.length <= one.text.length + 24).sort((a, b) => b.text.length - a.text.length)[0]; if (hit) return hit; }
  return null;
}
/** The site's menu, and the list each page opens. */
const MENU: Record<string, string> = { dashboard: 'tip', iskolar: 'tip', schools: 'school', scholarships: 'scholarship', process: 'qualification', reviewers: 'reviewer', dictionary: 'term', 'about us': 'member' };

/** Only the fields that were touched get tidied, so opening and saving never rewrites the rest. */
function tidy(list: ListSettings, before: Item, draft: Item) {
  const after: Item = { ...before };
  for (const { key, type, keep } of list.fields) {
    if (keep && isEmpty(draft[key])) { after[key] = []; continue; }
    if (same(before[key], draft[key])) continue;
    let value = draft[key];
    if (typeof value === 'string') value = value.trim();
    if (type === 'link' && value && !/^[a-z]+:\/\//i.test(String(value))) value = `https://${value}`;
    if (Array.isArray(value)) value = value.map((row) => String(row).trim()).filter(Boolean);
    if (isEmpty(value) || (type === 'yes' && !value)) delete after[key];
    else after[key] = value;
  }
  return after;
}

function Growing({ value, onChange, ...rest }: { value: string; onChange: (value: string) => void } & Omit<React.ComponentProps<'textarea'>, 'value' | 'onChange'>) {
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const fit = () => { const e = box.current; if (e) { e.style.height = 'auto'; e.style.height = `${e.scrollHeight + 4}px`; } };
    fit();
    const watch = new ResizeObserver(fit);
    if (box.current?.parentElement) watch.observe(box.current.parentElement);
    return () => watch.disconnect();
  }, [value]);
  return <textarea ref={box} rows={1} className="box" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />;
}

/** One row per line. Enter makes the next row, and pasting several lines makes several rows. */
function Rows({ value, onChange, label, describedBy }: { value: string[]; onChange: (value: string[]) => void; label: string; describedBy?: string }) {
  const [active, setActive] = useState(-1);
  const place = useRef<HTMLDivElement>(null);
  /** Draws the rows at once, then moves the cursor, so fast typing never lands on the old row. */
  const put = (rows: string[], i: number, end = false) => {
    flushSync(() => { onChange(rows); setActive(i); });
    const box = place.current?.querySelectorAll('textarea')[i];
    const at = end ? box?.value.length ?? 0 : 0;
    box?.focus();
    box?.setSelectionRange(at, at);
  };
  const swap = (i: number, to: number) => { const rows = [...value]; [rows[i], rows[to]] = [rows[to], rows[i]]; onChange(rows); setActive(to); };
  return (
    <div className="rows" ref={place} role="group" aria-label={label} aria-describedby={describedBy}>
      {value.map((row, i) => (
        <div className="row" key={i} data-row={i}>
          <span className="num" aria-hidden>{i + 1}</span>
          <div>
            <Growing value={row} aria-label={`${label}, line ${i + 1}`} onFocus={() => setActive(i)}
              onChange={(text) => onChange(value.map((r, at) => (at === i ? text.replace(/\n/g, ' ') : r)))}
              onKeyDown={(e) => {
                const { selectionStart: from, selectionEnd: to } = e.currentTarget;
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); put([...value.slice(0, i), row.slice(0, from), row.slice(to), ...value.slice(i + 1)], i + 1); }
                if (e.key === 'Backspace' && !row && value.length > 1) { e.preventDefault(); put(value.filter((_, at) => at !== i), Math.max(0, i - 1), true); }
              }}
              onPaste={(e) => {
                const lines = e.clipboardData.getData('text').split(/\r?\n/).map((line) => line.replace(/^\s*(?:[•●▪*-]|\d+[.)])\s+/, '').trim()).filter(Boolean);
                if (lines.length < 2) return;
                e.preventDefault();
                const { selectionStart: from, selectionEnd: to } = e.currentTarget;
                lines[0] = row.slice(0, from) + lines[0]; lines[lines.length - 1] += row.slice(to);
                put([...value.slice(0, i), ...lines, ...value.slice(i + 1)], i + lines.length - 1, true);
              }} />
            {active === i && (
              <div className="rowtools">
                <button type="button" className="mini" disabled={i === 0} onClick={() => swap(i, i - 1)}><ArrowUp size={16} aria-hidden /> Up</button>
                <button type="button" className="mini" disabled={i === value.length - 1} onClick={() => swap(i, i + 1)}><ArrowDown size={16} aria-hidden /> Down</button>
                <button type="button" className="mini" onClick={() => { onChange(value.filter((_, at) => at !== i)); setActive(-1); }}><X size={16} aria-hidden /> Remove</button>
              </div>
            )}
          </div>
        </div>
      ))}
      <button type="button" className="btn small" onClick={() => put([...value, ''], value.length)}><Plus size={16} aria-hidden /> Add a line</button>
    </div>
  );
}

function FieldBox({ field, value, onChange, problem, one }: { field: Field; value: unknown; onChange: (value: unknown) => void; problem?: string; one: string }) {
  const id = useId();
  const about = `${id}-about`;
  const described = problem || field.hint ? about : undefined;
  const words = { id, 'aria-describedby': described, 'aria-invalid': problem ? true : undefined };
  const optional = !field.required && field.type !== 'yes' && <span className="optional"> optional</span>;
  const notes = (problem || field.hint) && <p id={about} className={problem ? 'problem' : 'hint'}>{problem || field.hint}</p>;
  if (field.type === 'yes') return <div className="field" data-field={field.key}><label className="tick"><input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked || undefined)} />{field.label}</label>{notes}</div>;
  if (field.type === 'choice' || field.type === 'choices') {
    const many = field.type === 'choices';
    const picked = many ? (value as unknown[] | undefined) ?? [] : [value];
    return (
      <fieldset className="field" aria-describedby={described} data-field={field.key}>
        <legend>{field.label}{optional}</legend>
        <div className="picks">
          {field.options!.map((option) => (
            <label key={String(option.value)} className="pick">
              <input type={many ? 'checkbox' : 'radio'} name={id} checked={picked.includes(option.value)}
                onChange={(e) => onChange(many ? (e.target.checked ? [...picked, option.value] : picked.filter((v) => v !== option.value)) : option.value)} />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
        {notes}
      </fieldset>
    );
  }
  if (field.type === 'list') {
    const rows = (value as string[] | undefined) ?? [];
    return <div className="field" data-field={field.key}><p className="label">{field.label}{optional}</p>{notes}<Rows label={field.label} value={rows} onChange={onChange} describedBy={described} /></div>;
  }
  const text = String(value ?? '');
  return (
    <div className="field" data-field={field.key}>
      <label htmlFor={id} className="label">{field.label}{optional}</label>
      {field.type === 'long'
        ? <Growing {...words} value={text} onChange={onChange} />
        : (
          <div className="withbutton">
            <input {...words} className="box" type={field.type === 'email' ? 'email' : 'text'} inputMode={field.type === 'link' ? 'url' : undefined} autoCapitalize={field.type === 'text' ? undefined : 'none'} spellCheck={field.type === 'text'} autoComplete="off" value={text} onChange={(e) => onChange(e.target.value)} />
            {field.type === 'link' && /^https?:\/\/\S+$/i.test(text.trim()) && <a className="btn" href={text.trim()} target="_blank" rel="noreferrer" aria-label={`Open this ${one}'s link in a new tab`}><ExternalLink size={18} aria-hidden /> Test</a>}
          </div>
        )}
      {notes}
    </div>
  );
}

function Ask({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { box.current?.showModal(); }, []);
  return <dialog ref={box} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}><h2 id={id} ref={(e) => e?.focus()} tabIndex={-1}>{title}</h2>{children}</dialog>;
}

/** The fields that differ, before and after. */
function Differences({ list, before, after, names = ['Before', 'After'] }: { list: ListSettings; before: Item | null; after: Item | null; names?: [string, string] }) {
  const show = (field: Field, item: Item | null, other: Item | null): ReactNode => {
    const value = item?.[field.key];
    const others = other?.[field.key];
    if (field.options && field.type === 'choice') return field.options.find((option) => option.value === value)?.label ?? 'Empty';
    if (field.type === 'yes') return value ? 'Yes' : 'No';
    if (isEmpty(value)) return 'Empty';
    if (!Array.isArray(value)) return String(value);
    // Long lists show only the lines that differ. If none do, only the order changed, so all of them show.
    const lines = value.map((row, i) => ({ row, i }));
    const different = Array.isArray(others) ? lines.filter(({ row }) => !others.includes(row)) : lines;
    const orderOnly = Array.isArray(others) && value.length === others.length && !different.length;
    if (!different.length && !orderOnly) return 'No other lines';
    return <ol>{(orderOnly ? lines : different).map(({ row, i }) => <li key={i} value={i + 1}>{row}</li>)}</ol>;
  };
  const fields = list.fields.filter((field) => !same(before?.[field.key], after?.[field.key]));
  return (
    <div className="diffs">
      {fields.map((field) => (
        <div key={field.key} className={before && after ? 'diff two' : 'diff'}>
          <h4>{field.label}</h4>
          {before && <div className="old">{after && <b>{names[0]}</b>}<div>{show(field, before, after)}</div></div>}
          {after && <div className="new">{before && <b>{names[1]}</b>}<div>{show(field, after, before)}</div></div>}
        </div>
      ))}
    </div>
  );
}

type Say = (text: string, more?: { bad?: boolean; undo?: () => void }) => void;
type Data = Awaited<ReturnType<Store['load']>>;

export default function Admin({ store }: { store: Store }) {
  const [data, setData] = useState<Data | null>(null);
  const [trouble, setTrouble] = useState<Error | null>(null);
  const [place, setPlace] = useState(location.hash.slice(1) || LISTS[0].kind);
  const [asking, setAsking] = useState<string | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string; bad?: boolean; undo?: () => void } | null>(null);
  const unsaved = useRef(false);
  const [scene, setScene] = useState<Scene | null>(null);
  const [looking, setLooking] = useState(false);
  /** The open form or list answers clicks on the site. */
  const answer = useRef<(click: Click) => boolean>(() => false);
  const placeNow = useRef(place);
  placeNow.current = place;

  const load = useCallback(() => store.load().then((fresh) => { setData(fresh); setTrouble(null); }, setTrouble), [store]);
  useEffect(() => { load(); }, [load]);

  const say = useCallback<Say>((text, more) => setToast({ id: Date.now(), text, ...more }), []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo || toast.bad ? 10000 : 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  /** Runs a save, then reads everything again. Gives back false when it failed. */
  const doIt = useCallback(async (work: () => Promise<void>) => {
    try { await work(); await load(); return true; } catch (error) {
      if (error instanceof SignedOut) setTrouble(error);
      else if (error instanceof Clash) throw error;
      else if (error instanceof Refused) say(`Not saved: ${error.message}`, { bad: true });
      else say('Not saved: the connection failed. Your words are still here, so try again.', { bad: true });
      return false;
    }
  }, [load, say]);

  const go = useCallback((to: string, sure = false) => {
    if (to === placeNow.current) return;
    if (unsaved.current && !sure) { setAsking(to); return; }
    unsaved.current = false;
    history.pushState(null, '', `#${to}`);
    setPlace(to);
    if (!sure) setToast((now) => (now?.undo ? now : null));
  }, []);
  useEffect(() => {
    const back = () => {
      const to = location.hash.slice(1) || LISTS[0].kind;
      if (to === placeNow.current) return;
      if (unsaved.current) { history.pushState(null, '', `#${placeNow.current}`); setAsking(to); } else setPlace(to);
    };
    const leave = (e: BeforeUnloadEvent) => { if (unsaved.current) e.preventDefault(); };
    addEventListener('popstate', back); addEventListener('beforeunload', leave);
    return () => { removeEventListener('popstate', back); removeEventListener('beforeunload', leave); };
  }, []);

  if (trouble && !data) {
    const out = trouble instanceof SignedOut;
    return <main className="alone"><h1>{out ? 'Please sign in again' : 'The lists did not load'}</h1><p>{out ? 'Your sign-in has ended.' : 'Check your connection, then try again.'}</p><button className="btn main" onClick={() => (out ? location.reload() : load())}>{out ? 'Sign in' : 'Try again'}</button></main>;
  }

  const [kind, which] = place.split('/');
  const list = listOf(kind);
  const showHistory = kind === 'history';
  const counts = new Map<string, number>();
  for (const entry of data?.entries ?? []) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);

  return (
    <div className={`app ${which ? 'open' : ''} ${showHistory ? 'past' : ''}`}>
      <header>
        <h1>Iskolar <span>admin</span></h1>
        <label className="jump"><span className="sr">Choose a list</span>
          <select value={showHistory ? 'history' : list?.kind ?? ''} onChange={(e) => go(e.target.value)}>
            {LISTS.map((l) => <option key={l.kind} value={l.kind}>{l.name}{data ? ` (${counts.get(l.kind) ?? 0})` : ''}</option>)}
            <option value="history">History</option>
          </select>
        </label>
        <div className="tools">
          <a className="btn" href={SITE} target="_blank" rel="noreferrer"><ExternalLink size={18} aria-hidden /><span className="wide">View the site</span><span className="sr narrow">View the site</span></a>
          <a className="btn" href={SIGN_OUT} title={data?.me}><LogOut size={18} aria-hidden /><span className="wide">Sign out</span><span className="sr narrow">Sign out</span></a>
        </div>
      </header>
      {trouble && <p className="banner" role="alert">{trouble instanceof SignedOut ? 'Your sign-in has ended. Copy anything you have not saved, then sign in again.' : 'The latest changes did not load.'} <button className="btn small" onClick={() => (trouble instanceof SignedOut ? location.reload() : load())}>{trouble instanceof SignedOut ? 'Sign in' : 'Try again'}</button></p>}
      <nav aria-label="Lists">
        {LISTS.map((l) => <button key={l.kind} aria-current={kind === l.kind ? 'page' : undefined} onClick={() => go(l.kind)}>{l.name}<span>{data ? counts.get(l.kind) ?? 0 : ''}</span></button>)}
        <button className="apart" aria-current={showHistory ? 'page' : undefined} onClick={() => go('history')}>History<History size={16} aria-hidden /></button>
      </nav>
      {!data ? <section className="list" aria-busy="true"><p className="sr">Loading</p>{[...Array(8)].map((_, i) => <div key={i} className="ghost" />)}</section>
        : showHistory ? <Past data={data} go={go} doIt={doIt} store={store} say={say} />
        : list ? <Lists key={list.kind} list={list} data={data} which={which} go={go} doIt={doIt} store={store} say={say} unsaved={unsaved} setScene={setScene} answer={answer} setLooking={setLooking} />
        : <section className="list"><p className="none">That list does not exist. Pick one from the menu.</p></section>}
      {list && data && <SiteView scene={scene} open={looking} onClose={() => setLooking(false)} onClick={(click) => { const hit = answer.current(click); if (hit) setLooking(false); return hit; }} />}
      {asking && (
        <Ask title="Leave without saving?" onClose={() => setAsking(null)}>
          <p>Your changes here have not been saved.</p>
          <div className="actions"><button className="btn main" onClick={() => setAsking(null)}>Keep editing</button><button className="btn danger" onClick={() => { const to = asking; setAsking(null); go(to, true); }}>Leave without saving</button></div>
        </Ask>
      )}
      <div className="toasts" role="status" aria-live="polite">
        {toast && <div key={toast.id} className={toast.bad ? 'toast bad' : 'toast'}><span>{toast.text}</span>{toast.undo && <button className="btn small" onClick={() => { toast.undo!(); setToast(null); }}>Undo</button>}<button className="mini" aria-label="Close this message" onClick={() => setToast(null)}><X size={18} aria-hidden /></button></div>}
      </div>
    </div>
  );
}

interface Viewing { setScene: (scene: Scene) => void; answer: React.RefObject<(click: Click) => boolean>; setLooking: (looking: boolean) => void }
interface Shared { data: Data; go: (to: string, sure?: boolean) => void; doIt: (work: () => Promise<void>) => Promise<boolean>; store: Store; say: Say }

function Lists({ list, data, which, go, doIt, store, say, unsaved, setScene, answer, setLooking }: Shared & Viewing & { list: ListSettings; which?: string; unsaved: React.RefObject<boolean> }) {
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<number[] | null>(null);
  const [saving, setSaving] = useState(false);
  const entries = useMemo(() => data.entries.filter((entry) => entry.kind === list.kind), [data, list]);
  const find = loose(query.trim());
  const shown = order ? order.map((id) => entries.find((entry) => entry.id === id)!).filter(Boolean) : entries.filter((entry) => !find || loose(JSON.stringify(Object.values(entry.data))).includes(find));
  const current = entries.find((entry) => String(entry.id) === which);
  const moved = order !== null && !same(order, entries.map((entry) => entry.id));
  useEffect(() => { unsaved.current = moved; }, [moved, unsaved]);

  // What the site beside the form shows: the saved lists, with the open form's words or the new order put in.
  const [draft, setDraft] = useState<{ item: Item; mark: string } | null>(null);
  const editing = which ? draft : null;
  useEffect(() => {
    const lists = Object.fromEntries(LISTS.map((l) => [l.kind, [] as Item[]]));
    for (const entry of data.entries) lists[entry.kind]?.push(entry === current && editing ? editing.item : entry.data);
    if (order) lists[list.kind] = order.map((id) => entries.find((entry) => entry.id === id)!.data);
    if (which === 'new' && editing) lists[list.kind].push(editing.item);
    lists[list.kind] = lists[list.kind].filter((item) => list.title(item).trim());
    const item = editing?.item ?? {};
    setScene({
      view: typeof list.view === 'function' ? list.view(item) : list.view,
      profile: list.student?.(item) ?? {},
      detail: list.popup && editing ? { kind: list.popup, data: item } : null,
      content: lists as unknown as Scene['content'],
      mark: editing?.mark ?? '',
      open: list.kind === 'faq' ? String(item.question ?? '') : '',
    });
  }, [data, list, current, which, editing, order, entries, setScene]);

  /** A click on the site: the menu changes lists, and any item's words open that item. */
  const openClicked = useCallback((click: Click) => {
    if (click.close) { go(list.kind); return true; }
    if (click.menu) { const to = MENU[click.menu]; if (to) go(to); return Boolean(to); }
    const near = (kind: string) => (kind === list.kind ? 0 : listOf(kind)?.view === list.view ? 1 : 2);
    const all = data.entries.filter((entry) => listOf(entry.kind)).map((entry) => ({ entry, title: plain(listOf(entry.kind)!.title(entry.data)), says: Object.values(entry.data).flat().filter((v) => typeof v === 'string').map(plain) })).sort((a, b) => near(a.entry.kind) - near(b.entry.kind));
    let hit = click.href ? all.find((one) => near(one.entry.kind) < 2 && one.says.includes(plain(click.href))) : undefined;
    // This page's own lists first, so a dictionary word inside a step opens the step.
    for (const text of click.texts) hit ??= all.find((one) => near(one.entry.kind) < 2 && (one.title === text || one.says.includes(text)));
    for (const text of click.texts) hit ??= all.find((one) => one.title === text);
    for (const text of click.texts) hit ??= all.filter((one) => near(one.entry.kind) === 0 && text.includes(one.title)).sort((a, b) => b.title.length - a.title.length)[0];
    if (!hit || hit.entry === current) return false;
    go(`${hit.entry.kind}/${hit.entry.id}`);
    return true;
  }, [data, list, go, current]);
  useEffect(() => { if (!which) answer.current = (click) => !order && openClicked(click); }, [which, order, openClicked, answer]);

  /** Puts an item at a new place inside its own heading. The other headings keep their places. */
  const move = (entry: Entry, to: number, members: Entry[]) => {
    const ids = members.map((member) => member.id);
    const from = ids.indexOf(entry.id);
    to = Math.max(0, Math.min(ids.length - 1, to));
    if (from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    const slots = new Set(ids);
    let i = 0;
    setOrder(order!.map((id) => (slots.has(id) ? ids[i++] : id)));
  };
  const saveOrder = async () => {
    setSaving(true);
    if (moved && !(await doIt(() => store.reorder(list.kind, order!)))) { setSaving(false); return; }
    setSaving(false); setOrder(null);
    if (moved) say('New order saved.');
  };

  return (
    <>
      <section className="list" aria-label={list.name}>
        <div className="top">
          <div className="heading"><div><h2>{list.name}</h2><p>Shown on: {list.where}</p></div>
            {!order && !list.fixed && <button className="btn main" onClick={() => go(`${list.kind}/new`)}><Plus size={18} aria-hidden /> Add</button>}</div>
          {order
            ? <div className="arrange"><p>Type a new number, or use the arrows.</p><div className="actions"><button className="btn main" disabled={saving} onClick={saveOrder}>{saving ? 'Saving…' : 'Save order'}</button><button className="btn" disabled={saving} onClick={() => setOrder(null)}>Cancel</button></div></div>
            : !list.fixed && (
              <div className="finder">
                <div className="search"><Search size={18} aria-hidden /><input className="box" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label={`Search ${list.name.toLowerCase()}`} />{query && <button className="mini" aria-label="Clear the search" onClick={() => setQuery('')}><X size={18} aria-hidden /></button>}</div>
                {entries.length > 1 && !list.sorted && <button className="btn" onClick={() => { const start = () => { setQuery(''); setOrder(entries.map((entry) => entry.id)); }; if (which) { if (unsaved.current) { go(list.kind); return; } go(list.kind); } start(); }}><ArrowUpDown size={18} aria-hidden /> Arrange</button>}
              </div>
            )}
        </div>
        {groupsOf(list).map((group) => {
          const members = shown.filter((entry) => group.has(entry.data));
          if (!members.length) return null;
          return (
            <div key={group.name} className="group">
              {group.name && <h3>{group.name} <span>{members.length}</span></h3>}
              <ul>
                {members.map((entry, i) => (
                  <li key={entry.id}>
                    {order ? (
                      <div className="mover">
                        <input className="box" inputMode="numeric" key={`${entry.id}-${i}`} defaultValue={i + 1} aria-label={`Place of ${list.title(entry.data)}`} onFocus={(e) => e.target.select()} onBlur={(e) => { const to = Number(e.target.value); if (to >= 1) move(entry, Math.round(to) - 1, members); else e.target.value = String(i + 1); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
                        <span>{list.title(entry.data)}</span>
                        <button className="mini" disabled={i === 0} aria-label={`Move ${list.title(entry.data)} up`} onClick={() => move(entry, i - 1, members)}><ArrowUp size={18} aria-hidden /></button>
                        <button className="mini" disabled={i === members.length - 1} aria-label={`Move ${list.title(entry.data)} down`} onClick={() => move(entry, i + 1, members)}><ArrowDown size={18} aria-hidden /></button>
                      </div>
                    ) : (
                      <button className="item" aria-current={entry === current || undefined} onClick={() => go(`${list.kind}/${entry.id}`)}><b>{list.title(entry.data)}</b>{list.under && <span>{list.under(entry.data)}</span>}</button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {!shown.length && <p className="none">{find ? <>Nothing matches “{query.trim()}”. <button className="btn small" onClick={() => setQuery('')}>Clear the search</button></> : `No ${list.one} yet. Press Add to make the first one.`}</p>}
      </section>
      {which === 'new' || current
        ? <Editor key={which === 'new' ? 'new' : `${current!.id}`} list={list} entry={which === 'new' ? null : current!} entries={entries} go={go} doIt={doIt} store={store} say={say} unsaved={unsaved} data={data} onDraft={setDraft} answer={answer} openClicked={openClicked} setLooking={setLooking} />
        : which && <section className="editor idle"><p>This was deleted. History can bring it back.</p><button className="btn" onClick={() => go(list.kind)}>Back to {list.name}</button></section>}
    </>
  );
}

function Editor({ list, entry, entries, go, doIt, store, say, unsaved, onDraft, answer, openClicked, setLooking }: Shared & Pick<Viewing, 'answer' | 'setLooking'> & { onDraft: (draft: { item: Item; mark: string } | null) => void; openClicked: (click: Click) => boolean; list: ListSettings; entry: Entry | null; entries: Entry[]; unsaved: React.RefObject<boolean> }) {
  const [base, setBase] = useState<Entry | null>(entry);
  const start = base?.data ?? {};
  const [draft, setDraft] = useState<Item>(start);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clash, setClash] = useState<Clash | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const final = tidy(list, start, draft);
  const dirty = !same(final, start);
  const wrong = problems(list, final);
  useEffect(() => { unsaved.current = dirty; return () => { unsaved.current = false; }; }, [dirty, unsaved]);
  useEffect(() => { form.current?.scrollTo(0, 0); if (matchMedia('(max-width: 899px), (max-height: 559px)').matches) scrollTo(0, 0); }, []);

  // The site beside the form shows these words, and rings the ones being edited.
  const [at, setAt] = useState<{ key: string; row: number } | null>(list.fixed ? { key: list.fields[0].key, row: -1 } : null);
  const field = list.fields.find((one) => one.key === at?.key);
  const here = field && draft[field.key];
  const mark = !field ? list.title(final) : field.seen ? field.seen(final) : String((Array.isArray(here) ? here[Math.max(0, at!.row)] : here) ?? '');
  const look = JSON.stringify([final, mark]);
  useEffect(() => {
    // The site expects these to exist, even while a new item is half written.
    const blanks = Object.fromEntries(list.fields.filter((one) => one.required || one.keep).map((one) => [one.key, one.type === 'choices' || one.type === 'list' ? [] : '']));
    onDraft({ item: { ...blanks, ...final }, mark });
  }, [look]);
  useEffect(() => () => onDraft(null), [onDraft]);
  useEffect(() => {
    answer.current = (click) => {
      const hit = !click.close && !click.menu && whichField(list, final, click);
      if (!hit) return openClicked(click);
      // On a phone the site covers the form, so uncover it before moving the cursor there.
      flushSync(() => setLooking(false));
      const box = form.current?.querySelector<HTMLElement>(`[data-field="${hit.field.key}"]${hit.row >= 0 && hit.field.type === 'list' ? ` [data-row="${hit.row}"]` : ''}`);
      box?.scrollIntoView({ block: 'center' });
      box?.querySelector<HTMLElement>('input:checked, textarea, input')?.focus({ preventScroll: true });
      return true;
    };
  });

  const name = list.title(final);
  const twin = name && entries.find((other) => other.id !== entry?.id && loose(list.title(other.data)).trim() === loose(name));

  const save = async (over?: Entry) => {
    flushSync(() => setTried(true));
    if (Object.keys(wrong).length) {
      const first = form.current?.querySelector<HTMLElement>('.problem')?.closest('.field');
      first?.scrollIntoView({ block: 'center' });
      first?.querySelector<HTMLElement>('input,textarea,button')?.focus({ preventScroll: true });
      return;
    }
    if (!dirty && !over) { go(list.kind); return; }
    setBusy(true);
    try {
      const target = over ?? base;
      if (await doIt(() => (target ? store.change(target.id, final, target.version) : store.add(list.kind, final)))) {
        unsaved.current = false;
        say(target ? `Saved “${name}”.` : `Added “${name}”.`);
        go(list.kind, true);
      }
    } catch (error) { setClash(error as Clash); }
    setBusy(false);
  };
  const remove = async () => {
    setBusy(true);
    try {
      let change = 0;
      if (await doIt(async () => { change = await store.remove(base!.id, base!.version); })) {
        unsaved.current = false;
        say(`Deleted “${list.title(start)}”.`, { undo: () => doIt(() => store.undo(change)) });
        go(list.kind, true);
      }
    } catch (error) { setClash(error as Clash); }
    setBusy(false);
  };

  return (
    <form ref={form} className="editor" noValidate onSubmit={(e) => { e.preventDefault(); save(); }} aria-label={entry ? `Edit ${list.title(start)}` : `Add a ${list.one}`}>
      <div className="title"><button type="button" className="btn back" onClick={() => go(list.kind)}><ArrowLeft size={18} aria-hidden /> {list.name}</button><h2>{entry ? list.title(start) : `New ${list.one}`}</h2></div>
      <div className="fields" onFocus={(e) => { const key = (e.target as HTMLElement).closest<HTMLElement>('[data-field]')?.dataset.field; if (key) setAt({ key, row: Number((e.target as HTMLElement).closest<HTMLElement>('[data-row]')?.dataset.row ?? -1) }); }}>
        {list.fields.map((field) => <FieldBox key={field.key} field={field} one={list.one} value={draft[field.key]} problem={tried ? wrong[field.key] : undefined} onChange={(value) => setDraft((now) => ({ ...now, [field.key]: value }))} />)}
        {twin && <p className="notice">There is already a {list.one} called “{list.title(twin.data)}”.</p>}
      </div>
      <div className="bar">
        <button className="btn main" disabled={busy || (Boolean(entry) && !dirty)}>{busy ? 'Saving…' : entry ? 'Save' : `Add ${list.one}`}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => go(list.kind)}>{dirty ? 'Cancel' : 'Close'}</button>
        <button type="button" className="btn see" onClick={() => setLooking(true)}><Eye size={18} aria-hidden /> See it</button>
        {entry && !list.fixed && <button type="button" className="btn danger away" disabled={busy} onClick={remove} aria-label="Delete"><Trash2 size={18} aria-hidden /><span>Delete</span></button>}
      </div>
      {clash && (
        <Ask title={clash.theirs ? 'Someone else just changed this' : 'Someone else just deleted this'} onClose={() => setClash(null)}>
          {clash.theirs ? <><p>Yours is not saved yet. Here is where the two differ.</p><Differences list={list} before={clash.theirs.data} after={final} names={['Theirs', 'Yours']} /></> : <p>You can add it again with your words.</p>}
          <div className="actions">
            {clash.theirs
              ? <><button type="button" className="btn main" onClick={() => { const theirs = clash.theirs!; setBase(theirs); setDraft(theirs.data); setClash(null); }}>Use theirs</button><button type="button" className="btn" onClick={() => { const theirs = clash.theirs!; setClash(null); save(theirs); }}>Save mine instead</button></>
              : <button type="button" className="btn main" onClick={async () => { setClash(null); if (await doIt(() => store.add(list.kind, final))) { say(`Added “${name}”.`); go(list.kind, true); } }}>Add it again</button>}
            <button type="button" className="btn" onClick={() => setClash(null)}>Keep editing</button>
          </div>
        </Ask>
      )}
    </form>
  );
}

function Past({ data, go, doIt, store, say }: Shared) {
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const who = (email: string) => String(data.entries.find((entry) => entry.kind === 'member' && String(entry.data.email).toLowerCase() === email.toLowerCase())?.data.name ?? email);
  /** Later changes to the same item. Undoing an older change takes these back too. */
  const later = (change: Change) => data.changes.filter((other) => other.id > change.id && (change.entry ? other.entry === change.entry : other.kind === change.kind && !other.entry)).length;
  const undo = async (change: Change) => { setBusy(true); if (await doIt(() => store.undo(change.id))) { setOpen(null); say('Undone. The undo is in History too.'); } setBusy(false); };
  return (
    <section className="list history" aria-label="History">
      <div className="top"><div className="heading"><div><h2>History</h2><p>Every change, newest first</p></div></div></div>
      {!data.changes.length && <p className="none">No changes yet. Everything saved here will be listed.</p>}
      <ul>
        {data.changes.map((change) => {
          const list = listOf(change.kind)!;
          const item = change.after ?? change.before;
          const after = later(change);
          const still = data.entries.some((entry) => entry.id === change.entry);
          const nothing = change.action === 'added' && !still;
          return (
            <li key={change.id}>
              <button className="item" aria-expanded={open === change.id} onClick={() => setOpen(open === change.id ? null : change.id)}>
                <b><mark className={change.action}>{change.action}</mark> {item ? list.title(item) : list.name}</b>
                <span>{who(change.who)}, {fullTime(change.when)}{item ? `, ${list.name}` : ''}</span>
              </button>
              {open === change.id && (
                <div className="detail">
                  {item ? <Differences list={list} before={change.before} after={change.after} /> : <p>The order of this list changed.</p>}
                  {after > 0 && !nothing && <p className="notice">This was changed {after === 1 ? 'once' : `${after} times`} after this. Undoing takes {after === 1 ? 'that' : 'those'} back too.</p>}
                  {nothing ? <p className="hint">This is already deleted.</p> : <div className="actions"><button className="btn" disabled={busy} onClick={() => undo(change)}>{change.action === 'deleted' ? 'Bring it back' : 'Undo this change'}</button>{still && <button className="btn" onClick={() => go(`${change.kind}/${change.entry}`)}>Open it</button>}</div>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
