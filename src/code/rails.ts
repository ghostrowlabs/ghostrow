import { inside, rubyArgs, rubyStr, splitArgs } from "../connect/orm.js";
import type { FieldRule } from "./index.js";

/**
 * Rails model validations (app/models/*.rb): `validates` with length, numericality, inclusion
 * and format, the older `validates_*_of` helpers, and `enum` declarations. Read statically.
 */

const num = (s: string | undefined) => (s !== undefined && /^-?\d+(\.\d+)?$/.test(s.trim()) ? Number(s.trim()) : undefined);

/** Ruby list literals: %w[a b], %i[a b], ["a", "b"], [:a, :b], [1, 2]. */
function rubyList(s: string | undefined): (string | number)[] | undefined {
  if (s === undefined) return undefined;
  const t = s.trim();
  const w = /^%[wi][[({<]([\s\S]*)[\])}>]$/.exec(t);
  if (w) return w[1]!.trim().split(/\s+/).filter(Boolean);
  if (t.startsWith("[")) return splitArgs(inside(t, 0).text).map((a) => rubyStr(a) ?? num(a)).filter((v): v is string | number => v !== undefined);
  return undefined;
}

/** `2..50` → [2, 50]; `1...10` (end excluded) → [1, 9]. */
function rubyRange(s: string | undefined): [number, number] | undefined {
  const m = s === undefined ? null : /^\(?\s*(-?\d+(?:\.\d+)?)\s*(\.\.\.?)\s*(-?\d+(?:\.\d+)?)\s*\)?$/.exec(s.trim());
  if (!m) return undefined;
  return [Number(m[1]), Number(m[3]) - (m[2] === "..." ? 1 : 0)];
}

/** A Ruby regex literal as a JavaScript pattern: \A and \z become ^ and $. */
function rubyRegex(s: string | undefined): string | undefined {
  if (s === undefined) return undefined;
  const t = s.trim();
  const body = /^\/(.*)\/[a-z]*$/s.exec(t)?.[1] ?? /^%r\{(.*)\}[a-z]*$/s.exec(t)?.[1];
  return body?.replace(/\\A/g, "^").replace(/\\[zZ]/g, "$");
}

/** The options inside `{ ... }` (or a bare value) as keyword arguments. */
const hashOf = (s: string | undefined) => (s && s.trim().startsWith("{") ? rubyArgs(inside(s.trim(), 0).text).kw : {});

export function readRails(src: string, file: string): FieldRule[] {
  const out: FieldRule[] = [];
  const source = `${file} (Rails)`;
  const lines = src.replace(/\r/g, "").split("\n").map((l) => l.replace(/^\s*#.*$/, "").replace(/\s+#\s.*$/, ""));
  let model = "";
  // Join a statement's continuation lines (a trailing comma or an open bracket).
  const stmts: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    let s = lines[i]!.trim();
    let depth = (s.match(/[([{]/g) ?? []).length - (s.match(/[)\]}]/g) ?? []).length;
    while ((depth > 0 || /,$/.test(s)) && i + 1 < lines.length) {
      const more = lines[++i]!.trim();
      s += ` ${more}`;
      depth += (more.match(/[([{]/g) ?? []).length - (more.match(/[)\]}]/g) ?? []).length;
    }
    if (s) stmts.push(s);
  }
  for (const s of stmts) {
    const cm = /^class\s+([\w:]+)\s*</.exec(s);
    if (cm) {
      model = cm[1]!.split("::").pop()!;
      continue;
    }
    if (!model) continue;
    const m = /^(validates(?:_\w+_of)?|enum)\b\s*\(?([\s\S]*?)\)?$/.exec(s);
    if (!m) continue;
    const { pos, kw } = rubyArgs(m[2]!);
    const fields = pos.map((p) => rubyStr(p)).filter((x): x is string => !!x);
    const add = (field: string, kind: FieldRule["kind"], value: FieldRule["value"]) => out.push({ model, field, kind, value, source });
    if (m[1] === "enum") {
      // enum :status, { active: 0, archived: 1 } | enum :status, [:active, :archived] | enum status: { ... }
      let field = fields[0];
      let def = pos[1];
      if (!field) {
        const first = Object.entries(kw).find(([k]) => !k.startsWith("_") && !["prefix", "suffix", "scopes", "default", "validate", "instance_methods"].includes(k));
        if (first) [field, def] = first;
      }
      if (!field || !def) continue;
      const d = def.trim();
      let values: (string | number)[] | undefined;
      if (d.startsWith("{")) {
        const h = rubyArgs(inside(d, 0).text).kw;
        const vals = Object.values(h);
        values = vals.every((v) => num(v) !== undefined) ? vals.map((v) => num(v)!) : vals.map((v) => rubyStr(v) ?? v);
      } else {
        const list = rubyList(d);
        if (list) values = list.map((_, i) => i);
      }
      if (values?.length) add(field, "values", values);
      continue;
    }
    const helper = m[1]!.replace(/^validates_|_of$/g, "");
    const rules: Record<string, string> = m[1] === "validates" ? kw : { [helper]: `{ ${Object.entries(kw).map(([k, v]) => `${k}: ${v}`).join(", ")} }` };
    for (const field of fields) {
      const length = hashOf(rules.length);
      if (num(length.minimum) !== undefined) add(field, "minLength", num(length.minimum)!);
      if (num(length.maximum) !== undefined) add(field, "maxLength", num(length.maximum)!);
      if (num(length.is) !== undefined) add(field, "length", num(length.is)!);
      const lr = rubyRange(length.in ?? length.within);
      if (lr) {
        add(field, "minLength", lr[0]);
        add(field, "maxLength", lr[1]);
      }
      if (rules.numericality !== undefined) {
        const n = hashOf(rules.numericality);
        const int = n.only_integer === "true";
        if (int) add(field, "integer", 1);
        const step = int ? 1 : 0.01;
        if (num(n.greater_than_or_equal_to) !== undefined) add(field, "min", num(n.greater_than_or_equal_to)!);
        if (num(n.greater_than) !== undefined) add(field, "min", num(n.greater_than)! + step);
        if (num(n.less_than_or_equal_to) !== undefined) add(field, "max", num(n.less_than_or_equal_to)!);
        if (num(n.less_than) !== undefined) add(field, "max", num(n.less_than)! - step);
        const r = rubyRange(n.in);
        if (r) {
          add(field, "min", r[0]);
          add(field, "max", r[1]);
        }
      }
      if (rules.inclusion !== undefined) {
        const inc = rules.inclusion.trim().startsWith("{") ? hashOf(rules.inclusion).in : rules.inclusion;
        const list = rubyList(inc);
        const r = rubyRange(inc);
        if (list?.length) add(field, "values", list);
        else if (r) {
          add(field, "min", r[0]);
          add(field, "max", r[1]);
        }
      }
      if (rules.format !== undefined) {
        const f = rules.format.trim().startsWith("{") ? hashOf(rules.format).with : rules.format;
        if (f && /EMAIL_REGEXP|URI::MailTo/.test(f)) add(field, "format", "email");
        else if (f && /URI::(DEFAULT_PARSER|regexp)|URI\.regexp/.test(f)) add(field, "format", "url");
        else {
          const re = rubyRegex(f);
          if (re) add(field, "pattern", re);
        }
      }
    }
  }
  return out;
}
