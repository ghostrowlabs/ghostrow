import { allCalls, inside, splitArgs, stripJsComments, tsClasses, tsEnums, unquote } from "../connect/orm.js";
import type { FieldRule } from "./index.js";

/**
 * JavaScript and TypeScript validators besides Zod: Yup, Joi, Valibot and class-validator.
 * Each produces the same rule kinds as the Zod reader. Read statically; nothing is run.
 */

type Add = (kind: FieldRule["kind"], value: FieldRule["value"]) => void;

const num = (s: string | undefined) => (s !== undefined && /^-?\d+(\.\d+)?$/.test(s.trim()) ? Number(s.trim()) : undefined);
const regexBody = (s: string | undefined) => (s === undefined ? undefined : /^\/(.*)\/[a-z]*$/s.exec(s.trim())?.[1]);
const literals = (s: string): (string | number)[] => splitArgs(s.trim().replace(/^\[|\]$/g, "")).map((a) => unquote(a) ?? num(a)).filter((v): v is string | number => v !== undefined);
const modelName = (s: string) => s.replace(/(Schema|Input|Validator|Shape|Dto|Form)$/i, "") || s;

/** A library's import alias: `import * as v from "valibot"`, `import yup from "yup"`, `const Joi = require("joi")`. */
function aliases(src: string, lib: RegExp): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/import\s+(?:\*\s+as\s+)?([\w$]+)(?:\s*,\s*\{[^}]*\})?\s+from\s+['"]([^'"]+)['"]/g)) if (lib.test(m[2]!)) out.push(m[1]!);
  for (const m of src.matchAll(/(?:const|let|var)\s+([\w$]+)\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/g)) if (lib.test(m[2]!)) out.push(m[1]!);
  return out;
}

/**
 * Object schemas assigned to a name: `const UserSchema = <ns>.object({ ... })`, also written
 * `object().shape({ ... })` (Yup) or `object().keys({ ... })` (Joi). Returns the fields.
 */
