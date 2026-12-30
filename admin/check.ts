// The rules for what can be saved. The form uses them to help, and the server uses them again to refuse.
import type { Item, ListSettings } from './fields';

/** The longest one text can be, and the most lines a list can have. */
const LONGEST = 5000;
const MOST_LINES = 100;

export const isEmpty = (value: unknown) => value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

/** What is wrong with the form, by field. Nothing wrong gives an empty object. */
export function problems(list: ListSettings, draft: Item) {
  const found: Record<string, string> = {};
  for (const field of list.fields) {
    const value = draft[field.key];
    if (field.required && isEmpty(value)) found[field.key] = field.type === 'choice' || field.type === 'choices' ? `Pick ${field.type === 'choice' ? 'one' : 'at least one'}.` : `Add the ${field.label.toLowerCase()}.`;
    else if (field.type === 'link' && !isEmpty(value) && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(String(value).trim())) found[field.key] = 'This is not a full web address. Copy it from the browser, like https://example.com';
    else if (field.type === 'email' && !isEmpty(value) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value).trim())) found[field.key] = 'This is not a full email address.';
    else if ([value].flat().some((one) => String(one ?? '').length > LONGEST)) found[field.key] = `This is too long. ${LONGEST} letters is the most.`;
    else if (Array.isArray(value) && value.length > MOST_LINES) found[field.key] = `That is too many. ${MOST_LINES} is the most.`;
  }
  return found;
}

/** Takes only the fields this list has, each with the right kind of value. Anything else is left as it was saved. */
export function accept(list: ListSettings, saved: Item, sent: Item): Item | string {
  const item: Item = { ...saved };
  for (const { key, type, label, options, keep } of list.fields) {
    const value = sent[key];
    if (value === undefined || value === null) { if (keep) item[key] = []; else delete item[key]; continue; }
    const allowed = (one: unknown) => options!.some((option) => option.value === one);
    const right = type === 'yes' ? typeof value === 'boolean'
      : type === 'choice' ? allowed(value)
      : type === 'choices' ? Array.isArray(value) && value.every(allowed)
      : type === 'list' ? Array.isArray(value) && value.every((one) => typeof one === 'string')
      : typeof value === 'string';
    if (!right) return `"${label}" can't be saved like that.`;
    item[key] = value;
  }
  const [wrong] = Object.entries(problems(list, item));
  return wrong ? `${list.fields.find((field) => field.key === wrong[0])!.label}: ${wrong[1]}` : item;
}