function objectSchemas(code: string, ns: string[], fns: string[]): { model: string; fields: { name: string; expr: string }[] }[] {
  const out: { model: string; fields: { name: string; expr: string }[] }[] = [];
  const prefix = ns.length ? `(?:(?:${ns.map((n) => n.replace(/\$/g, "\\$")).join("|")})\\s*\\.\\s*)?` : "";
  const re = new RegExp(`(?:const|let|var)\\s+([\\w$]+)\\s*(?::[^=]+)?=\\s*${prefix}(?:${fns.join("|")})\\s*\\(`, "g");
  for (const m of code.matchAll(re)) {
    const open = m.index! + m[0].length - 1;
    let { text, end } = inside(code, open);
    if (!text.trim()) {
      const more = /^\s*\.\s*(?:shape|keys)\s*\(/.exec(code.slice(end + 1));
      if (!more) continue;
      ({ text } = inside(code, end + 1 + more[0].length - 1));
    }
    const body = text.trim();
    if (!body.startsWith("{")) continue;
    const fields: { name: string; expr: string }[] = [];
    for (const prop of splitArgs(inside(body, 0).text)) {
      const pm = /^["']?([\w$]+)["']?\s*:\s*([\s\S]+)$/.exec(prop.trim());
      if (pm) fields.push({ name: pm[1]!, expr: pm[2]! });
    }
    out.push({ model: modelName(m[1]!), fields });
  }
  return out;
}

const imports = (src: string, lib: RegExp) => [...src.matchAll(/from\s+['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)/g)].some((m) => lib.test(m[1] ?? m[2]!));

/* ------------------------------------------------------------------ Yup */

export function readYup(src: string, file: string): FieldRule[] {
  if (!imports(src, /^yup$/)) return [];
  const code = stripJsComments(src);
  const source = `${file} (Yup)`;
  const out: FieldRule[] = [];
  for (const s of objectSchemas(code, aliases(code, /^yup$/), ["object"])) {
    for (const f of s.fields) {
      const add: Add = (kind, value) => out.push({ model: s.model, field: f.name, kind, value, source });
      const calls = allCalls(f.expr);
      const isString = calls.some((c) => c.fn === "string");
      const isInt = calls.some((c) => c.fn === "integer");
      for (const c of calls) {
        const a = splitArgs(c.args);
        const n = num(a[0]);
        if (c.fn === "email" || c.fn === "url" || c.fn === "uuid") add("format", c.fn);
        else if (c.fn === "integer") add("integer", 1);
        else if (c.fn === "oneOf" && a[0]?.trim().startsWith("[")) {
          const vals = literals(a[0]);
          if (vals.length) add("values", vals);
        } else if (c.fn === "matches") {
          const re = regexBody(a[0]);
          if (re) add("pattern", re);
        } else if (c.fn === "length" && n !== undefined) add("length", n);
        else if (c.fn === "min" && n !== undefined) add(isString ? "minLength" : "min", n);
        else if (c.fn === "max" && n !== undefined) add(isString ? "maxLength" : "max", n);
        else if (c.fn === "moreThan" && n !== undefined) add("min", n + (isInt ? 1 : 0.01));
        else if (c.fn === "lessThan" && n !== undefined) add("max", n - (isInt ? 1 : 0.01));
        else if (c.fn === "positive") add("min", isInt ? 1 : 0.01);
        else if (c.fn === "negative") add("max", isInt ? -1 : -0.01);
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ Joi */

export function readJoi(src: string, file: string): FieldRule[] {
  const lib = /^(joi|@hapi\/joi)$/;
  if (!imports(src, lib) && !/\bJoi\s*\.\s*object\s*\(/.test(src)) return [];
  const code = stripJsComments(src);
  const source = `${file} (Joi)`;
  const out: FieldRule[] = [];
  for (const s of objectSchemas(code, [...new Set(["Joi", ...aliases(code, lib)])], ["object"])) {
    for (const f of s.fields) {
      const add: Add = (kind, value) => out.push({ model: s.model, field: f.name, kind, value, source });
      const calls = allCalls(f.expr);
      const isString = calls.some((c) => c.fn === "string");
      const isInt = calls.some((c) => c.fn === "integer");
      for (const c of calls) {
        const a = splitArgs(c.args);
        const n = num(a[0]);
        if (c.fn === "email") add("format", "email");
        else if (c.fn === "uri") add("format", "url");
        else if (c.fn === "uuid" || c.fn === "guid") add("format", "uuid");
        else if (c.fn === "ip") add("format", "ip");
        else if (c.fn === "integer") add("integer", 1);
        else if (c.fn === "valid" || c.fn === "equal") {
          const vals = (a.length === 1 && a[0]!.trim().startsWith("[") ? literals(a[0]!) : a.map((x) => unquote(x) ?? num(x))).filter((v): v is string | number => v !== undefined);
          if (vals.length) add("values", vals);
        } else if (c.fn === "pattern" || c.fn === "regex") {
          const re = regexBody(a[0]);
          if (re) add("pattern", re);
        } else if (c.fn === "alphanum") add("pattern", "^[a-zA-Z0-9]+$");
        else if (c.fn === "length" && n !== undefined) add("length", n);
        else if (c.fn === "min" && n !== undefined) add(isString ? "minLength" : "min", n);
        else if (c.fn === "max" && n !== undefined) add(isString ? "maxLength" : "max", n);
        else if (c.fn === "greater" && n !== undefined) add("min", n + (isInt ? 1 : 0.01));
        else if (c.fn === "less" && n !== undefined) add("max", n - (isInt ? 1 : 0.01));
        else if (c.fn === "positive") add("min", isInt ? 1 : 0.01);
        else if (c.fn === "negative") add("max", isInt ? -1 : -0.01);
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ Valibot */

export function readValibot(src: string, file: string): FieldRule[] {
  if (!imports(src, /^valibot$/)) return [];
  const code = stripJsComments(src);
  const enums = tsEnums(code);
  const source = `${file} (Valibot)`;
  const out: FieldRule[] = [];
  for (const s of objectSchemas(code, aliases(code, /^valibot$/), ["object", "strictObject", "looseObject"])) {
    for (const f of s.fields) {
      const add: Add = (kind, value) => out.push({ model: s.model, field: f.name, kind, value, source });
      const calls = allCalls(f.expr);
      const isInt = calls.some((c) => c.fn === "integer");
      const lits = calls.filter((c) => c.fn === "literal").map((c) => unquote(c.args) ?? num(c.args)).filter((v): v is string | number => v !== undefined);
      if (lits.length && calls.some((c) => c.fn === "union")) add("values", lits);
      for (const c of calls) {
        const a = splitArgs(c.args);
        const n = num(a[0]);
        if (c.fn === "email" || c.fn === "url" || c.fn === "uuid") add("format", c.fn);
        else if (c.fn === "ip" || c.fn === "ipv4" || c.fn === "ipv6") add("format", "ip");
        else if (c.fn === "integer") add("integer", 1);
        else if (c.fn === "picklist" && a[0]?.trim().startsWith("[")) {
          const vals = literals(a[0]);
          if (vals.length) add("values", vals);
        } else if ((c.fn === "enum" || c.fn === "enum_") && enums.get(a[0]?.trim() ?? "")?.length) add("values", enums.get(a[0]!.trim())!);
        else if (c.fn === "regex") {
          const re = regexBody(a[0]);
          if (re) add("pattern", re);
        } else if (c.fn === "nonEmpty") add("minLength", 1);
        else if (c.fn === "length" && n !== undefined) add("length", n);
        else if (c.fn === "minLength" && n !== undefined) add("minLength", n);
        else if (c.fn === "maxLength" && n !== undefined) add("maxLength", n);
        else if (c.fn === "minValue" && n !== undefined) add("min", n);
        else if (c.fn === "maxValue" && n !== undefined) add("max", n);
        else if (c.fn === "gtValue" && n !== undefined) add("min", n + (isInt ? 1 : 0.01));
        else if (c.fn === "ltValue" && n !== undefined) add("max", n - (isInt ? 1 : 0.01));
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ class-validator */

const CV = new Set(["IsEmail", "IsUrl", "IsUUID", "IsIP", "IsInt", "Min", "Max", "IsPositive", "IsNegative", "MinLength", "MaxLength", "Length", "IsIn", "IsEnum", "Matches", "IsAlphanumeric"]);

export function readClassValidator(src: string, file: string): FieldRule[] {
  if (!imports(src, /^class-validator$/)) return [];
  const enums = tsEnums(src);
  const source = `${file} (class-validator)`;
  const out: FieldRule[] = [];
  for (const cls of tsClasses(src)) {
    if (!cls.members.some((m) => m.decorators.some((d) => CV.has(d.name)))) continue;
    const model = cls.name.replace(/^(Create|Update|Patch|New|Upsert)(?=[A-Z])/, "").replace(/(Dto|Input|Request|Body|Payload|Entity|Model)$/, "") || cls.name;
    for (const m of cls.members) {
      const add: Add = (kind, value) => out.push({ model, field: m.name, kind, value, source });
      const isInt = m.decorators.some((d) => d.name === "IsInt");
      for (const d of m.decorators) {
        const a = splitArgs(d.args);
        const n = num(a[0]);
        switch (d.name) {
          case "IsEmail":
            add("format", "email");
            break;
          case "IsUrl":
            add("format", "url");
            break;
          case "IsUUID":
            add("format", "uuid");
            break;
          case "IsIP":
            add("format", "ip");
            break;
          case "IsInt":
            add("integer", 1);
            break;
          case "Min":
            if (n !== undefined) add("min", n);
            break;
          case "Max":
            if (n !== undefined) add("max", n);
            break;
          case "IsPositive":
            add("min", isInt ? 1 : 0.01);
            break;
          case "IsNegative":
            add("max", isInt ? -1 : -0.01);
            break;
          case "MinLength":
            if (n !== undefined) add("minLength", n);
            break;
          case "MaxLength":
            if (n !== undefined) add("maxLength", n);
            break;
          case "Length":
            if (n !== undefined) add("minLength", n);
            if (num(a[1]) !== undefined) add("maxLength", num(a[1])!);
            break;
          case "IsIn":
            if (a[0]?.trim().startsWith("[")) {
              const vals = literals(a[0]);
              if (vals.length) add("values", vals);
            }
            break;
          case "IsEnum": {
            const vals = enums.get(a[0]?.trim() ?? "");
            if (vals?.length) add("values", vals);
            break;
          }
          case "Matches": {
            const re = regexBody(a[0]) ?? unquote(a[0]);
            if (re) add("pattern", re);
            break;
          }
          case "IsAlphanumeric":
            add("pattern", "^[a-zA-Z0-9]+$");
            break;
        }
      }
    }
  }
  return out;
}
