import { applyMapped, mapSqlType } from "./typemap.js";
import { normalizeTable, type ColumnModel, type DbKind, type ForeignKey, type TableModel } from "./types.js";

/**
 * ORM model readers: Prisma schema, Django models, SQLAlchemy models, Laravel migrations,
 * Drizzle schemas, TypeORM entities and Rails db/schema.rb.
 * Each reads the source text statically (nothing is imported or executed) and produces the
 * same TableModel a live database would.
 */

const col = (name: string, rawType: string, extra: Partial<ColumnModel> = {}): ColumnModel => ({
  name,
  type: "text",
  rawType,
  nullable: true,
  primaryKey: false,
  autoIncrement: false,
  unique: false,
  ...extra,
});

/* ------------------------------------------------------------------ helpers */

/** Split at top-level commas, respecting (), [], {} and quotes. */
export function splitArgs(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quote) {
      cur += ch;
      if (ch === "\\") {
        cur += s[++i] ?? "";
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      cur += ch;
      continue;
    }
    if ("([{".includes(ch)) depth++;
    if (")]}".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** The text between the bracket at `open` ((, [ or {) and its match. */
export function inside(s: string, open: number): { text: string; end: number } {
  const o = s[open] === "{" || s[open] === "[" ? s[open]! : "(";
  const c = o === "{" ? "}" : o === "[" ? "]" : ")";
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < s.length; i++) {
    const ch = s[i]!;
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") quote = ch;
    else if (ch === o) depth++;
    else if (ch === c) {
      depth--;
      if (depth === 0) return { text: s.slice(open + 1, i), end: i };
    }
  }
  return { text: s.slice(open + 1), end: s.length };
}

/** Keyword and positional arguments of a call's argument text. */
export function callArgs(text: string): { pos: string[]; kw: Record<string, string> } {
  const pos: string[] = [];
  const kwargs: Record<string, string> = {};
  for (const a of splitArgs(text)) {
    const m = /^([A-Za-z_]\w*)\s*=(?!=)\s*([\s\S]*)$/.exec(a);
    if (m) kwargs[m[1]!] = m[2]!.trim();
    else pos.push(a);
  }
  return { pos, kw: kwargs };
}

export const unquote = (s: string | undefined): string | undefined => {
  if (s === undefined) return undefined;
  const m = /^[rbuf]?(['"])([\s\S]*)\1$/.exec(s.trim());
  return m ? m[2] : undefined;
};

const truthy = (s: string | undefined) => s !== undefined && /^(True|true)$/.test(s.trim());

/** Strings inside a Python/PHP list or tuple literal, in order. */
function stringsIn(s: string): string[] {
  return [...s.matchAll(/(['"])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]!);
}

/* ------------------------------------------------------------------ Prisma */

const PRISMA_TYPES: Record<string, string> = {
  String: "text",
  Int: "integer",
  BigInt: "bigint",
  Float: "double precision",
  Decimal: "decimal(65,30)",
  Boolean: "boolean",
  DateTime: "timestamp",
  Json: "json",
  Bytes: "bytea",
};

export function parsePrisma(src: string): TableModel[] {
  const enums = new Map<string, string[]>();
  for (const m of src.matchAll(/^\s*enum\s+(\w+)\s*\{([\s\S]*?)^\s*\}/gm)) {
    enums.set(m[1]!, m[2]!.split("\n").map((l) => l.replace(/\/\/.*$/, "").trim().split(/\s+/)[0] ?? "").filter((v) => v && !v.startsWith("@")));
  }
  const models: { name: string; body: string }[] = [];
  for (const m of src.matchAll(/^\s*model\s+(\w+)\s*\{([\s\S]*?)^\s*\}/gm)) models.push({ name: m[1]!, body: m[2]! });
  const tableName = new Map<string, string>();
  for (const m of models) tableName.set(m.name, /@@map\(\s*"([^"]+)"/.exec(m.body)?.[1] ?? m.name);

  const tables: TableModel[] = [];
  for (const model of models) {
    const t: TableModel = { name: tableName.get(model.name)!, columns: [], primaryKey: [], foreignKeys: [], uniques: [], checks: [] };
    const fieldColumn = new Map<string, string>();
    const relations: { fields: string[]; references: string[]; target: string }[] = [];
    for (const raw of model.body.split("\n")) {
      const line = raw.replace(/\/\/.*$/, "").trim();
      if (!line) continue;
      if (line.startsWith("@@")) {
        const id = /@@id\(\s*(?:fields:\s*)?\[([^\]]*)\]/.exec(line);
        if (id) t.primaryKey = id[1]!.split(",").map((x) => x.trim());
        const uq = /@@unique\(\s*(?:fields:\s*)?\[([^\]]*)\]/.exec(line);
        if (uq) t.uniques.push(uq[1]!.split(",").map((x) => x.trim()));
        continue;
      }
      const fm = /^(\w+)\s+(\w+)(\[\])?(\?)?\s*(.*)$/.exec(line);
      if (!fm) continue;
      const [, field, type, list, optional, attrs = ""] = fm;
      if (list) continue; // the "many" side of a relation
      const rel = /@relation\(([^)]*)\)/.exec(attrs);
      if (rel && models.some((m) => m.name === type)) {
        const fields = /fields:\s*\[([^\]]*)\]/.exec(rel[1]!)?.[1];
        const refs = /references:\s*\[([^\]]*)\]/.exec(rel[1]!)?.[1];
        if (fields) relations.push({ fields: fields.split(",").map((x) => x.trim()), references: (refs ?? "id").split(",").map((x) => x.trim()), target: type! });
        continue;
      }
      if (models.some((m) => m.name === type)) continue; // relation without fields (back side)
      const name = /@map\(\s*"([^"]+)"/.exec(attrs)?.[1] ?? field!;
      fieldColumn.set(field!, name);
      const c = col(name, type!);
      const enumValues = enums.get(type!);
      if (enumValues) {
        c.type = "enum";
        c.enumValues = enumValues;
      } else {
        const db = /@db\.(\w+)(?:\(([^)]*)\))?/.exec(attrs);
        if (db) {
          c.rawType = db[0].slice(4);
          applyMapped(c, mapSqlType(db[1]!, db[2] ? db[2].split(",").map((x) => x.trim()) : []));
        } else applyMapped(c, mapSqlType(PRISMA_TYPES[type!] ?? "text"));
      }
      c.nullable = optional === "?";
      if (/@id\b/.test(attrs)) {
        c.primaryKey = true;
        t.primaryKey = [name];
      }
      if (/@unique\b/.test(attrs)) c.unique = true;
      if (/@default\(\s*autoincrement\(\)\s*\)/.test(attrs)) c.autoIncrement = true;
      const def = /@default\(([^)]*\)?)\)/.exec(attrs);
      if (def) c.defaultValue = def[1];
      if (/@default\(\s*(uuid|cuid|nanoid)\(/.test(attrs) && c.type === "text") c.defaultValue = def?.[1] ?? "uuid()";
      t.columns.push(c);
    }
    t.primaryKey = t.primaryKey.map((f) => fieldColumn.get(f) ?? f);
    t.uniques = t.uniques.map((u) => u.map((f) => fieldColumn.get(f) ?? f));
    for (const r of relations) {
      const target = models.find((m) => m.name === r.target)!;
      const targetCols = new Map<string, string>();
      for (const l of target.body.split("\n")) {
        const fm = /^\s*(\w+)\s+\w+.*?@map\(\s*"([^"]+)"/.exec(l);
        if (fm) targetCols.set(fm[1]!, fm[2]!);
      }
      t.foreignKeys.push({ columns: r.fields.map((f) => fieldColumn.get(f) ?? f), refTable: tableName.get(r.target)!, refColumns: r.references.map((f) => targetCols.get(f) ?? f) });
    }
    tables.push(normalizeTable(t));
  }
  return tables;
}

/* ------------------------------------------------------------------ Python */

interface PyClass {
  name: string;
  bases: string;
  /** `name = value` or `name: annotation = value` statements in the class body. */
  attrs: { name: string; annotation?: string; value: string }[];
  /** Nested class Meta attrs. */
  meta: Record<string, string>;
  /** Other nested classes (e.g. `class Kind(models.TextChoices)`), with their attributes. */
  nested: Record<string, { bases: string; attrs: { name: string; value: string }[] }>;
}

/** Read top-level classes and their attribute statements (balanced across lines). */
export function pyClasses(src: string): PyClass[] {
  const lines = src.replace(/\r/g, "").split("\n");
  const classes: PyClass[] = [];
  let cur: PyClass | null = null;
  let inMeta = false;
  let metaIndent = 0;
  let nested: string | null = null;
  let nestedIndent = 0;
  let classIndent = 0;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    const line = raw.replace(/#.*$/, "");
    if (!line.trim()) continue;
    const indent = raw.length - raw.trimStart().length;
    const cm = /^(\s*)class\s+(\w+)\s*(?:\(([^)]*)\))?\s*:/.exec(line);
    if (cm && cm[1]!.length === 0) {
      cur = { name: cm[2]!, bases: cm[3] ?? "", attrs: [], meta: {}, nested: {} };
      nested = null;
      classes.push(cur);
      classIndent = 0;
      inMeta = false;
      continue;
    }
    if (!cur) continue;
    if (indent <= classIndent) {
      cur = null;
      continue;
    }
    if (cm && /Meta/.test(cm[2]!)) {
      inMeta = true;
      metaIndent = indent;
      continue;
    }
    if (inMeta && indent <= metaIndent) inMeta = false;
    if (nested && indent <= nestedIndent) nested = null;
    if (cm) {
      nested = cm[2]!;
      nestedIndent = indent;
      cur.nested[nested] = { bases: cm[3] ?? "", attrs: [] };
      continue;
    }
    if (/^\s*(def|async def|@)/.test(line)) {
      // Skip a method body.
      const defIndent = indent;
      while (i + 1 < lines.length) {
        const next = lines[i + 1]!;
        if (next.trim() && next.length - next.trimStart().length <= defIndent && !/^\s*@/.test(next)) break;
        i++;
      }
      continue;
    }
    // Join continuation lines until parentheses balance.
    let stmt = line.trim();
    let depth = (stmt.match(/[([{]/g) ?? []).length - (stmt.match(/[)\]}]/g) ?? []).length;
    while (depth > 0 && i + 1 < lines.length) {
      i++;
      const more = lines[i]!.replace(/#.*$/, "").trim();
      stmt += ` ${more}`;
      depth += (more.match(/[([{]/g) ?? []).length - (more.match(/[)\]}]/g) ?? []).length;
    }
    const am = /^([A-Za-z_]\w*)\s*(?::\s*([^=]+?))?\s*(?:=\s*([\s\S]+))?$/.exec(stmt);
    if (!am) continue;
    if (inMeta) {
      if (am[3]) cur.meta[am[1]!] = am[3].trim();
      continue;
    }
    if (nested) {
      if (am[3]) cur.nested[nested]!.attrs.push({ name: am[1]!, value: am[3].trim() });
      continue;
    }
    if (am[3] === undefined && am[2] === undefined) continue;
    cur.attrs.push({ name: am[1]!, ...(am[2] ? { annotation: am[2].trim() } : {}), value: (am[3] ?? "").trim() });
  }
  return classes;
}

/** `models.CharField(...)` → { fn: "CharField", args } */
function callOf(value: string): { fn: string; args: string } | null {
  const m = /^([\w.]+)\s*\(/.exec(value);
  if (!m) return null;
  const { text } = inside(value, m[0].length - 1);
  return { fn: m[1]!.split(".").pop()!, args: text };
}

const DJANGO_TYPES: Record<string, (kw: Record<string, string>) => Partial<ColumnModel> & { sql: string }> = {
  AutoField: () => ({ sql: "integer", autoIncrement: true }),
  BigAutoField: () => ({ sql: "bigint", autoIncrement: true }),
  SmallAutoField: () => ({ sql: "smallint", autoIncrement: true }),
  CharField: (k) => ({ sql: `varchar(${k.max_length ?? 255})` }),
  SlugField: (k) => ({ sql: `varchar(${k.max_length ?? 50})` }),
  EmailField: (k) => ({ sql: `varchar(${k.max_length ?? 254})` }),
  URLField: (k) => ({ sql: `varchar(${k.max_length ?? 200})` }),
  TextField: () => ({ sql: "text" }),
  IntegerField: () => ({ sql: "integer" }),
  BigIntegerField: () => ({ sql: "bigint" }),
  SmallIntegerField: () => ({ sql: "smallint" }),
  PositiveIntegerField: () => ({ sql: "integer" }),
  PositiveBigIntegerField: () => ({ sql: "bigint" }),
  PositiveSmallIntegerField: () => ({ sql: "smallint" }),
  BooleanField: () => ({ sql: "boolean" }),
  NullBooleanField: () => ({ sql: "boolean", nullable: true }),
  DateField: () => ({ sql: "date" }),
  DateTimeField: () => ({ sql: "timestamp" }),
  TimeField: () => ({ sql: "time" }),
  DurationField: () => ({ sql: "interval" }),
  DecimalField: (k) => ({ sql: `decimal(${k.max_digits ?? 10},${k.decimal_places ?? 2})` }),
  FloatField: () => ({ sql: "double precision" }),
  UUIDField: () => ({ sql: "uuid" }),
  JSONField: () => ({ sql: "jsonb" }),
  BinaryField: () => ({ sql: "bytea" }),
  GenericIPAddressField: () => ({ sql: "inet" }),
  IPAddressField: () => ({ sql: "inet" }),
  FileField: (k) => ({ sql: `varchar(${k.max_length ?? 100})` }),
  ImageField: (k) => ({ sql: `varchar(${k.max_length ?? 100})` }),
};

/** Django models.py → tables named `<app>_<model>` (or Meta.db_table). */
export function parseDjango(src: string, appLabel = "app"): TableModel[] {
  const classes = pyClasses(src).filter((c) => /models\.Model|Model\b/.test(c.bases) && c.meta.abstract !== "True");
  const tableOf = (cls: string) => {
    const c = classes.find((x) => x.name === cls);
    return unquote(c?.meta.db_table) ?? `${appLabel}_${cls.toLowerCase()}`;
  };
  const tables: TableModel[] = [];
  for (const cls of classes) {
    const t: TableModel = { name: tableOf(cls.name), columns: [], primaryKey: [], foreignKeys: [], uniques: [], checks: [] };
    for (const a of cls.attrs) {
      const call = callOf(a.value);
      if (!call) continue;
      const { pos, kw } = callArgs(call.args);
      if (call.fn === "ForeignKey" || call.fn === "OneToOneField") {
        const target = unquote(pos[0]) ?? pos[0] ?? kw.to ?? "";
        const targetName = target === "self" ? cls.name : target.split(".").pop()!;
        const name = unquote(kw.db_column) ?? `${a.name}_id`;
        const c = col(name, "integer", { nullable: truthy(kw.null), unique: call.fn === "OneToOneField" || truthy(kw.unique) });
        applyMapped(c, mapSqlType("bigint"));
        t.columns.push(c);
        t.foreignKeys.push({ columns: [name], refTable: tableOf(targetName), refColumns: ["id"] });
        continue;
      }
      if (call.fn === "ManyToManyField") {
        const target = (unquote(pos[0]) ?? pos[0] ?? "").split(".").pop()!;
        const through = `${t.name}_${a.name}`;
        const left = `${cls.name.toLowerCase()}_id`;
        const right = `${target.toLowerCase()}_id`;
        tables.push(
          normalizeTable({
            name: through,
            columns: [col("id", "bigint", { type: "integer", primaryKey: true, autoIncrement: true, nullable: false, intBytes: 8 }), col(left, "bigint", { type: "integer", nullable: false, intBytes: 8 }), col(right, "bigint", { type: "integer", nullable: false, intBytes: 8 })],
            primaryKey: ["id"],
            foreignKeys: [
              { columns: [left], refTable: t.name, refColumns: ["id"] },
              { columns: [right], refTable: tableOf(target), refColumns: ["id"] },
            ],
            uniques: [[left, right]],
            checks: [],
          }),
        );
        continue;
      }
      const spec = DJANGO_TYPES[call.fn];
      if (!spec) continue;
      const s = spec(kw);
      const name = unquote(kw.db_column) ?? a.name;
      const c = col(name, s.sql);
      applyMapped(c, mapSqlType(s.sql.replace(/\(.*$/, ""), (/\(([^)]*)\)/.exec(s.sql)?.[1] ?? "").split(",").filter(Boolean)));
      if (s.autoIncrement) c.autoIncrement = true;
      c.nullable = truthy(kw.null) || s.nullable === true;
      c.unique = truthy(kw.unique);
      if (truthy(kw.primary_key)) c.primaryKey = true;
      if (kw.choices) {
        const values = djangoChoices(kw.choices, cls, src);
        if (values.length) {
          c.type = "enum";
          c.enumValues = values;
        }
      }
      if (kw.default !== undefined) c.defaultValue = kw.default;
      if (/^Positive/.test(call.fn)) t.checks.push(`${name} >= 0`);
      for (const v of (kw.validators ?? "").matchAll(/(Min|Max)ValueValidator\(\s*([-\d.]+)/g)) t.checks.push(`${name} ${v[1] === "Min" ? ">=" : "<="} ${v[2]}`);
      for (const v of (kw.validators ?? "").matchAll(/MinLengthValidator\(\s*(\d+)/g)) t.checks.push(`length(${name}) >= ${v[1]}`);
      t.columns.push(c);
    }
    if (!t.columns.some((c) => c.primaryKey)) t.columns.unshift(col("id", "bigint", { type: "integer", intBytes: 8, primaryKey: true, autoIncrement: true, nullable: false }));
    const ut = cls.meta.unique_together;
    if (ut) for (const group of ut.matchAll(/\(([^()]*)\)|\[([^[\]]*)\]/g)) {
      const names = stringsIn(group[0]);
      if (names.length > 1) t.uniques.push(names);
    }
    if (ut && !/[([]\s*[([]/.test(ut)) {
      const names = stringsIn(ut);
      if (names.length > 1 && !t.uniques.some((u) => u.join() === names.join())) t.uniques.push(names);
    }
    for (const u of (cls.meta.constraints ?? "").matchAll(/UniqueConstraint\(([^)]*)\)/g)) {
      const fields = /fields\s*=\s*([[(][^\])]*[\])])/.exec(u[1]!)?.[1];
      if (fields) t.uniques.push(stringsIn(fields));
    }
    tables.push(normalizeTable(t));
  }
  return tables;
}

/** Values of a Django `choices=`: an inline list of pairs, a named constant, or a TextChoices class. */
function djangoChoices(expr: string, cls: PyClass, src: string): string[] {
  const pairs = (text: string) => [...text.matchAll(/\(\s*(['"])((?:\\.|(?!\1).)*)\1\s*,/g)].map((m) => m[2]!);
  if (/^[[(]/.test(expr)) return pairs(expr);
  const name = expr.replace(/\.choices$/, "").split(".").pop()!;
  const local = cls.attrs.find((a) => a.name === name);
  if (local) return pairs(local.value);
  const inner = cls.nested[name];
  if (inner) return inner.attrs.map((a) => unquote(splitArgs(a.value.replace(/^\(|\)$/g, ""))[0]) ?? a.name.toLowerCase());
  const top = new RegExp(`^${name}\\s*=\\s*([\\s\\S]*?)\\n(?=\\S)`, "m").exec(`${src}\n`);
  if (top) return pairs(top[1]!);
  const choiceClass = pyClasses(src).find((c) => c.name === name);
  if (choiceClass) return choiceClass.attrs.map((a) => unquote(a.value.split(",")[0]?.replace(/^\(/, "")) ?? a.name.toLowerCase());
  return [];
}

const SA_TYPES: Record<string, string> = {
  Integer: "integer",
  BigInteger: "bigint",
  SmallInteger: "smallint",
  String: "varchar",
  Unicode: "varchar",
  Text: "text",
  UnicodeText: "text",
  Boolean: "boolean",
  Date: "date",
  DateTime: "timestamp",
  Time: "time",
  Numeric: "numeric",
  Float: "double precision",
  Double: "double precision",
  JSON: "json",
  JSONB: "jsonb",
  UUID: "uuid",
  Uuid: "uuid",
  LargeBinary: "bytea",
  Interval: "interval",
  int: "integer",
  str: "varchar",
  bool: "boolean",
  float: "double precision",
  datetime: "timestamp",
  date: "date",
  Decimal: "numeric",
  dict: "json",
  bytes: "bytea",
};

/** SQLAlchemy declarative models (1.x Column and 2.0 Mapped/mapped_column) and Table(...) calls. */
export function parseSqlAlchemy(src: string): TableModel[] {
  const tables: TableModel[] = [];
  const enumClasses = new Map<string, string[]>();
  for (const c of pyClasses(src)) if (/Enum/.test(c.bases)) enumClasses.set(c.name, c.attrs.map((a) => unquote(a.value) ?? a.name));

  const addColumn = (t: TableModel, name: string, args: string, annotation?: string) => {
    const { pos, kw } = callArgs(args);
    let typeExpr = pos.find((p) => /^[A-Z]\w*(\(|$)/.test(p) && !/^ForeignKey/.test(p) && !/^(Identity|Sequence|Computed)\b/.test(p));
    const fk = pos.find((p) => /^ForeignKey\(/.test(p));
    let nullable = kw.nullable !== undefined ? truthy(kw.nullable) : true;
    if (annotation) {
      const inner = /Mapped\[(.*)\]$/.exec(annotation)?.[1] ?? annotation;
      const optional = /Optional\[|\|\s*None|None\s*\|/.test(inner);
      if (kw.nullable === undefined) nullable = optional;
      if (!typeExpr) typeExpr = inner.replace(/Optional\[(.*)\]/, "$1").replace(/\s*\|\s*None|None\s*\|\s*/, "").trim();
    }
    const tm = /^([\w.]+)(?:\((.*)\))?$/.exec(typeExpr ?? "String");
    const typeName = tm?.[1]?.split(".").pop() ?? "String";
    const targs = tm?.[2] ? splitArgs(tm[2]).filter((a) => /^\d+$/.test(a.replace(/^\w+\s*=\s*/, ""))).map((a) => a.replace(/^\w+\s*=\s*/, "")) : [];
    const c = col(unquote(pos[0]) && pos[0] !== typeExpr ? unquote(pos[0])! : name, typeName);
    if (typeName === "Enum" || enumClasses.has(typeName)) {
      const vals = typeName === "Enum" ? (enumClasses.get(tm?.[2]?.split(",")[0]?.trim() ?? "") ?? stringsIn(tm?.[2] ?? "")) : enumClasses.get(typeName)!;
      c.type = "enum";
      c.enumValues = vals;
    } else applyMapped(c, mapSqlType(SA_TYPES[typeName] ?? "text", targs));
    c.nullable = nullable;
    if (truthy(kw.primary_key)) {
      c.primaryKey = true;
      c.nullable = false;
      if (c.type === "integer" && kw.autoincrement !== "False") c.autoIncrement = true;
    }
    if (truthy(kw.unique)) c.unique = true;
    if (kw.default !== undefined) c.defaultValue = kw.default;
    if (kw.server_default !== undefined) c.defaultValue = kw.server_default;
    t.columns.push(c);
    if (fk) {
      const target = unquote(callArgs(inside(fk, fk.indexOf("(")).text).pos[0]) ?? "";
      const [refTable, refCol] = target.includes(".") ? [target.slice(0, target.lastIndexOf(".")), target.slice(target.lastIndexOf(".") + 1)] : [target, "id"];
      t.foreignKeys.push({ columns: [c.name], refTable: refTable!.split(".").pop()!, refColumns: [refCol!] });
    }
  };

  for (const cls of pyClasses(src)) {
    const tn = cls.attrs.find((a) => a.name === "__tablename__");
    if (!tn) continue;
    const t: TableModel = { name: unquote(tn.value) ?? cls.name.toLowerCase(), columns: [], primaryKey: [], foreignKeys: [], uniques: [], checks: [] };
    for (const a of cls.attrs) {
      const call = callOf(a.value);
      if (call && (call.fn === "Column" || call.fn === "mapped_column")) addColumn(t, a.name, call.args, a.annotation);
    }
    const targs = cls.attrs.find((a) => a.name === "__table_args__");
    if (targs) {
      for (const u of targs.value.matchAll(/UniqueConstraint\(([^)]*)\)/g)) t.uniques.push(stringsIn(u[1]!.split(/name\s*=/)[0]!));
      for (const k of targs.value.matchAll(/CheckConstraint\(\s*(['"])(.*?)\1/g)) t.checks.push(k[2]!);
    }
    tables.push(normalizeTable(t));
  }
  // Core style: users = Table("users", metadata, Column(...), ...)
  for (const m of src.matchAll(/\bTable\(\s*(['"])(\w+)\1\s*,/g)) {
    const open = m.index! + m[0].indexOf("(");
    const { text } = inside(src, open);
    const t: TableModel = { name: m[2]!, columns: [], primaryKey: [], foreignKeys: [], uniques: [], checks: [] };
    for (const part of splitArgs(text).slice(2)) {
      const c = callOf(part);
      if (c?.fn === "Column") {
        const name = unquote(callArgs(c.args).pos[0]);
        if (name) addColumn(t, name, c.args);
      } else if (c?.fn === "UniqueConstraint") t.uniques.push(stringsIn(c.args.split(/name\s*=/)[0]!));
      else if (c?.fn === "CheckConstraint") t.checks.push(unquote(callArgs(c.args).pos[0]) ?? "");
    }
    if (!tables.some((x) => x.name === t.name)) tables.push(normalizeTable(t));
  }
  return tables;
}

/* ------------------------------------------------------------------ Laravel */

/** Laravel migrations: Schema::create('table', function (Blueprint $table) { … }) blocks. */
export function parseLaravel(src: string): TableModel[] {
  const tables = new Map<string, TableModel>();
  for (const m of src.matchAll(/Schema::(create|table)\(\s*(['"])(\w+)\2\s*,\s*function\s*\([^)]*\)\s*(?:use\s*\([^)]*\)\s*)?\{/g)) {
    const name = m[3]!;
    let depth = 1;
    let i = m.index! + m[0].length;
    const start = i;
    while (i < src.length && depth > 0) {
      if (src[i] === "{") depth++;
      if (src[i] === "}") depth--;
      i++;
    }
    const body = src.slice(start, i - 1);
    const t = tables.get(name) ?? { name, columns: [], primaryKey: [], foreignKeys: [], uniques: [], checks: [] };
    for (const stmt of body.split(";")) laravelStatement(stmt.trim(), t);
    tables.set(name, t);
  }
  return [...tables.values()].map(normalizeTable);
}

const LARAVEL_TYPES: Record<string, (a: string[]) => string> = {
  string: (a) => `varchar(${a[1] ?? 255})`,
  char: (a) => `char(${a[1] ?? 255})`,
  text: () => "text",
  mediumText: () => "text",
  longText: () => "text",
  tinyText: () => "text",
  integer: () => "integer",
  unsignedInteger: () => "integer unsigned",
  bigInteger: () => "bigint",
  unsignedBigInteger: () => "bigint unsigned",
  smallInteger: () => "smallint",
  unsignedSmallInteger: () => "smallint",
  tinyInteger: () => "tinyint",
  unsignedTinyInteger: () => "tinyint",
  mediumInteger: () => "mediumint",
  boolean: () => "boolean",
  date: () => "date",
  dateTime: () => "datetime",
  dateTimeTz: () => "datetime",
  timestamp: () => "timestamp",
  timestampTz: () => "timestamp",
  time: () => "time",
  year: () => "year",
  decimal: (a) => `decimal(${a[1] ?? 8},${a[2] ?? 2})`,
  unsignedDecimal: (a) => `decimal(${a[1] ?? 8},${a[2] ?? 2})`,
  double: () => "double",
  float: () => "float",
  json: () => "json",
  jsonb: () => "jsonb",
  uuid: () => "uuid",
  ulid: () => "char(26)",
  binary: () => "blob",
  ipAddress: () => "varchar(45)",
  macAddress: () => "varchar(17)",
};

function laravelStatement(stmt: string, t: TableModel): void {
  const calls = [...stmt.matchAll(/->(\w+)\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)].map((m) => ({ fn: m[1]!, args: splitArgs(m[2]!).map((a) => unquote(a) ?? a) }));
  const first = calls[0];
  if (!first || !stmt.startsWith("$table")) return;
  const mods = calls.slice(1);
  const has = (fn: string) => mods.some((m) => m.fn === fn);
  const add = (name: string, sql: string, extra: Partial<ColumnModel> = {}) => {
    const c = col(name, sql);
    applyMapped(c, mapSqlType(sql.replace(/\(.*$/, ""), (/\(([^)]*)\)/.exec(sql)?.[1] ?? "").split(",").filter(Boolean)));
    Object.assign(c, extra);
    c.nullable = has("nullable");
    if (has("unique")) c.unique = true;
    if (has("unsigned")) c.rawType += " unsigned";
    const def = mods.find((m) => m.fn === "default");
    if (def) c.defaultValue = def.args[0];
    if (has("primary")) c.primaryKey = true;
    if (has("autoIncrement")) c.autoIncrement = true;
    t.columns.push(c);
    return c;
  };
  const a = first.args;
  switch (first.fn) {
    case "id":
    case "bigIncrements":
      add(a[0] ?? "id", "bigint", { primaryKey: true, autoIncrement: true });
      return;
    case "increments":
      add(a[0] ?? "id", "integer", { primaryKey: true, autoIncrement: true });
      return;
    case "timestamps":
    case "timestampsTz":
    case "nullableTimestamps":
      add("created_at", "timestamp").nullable = true;
      add("updated_at", "timestamp").nullable = true;
      return;
    case "softDeletes":
    case "softDeletesTz":
      add(a[0] ?? "deleted_at", "timestamp").nullable = true;
      return;
    case "rememberToken":
      add("remember_token", "varchar(100)").nullable = true;
      return;
    case "enum": {
      const c = add(a[0]!, "varchar(255)");
      c.type = "enum";
      c.enumValues = stringsIn(stmt.slice(stmt.indexOf("[")));
      return;
    }
    case "foreignId":
    case "foreignUuid":
    case "foreignUlid": {
      const name = a[0]!;
      add(name, first.fn === "foreignId" ? "bigint unsigned" : first.fn === "foreignUuid" ? "uuid" : "char(26)");
      const constrained = mods.find((m) => m.fn === "constrained");
      if (constrained) {
        const table = constrained.args[0] ?? `${name.replace(/_id$/, "")}s`;
        t.foreignKeys.push({ columns: [name], refTable: table, refColumns: [constrained.args[1] ?? "id"] });
      }
      return;
    }
    case "foreign": {
      const refs = mods.find((m) => m.fn === "references")?.args[0] ?? "id";
      const on = mods.find((m) => m.fn === "on")?.args[0];
      if (on) t.foreignKeys.push({ columns: [a[0]!], refTable: on, refColumns: [refs] });
      return;
    }
    case "primary":
      t.primaryKey = stringsIn(stmt).length ? stringsIn(stmt) : [a[0]!];
      return;
    case "unique": {
      const names = stmt.includes("[") ? stringsIn(stmt.slice(stmt.indexOf("["), stmt.indexOf("]") + 1)) : [a[0]!];
      t.uniques.push(names);
      return;
    }
    case "morphs":
    case "nullableMorphs": {
      add(`${a[0]}_type`, "varchar(255)").nullable = first.fn === "nullableMorphs";
      add(`${a[0]}_id`, "bigint unsigned").nullable = first.fn === "nullableMorphs";
      return;
    }
    default: {
      const map = LARAVEL_TYPES[first.fn];
      if (map && a[0]) add(a[0], map(a));
    }
  }
}

/* ------------------------------------------------------------------ TypeScript helpers */

/** Remove // and /* *\/ comments from TS/JS source; strings, template literals and regex literals are kept. */
export function stripJsComments(src: string): string {
  let out = "";
  let quote: string | null = null;
  let prev = ""; // last non-space character outside strings and comments
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quote) {
      out += ch;
      if (ch === "\\") {
        out += src[++i] ?? "";
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      out += ch;
      prev = ch;
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end < 0 ? src.length : end + 1;
      out += " ";
      continue;
    }
    if (ch === "/" && (prev === "" || "(,=:[!&|?{};".includes(prev))) {
      // A regex literal: copy it whole so quotes inside it don't open a string.
      let j = i + 1;
      let cls = false;
      while (j < src.length && src[j] !== "\n") {
        const c = src[j]!;
        if (c === "\\") j++;
        else if (c === "[") cls = true;
        else if (c === "]") cls = false;
        else if (c === "/" && !cls) break;
        j++;
      }
      while (j + 1 < src.length && /[a-z]/.test(src[j + 1]!)) j++;
      out += src.slice(i, j + 1);
      i = j;
      prev = "/";
      continue;
    }
    out += ch;
    if (!/\s/.test(ch)) prev = ch;
  }
  return out;
}

export interface Call {
  fn: string;
  args: string;
}

/** The calls of a method chain at its top level: `a.b(x).c<T>(y)` → b(x), c(y). Arguments are not searched. */
export function callChain(expr: string): Call[] {
  const out: Call[] = [];
  const re = /([A-Za-z_$][\w$]*)\s*(?:<(?:[^<>()]|<[^<>()]*>)*>)?\s*\(/g;
  let i = 0;
  while (i < expr.length) {
    re.lastIndex = i;
    const m = re.exec(expr);
    if (!m) break;
    const { text, end } = inside(expr, m.index + m[0].length - 1);
    out.push({ fn: m[1]!, args: text });
    i = end + 1;
  }
  return out;
}

/** Every call in an expression, nested ones included, in source order. */
export function allCalls(expr: string): Call[] {
  const out: Call[] = [];
  for (const m of expr.matchAll(/([A-Za-z_$][\w$]*)\s*(?:<(?:[^<>()]|<[^<>()]*>)*>)?\s*\(/g)) {
    out.push({ fn: m[1]!, args: inside(expr, m.index! + m[0].length - 1).text });
  }
  return out;
}

/** TypeScript enums: `enum Role { Admin = "admin", User }` → values ["admin", "User"→index]. */
export function tsEnums(src: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of stripJsComments(src).matchAll(/\benum\s+([\w$]+)\s*\{([^}]*)\}/g)) {
    let next = 0;
    const values: string[] = [];
    for (const member of splitArgs(m[2]!)) {
      const em = /^["']?([\w$]+)["']?\s*(?:=\s*([\s\S]+))?$/.exec(member);
      if (!em) continue;
      const init = em[2]?.trim();
      const str = unquote(init);
      if (str !== undefined) values.push(str);
      else if (init !== undefined && /^-?\d+$/.test(init)) {
        next = Number(init) + 1;
        values.push(init);
      } else values.push(String(next++));
    }
    out.set(m[1]!, values);
  }
  return out;
}

/** Class-level and member-level decorators of a TypeScript class. */
export interface TsDecorator {
  name: string;
  args: string;
}
export interface TsMember {
  name: string;
  optional: boolean;
  type: string;
  decorators: TsDecorator[];
}
export interface TsClass {
  name: string;
  extendsName?: string;
  decorators: TsDecorator[];
  members: TsMember[];
}

/** Index of the first stop character at bracket depth 0 (or the end), respecting strings. */
function skipExpr(s: string, i: number, stops: string): number {
  let depth = 0;
  let quote: string | null = null;
  for (; i < s.length; i++) {
    const ch = s[i]!;
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (depth === 0 && stops.includes(ch)) return i;
    if (ch === "'" || ch === '"' || ch === "`") quote = ch;
    else if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    if (depth < 0) return i;
  }
  return s.length;
}

/** Decorators written just before `pos` (read backwards: `@A() @B({ ... }) export class X`). */
function decoratorsBefore(s: string, pos: number): TsDecorator[] {
  const out: TsDecorator[] = [];
  let i = pos;
  const back = () => {
    while (i > 0 && /\s/.test(s[i - 1]!)) i--;
  };
  for (;;) {
    back();
    const kw = /(?:export|default|abstract|declare)$/.exec(s.slice(Math.max(0, i - 8), i));
    if (kw && !/[\w$]/.test(s[i - kw[0].length - 1] ?? "")) {
      i -= kw[0].length;
      continue;
    }
    let args = "";
    if (s[i - 1] === ")") {
      let depth = 0;
      let j = i - 1;
      for (; j >= 0; j--) {
        if (s[j] === ")") depth++;
        else if (s[j] === "(") {
          depth--;
          if (depth === 0) break;
        }
      }
      if (j < 0) break;
      args = s.slice(j + 1, i - 1);
      i = j;
      back();
    }
    const nm = /@([\w$.]+)$/.exec(s.slice(Math.max(0, i - 80), i));
    if (!nm) break;
    out.unshift({ name: nm[1]!.split(".").pop()!, args });
    i -= nm[0].length;
  }
  return out;
}

function classMembers(body: string): TsMember[] {
  const out: TsMember[] = [];
  const n = body.length;
  let i = 0;
  const ws = () => {
    while (i < n && /\s/.test(body[i]!)) i++;
  };
  const dec = /@([\w$.]+)\s*/y;
  const head = /(?:(?:public|private|protected|readonly|declare|static|override|abstract|accessor)\s+)*([\w$]+)\s*([?!])?\s*/y;
  while (i < n) {
    ws();
    if (i >= n) break;
    const decorators: TsDecorator[] = [];
    while (body[i] === "@") {
      dec.lastIndex = i;
      const d = dec.exec(body);
      if (!d) break;
      i = dec.lastIndex;
      let args = "";
      if (body[i] === "(") {
        const x = inside(body, i);
        args = x.text;
        i = x.end + 1;
      }
      decorators.push({ name: d[1]!.split(".").pop()!, args });
      ws();
    }
    head.lastIndex = i;
    const h = head.exec(body);
    if (!h) {
      const stop = skipExpr(body, i, ";\n");
      i = stop === i ? i + 1 : stop + 1;
      continue;
    }
    i = head.lastIndex;
    const ch = body[i];
    if (ch === "(" || ch === "<") {
      // A method or constructor: skip its parameters, return type and body.
      i = skipExpr(body, i, "(");
      i = inside(body, i).end + 1;
      const stop = skipExpr(body, i, "{;\n");
      i = body[stop] === "{" ? inside(body, stop).end + 1 : stop + 1;
      continue;
    }
    if (ch !== undefined && /[\w$]/.test(ch)) continue; // `get x()`, `async x()`: read the name next
    let type = "";
    if (ch === ":") {
      const start = i + 1;
      i = skipExpr(body, start, ";=\n");
      type = body.slice(start, i).trim();
    }
    if (body[i] === "=") i = skipExpr(body, i + 1, ";\n");
    if (body[i] === ";" || body[i] === "\n") i++;
    if (decorators.length || type) out.push({ name: h[1]!, optional: h[2] === "?", type, decorators });
  }
  return out;
}

/** Classes in a TS/JS file with their decorators and property members (methods are skipped). */
export function tsClasses(src: string): TsClass[] {
  const code = stripJsComments(src);
  const out: TsClass[] = [];
  for (const m of code.matchAll(/\bclass\s+([\w$]+)(?:\s*<[^{]*?>)?((?:\s+(?:extends|implements)\s+[^{]+)?)\s*\{/g)) {
    const open = m.index! + m[0].length - 1;
    const ext = /extends\s+([\w$.]+)/.exec(m[2] ?? "")?.[1];
    out.push({ name: m[1]!, ...(ext ? { extendsName: ext.split(".").pop()! } : {}), decorators: decoratorsBefore(code, m.index!), members: classMembers(inside(code, open).text) });
  }
  return out;
}

/** The value of `key:` in a JS object literal's text (top level only). */
export function objProp(text: string, key: string): string | undefined {
  const body = text.trim().startsWith("{") ? inside(text.trim(), 0).text : text;
  for (const part of splitArgs(body)) {
    const m = /^["']?([\w$]+)["']?\s*:\s*([\s\S]*)$/.exec(part);
    if (m && m[1] === key) return m[2]!.trim();
  }
  return undefined;
}

const numOf = (s: string | undefined) => (s !== undefined && /^\d+$/.test(s.trim()) ? s.trim() : undefined);

/* ------------------------------------------------------------------ Drizzle */

const DRIZZLE_TYPES: Record<string, string> = {
  serial: "serial",
  bigserial: "bigserial",
  smallserial: "smallserial",
  integer: "integer",
  int: "integer",
  smallint: "smallint",
  tinyint: "tinyint",
  mediumint: "mediumint",
  bigint: "bigint",
  real: "real",
  doublePrecision: "double precision",
  double: "double",
  float: "float",
  numeric: "numeric",
  decimal: "decimal",
  text: "text",
  tinytext: "tinytext",
  mediumtext: "mediumtext",
  longtext: "longtext",
  varchar: "varchar",
  char: "char",
  boolean: "boolean",
  date: "date",
  time: "time",
  timestamp: "timestamp",
  datetime: "datetime",
  year: "year",
  interval: "interval",
  uuid: "uuid",
  json: "json",
  jsonb: "jsonb",
  inet: "inet",
  cidr: "cidr",
  macaddr: "macaddr",
  blob: "blob",
  binary: "binary",
  varbinary: "varbinary",
  bytea: "bytea",
};

const DRIZZLE_TABLE = /(?:const|let|var)\s+([\w$]+)\s*(?::[^=]+)?=\s*(?:(?:[\w$]+\s*\.\s*)?(pgTable|mysqlTable|sqliteTable)|[\w$]+\s*\.\s*table)\s*(?:<[^>]*>)?\s*\(/g;

/** The database a Drizzle schema file is written for. */
export function drizzleDialect(src: string): DbKind {
  if (/\bmysqlTable\s*\(/.test(src)) return "mysql";
  if (/\bsqliteTable\s*\(/.test(src)) return "sqlite";
  return "postgres";
}

interface DrizzleDraft {
  varName: string;
  table: TableModel;
  /** Property key → column name. */
  keys: Map<string, string>;
  refs: { column: string; target: string; key: string }[];
  extras: string;
}

/** Drizzle ORM schemas: pgTable / mysqlTable / sqliteTable (and pgSchema(...).table) calls in TS or JS. */
export function parseDrizzle(src: string): TableModel[] {
  const code = stripJsComments(src);
  const enums = new Map<string, string[]>();
  for (const m of code.matchAll(/(?:const|let|var)\s+([\w$]+)\s*=\s*(?:[\w$]+\s*\.\s*)?(?:pgEnum|mysqlEnum|enum)\s*\(/g)) {
    const arr = splitArgs(inside(code, m.index! + m[0].length - 1).text)[1];
    if (arr) enums.set(m[1]!, stringsIn(arr));
  }
  const drafts: DrizzleDraft[] = [];
  for (const m of code.matchAll(DRIZZLE_TABLE)) {
    const fn = m[2] ?? "pgTable";
    const dialect: DbKind = fn.startsWith("mysql") ? "mysql" : fn.startsWith("sqlite") ? "sqlite" : "postgres";
    const args = splitArgs(inside(code, m.index! + m[0].length - 1).text);
    const name = unquote(args[0]);
    const colsSrc = args[1] ?? "";
    const brace = colsSrc.indexOf("{");
    if (!name || brace < 0) continue;
    const d: DrizzleDraft = { varName: m[1]!, table: { name, columns: [], primaryKey: [], foreignKeys: [], uniques: [], checks: [] }, keys: new Map(), refs: [], extras: args[2] ?? "" };
    for (const prop of splitArgs(inside(colsSrc, brace).text)) {
      const pm = /^["']?([\w$]+)["']?\s*:\s*([\s\S]+)$/.exec(prop);
      if (!pm) continue;
      const c = drizzleColumn(pm[1]!, pm[2]!, dialect, enums, d);
      if (!c) continue;
      d.keys.set(pm[1]!, c.name);
      d.table.columns.push(c);
    }
    drafts.push(d);
  }
  for (const d of drafts) {
    const t = d.table;
    const colsIn = (s: string) => [...s.matchAll(/[\w$]+\s*\.\s*([\w$]+)/g)].map((x) => d.keys.get(x[1]!) ?? x[1]!);
    for (const r of d.refs) {
      const target = drafts.find((x) => x.varName === r.target);
      t.foreignKeys.push({ columns: [r.column], refTable: target?.table.name ?? r.target, refColumns: [target?.keys.get(r.key) ?? r.key] });
    }
    const ex = d.extras;
    for (const u of ex.matchAll(/\b(?:unique|uniqueIndex)\s*\([^)]*\)\s*\.\s*on\s*\(/g)) t.uniques.push(colsIn(inside(ex, u.index! + u[0].length - 1).text));
    for (const call of allCalls(ex)) {
      if (call.fn === "primaryKey") {
        const cols = objProp(call.args, "columns") ?? call.args;
        t.primaryKey = colsIn(cols);
      } else if (call.fn === "foreignKey") {
        const cols = colsIn(objProp(call.args, "columns") ?? "");
        const foreign = objProp(call.args, "foreignColumns") ?? "";
        const fm = [...foreign.matchAll(/([\w$]+)\s*\.\s*([\w$]+)/g)];
        const target = drafts.find((x) => x.varName === fm[0]?.[1]);
        if (cols.length && fm.length) t.foreignKeys.push({ columns: cols, refTable: target?.table.name ?? fm[0]![1]!, refColumns: fm.map((x) => target?.keys.get(x[2]!) ?? x[2]!) });
      } else if (call.fn === "check") {
        const expr = splitArgs(call.args)[1];
        const sql = expr && /sql\s*`([\s\S]*)`/.exec(expr)?.[1];
        if (sql) t.checks.push(sql.replace(/\$\{\s*[\w$]+\s*\.\s*([\w$]+)\s*\}/g, (_, k: string) => d.keys.get(k) ?? k).trim());
      }
    }
  }
  return drafts.map((d) => normalizeTable(d.table));
}

function drizzleColumn(key: string, expr: string, dialect: DbKind, enums: Map<string, string[]>, d: DrizzleDraft): ColumnModel | null {
  const calls = callChain(expr);
  const first = calls[0];
  if (!first) return null;
  const fa = splitArgs(first.args);
  const name = unquote(fa[0]) ?? key;
  const opts = fa.find((a) => a.startsWith("{")) ?? "";
  const opt = (k: string) => (opts ? objProp(opts, k) : undefined);
  const mode = unquote(opt("mode"));
  const inlineEnum = opt("enum");
  const enumValues = enums.get(first.fn) ?? (first.fn === "mysqlEnum" ? stringsIn(fa[1] ?? "") : inlineEnum?.startsWith("[") ? stringsIn(inlineEnum) : undefined);
  const c = col(name, first.fn);
  if (enumValues?.length) {
    c.type = "enum";
    c.enumValues = enumValues;
  } else {
    let sql = DRIZZLE_TYPES[first.fn];
    // An enum or custom type defined in another file: keep the column as text.
    if (!sql) {
      if (fa[0] === undefined || unquote(fa[0]) === undefined) {
        if (calls.length < 2) return null;
      }
      sql = "text";
    }
    if (dialect === "mysql" && first.fn === "serial") sql = "bigserial";
    if (dialect === "sqlite" && first.fn === "integer" && mode === "boolean") sql = "boolean";
    if (dialect === "sqlite" && first.fn === "integer" && /^timestamp/.test(mode ?? "")) sql = "timestamp";
    if (dialect === "sqlite" && (first.fn === "text" || first.fn === "blob") && mode === "json") sql = "json";
    const targs = sql === "varchar" || sql === "char" ? [numOf(opt("length"))].filter((x): x is string => !!x) : sql === "numeric" || sql === "decimal" ? [numOf(opt("precision")), numOf(opt("scale"))].filter((x): x is string => !!x) : [];
    c.rawType = targs.length ? `${sql}(${targs.join(",")})` : sql;
    applyMapped(c, mapSqlType(sql, targs));
  }
  for (const call of calls.slice(1)) {
    switch (call.fn) {
      case "notNull":
        c.nullable = false;
        break;
      case "primaryKey":
        c.primaryKey = true;
        c.nullable = false;
        if (/autoIncrement\s*:\s*true/.test(call.args)) c.autoIncrement = true;
        break;
      case "unique":
        c.unique = true;
        break;
      case "autoincrement":
      case "generatedAlwaysAsIdentity":
      case "generatedByDefaultAsIdentity":
        c.autoIncrement = true;
        break;
      case "default":
        c.defaultValue = call.args.trim();
        break;
      case "defaultNow":
        c.defaultValue = "now()";
        break;
      case "defaultRandom":
        c.defaultValue = "gen_random_uuid()";
        break;
      case "generatedAlwaysAs":
        c.defaultValue = `generated:${call.args.trim()}`;
        break;
      case "references": {
        const target = /=>\s*\(?\s*([\w$]+)\s*\.\s*([\w$]+)/.exec(call.args);
        if (target) d.refs.push({ column: c.name, target: target[1]!, key: target[2]! });
        break;
      }
    }
  }
  return c;
}

/* ------------------------------------------------------------------ TypeORM */

/** TypeORM's DefaultNamingStrategy helpers. */
const snakeCase = (s: string) => s.replace(/(?:([a-z])([A-Z]))|(?:((?!^)[A-Z])([a-z]))/g, "$1_$3$2$4").toLowerCase();
const camelCase = (s: string) => s.replace(/^([A-Z])|[\s\-_](\w)/g, (_m, p1: string | undefined, p2: string | undefined) => (p2 ? p2.toUpperCase() : p1!.toLowerCase()));

const TYPEORM_COLUMNS = new Set(["Column", "PrimaryColumn", "PrimaryGeneratedColumn", "CreateDateColumn", "UpdateDateColumn", "DeleteDateColumn", "VersionColumn", "ObjectIdColumn"]);

function tsTypeToSql(type: string): string {
  const t = type.replace(/\|\s*null|\|\s*undefined|null\s*\||undefined\s*\|/g, "").trim();
  if (/^number$/.test(t)) return "integer";
  if (/^bigint$/.test(t)) return "bigint";
  if (/^boolean$/.test(t)) return "boolean";
  if (/^Date$/.test(t)) return "timestamp";
  if (/^Buffer$/.test(t)) return "bytea";
  if (/^(object|Record<|\{)/.test(t)) return "json";
  return "varchar(255)";
}

/** TypeORM entities: @Entity classes with @Column, @PrimaryGeneratedColumn, relations, @Unique, @Index and @Check. */
export function parseTypeOrm(src: string): TableModel[] {
  const classes = tsClasses(src);
  const enums = tsEnums(src);
  const entityOf = (cls: TsClass | undefined) => cls?.decorators.find((d) => d.name === "Entity");
  const tableOf = (name: string) => {
    const e = entityOf(classes.find((c) => c.name === name));
    if (!e) return snakeCase(name);
    const a = splitArgs(e.args);
    return unquote(a[0]) ?? unquote(a[0]?.startsWith("{") ? objProp(a[0], "name") : undefined) ?? snakeCase(name);
  };
  const membersOf = (cls: TsClass, depth = 0): TsMember[] => {
    const base = cls.extendsName && depth < 5 ? classes.find((c) => c.name === cls.extendsName) : undefined;
    return [...(base ? membersOf(base, depth + 1) : []), ...cls.members];
  };
  const tables: TableModel[] = [];
  const pendingFks: { t: TableModel; column: ColumnModel; target: string; refColumn: string }[] = [];
  for (const cls of classes) {
    if (!entityOf(cls)) continue;
    const t: TableModel = { name: tableOf(cls.name), columns: [], primaryKey: [], foreignKeys: [], uniques: [], checks: [] };
    const propColumn = new Map<string, string>();
    for (const m of membersOf(cls)) {
      const dec = (n: string) => m.decorators.find((d) => d.name === n);
      const cd = m.decorators.find((d) => TYPEORM_COLUMNS.has(d.name));
      if (cd) {
        const a = splitArgs(cd.args);
        const opts = a.find((x) => x.startsWith("{")) ?? "";
        const o = (k: string) => (opts ? objProp(opts, k) : undefined);
        const name = unquote(o("name")) ?? m.name;
        let sql = unquote(a.find((x) => /^['"]/.test(x))) ?? unquote(o("type"));
        const c = col(name, sql ?? m.type);
        const enumExpr = o("enum");
        const enumValues = enumExpr ? (enumExpr.startsWith("[") ? stringsIn(enumExpr) : enums.get(enumExpr.split(".").pop()!)) : sql === undefined ? enums.get(m.type.replace(/\s*\|\s*null/, "").trim()) : undefined;
        if (cd.name === "PrimaryGeneratedColumn") sql = sql === "uuid" ? "uuid" : "integer";
        else if (cd.name === "CreateDateColumn" || cd.name === "UpdateDateColumn" || cd.name === "DeleteDateColumn") sql ??= "timestamp";
        else if (cd.name === "VersionColumn") sql ??= "integer";
        if (enumValues?.length && (sql === undefined || /enum/.test(sql))) {
          c.type = "enum";
          c.enumValues = enumValues;
          c.rawType = "enum";
        } else {
          sql ??= tsTypeToSql(m.type);
          const base = sql.replace(/\(.*$/, "");
          const targs = [numOf(o("length")), numOf(o("precision")), numOf(o("scale"))].filter((x): x is string => !!x);
          const inline = /\(([^)]*)\)/.exec(sql)?.[1]?.split(",").map((x) => x.trim()) ?? [];
          const args = targs.length ? targs : inline;
          c.rawType = args.length ? `${base}(${args.join(",")})` : base;
          applyMapped(c, mapSqlType(base === "simple-json" ? "json" : base === "simple-array" ? "text" : base, args));
        }
        c.nullable = truthy(o("nullable")) || cd.name === "DeleteDateColumn";
        if (truthy(o("unique")) || /unique\s*:\s*true/.test(dec("Index")?.args ?? "")) c.unique = true;
        if (cd.name === "PrimaryColumn" || cd.name === "PrimaryGeneratedColumn" || truthy(o("primary"))) {
          c.primaryKey = true;
          c.nullable = false;
          if (cd.name === "PrimaryGeneratedColumn" && c.type === "integer") c.autoIncrement = true;
          if (cd.name === "PrimaryGeneratedColumn" && c.type === "uuid") c.defaultValue = "uuid_generate_v4()";
        }
        const def = o("default");
        if (def !== undefined) c.defaultValue = unquote(def) ?? def;
        if (o("asExpression") !== undefined) c.defaultValue = `generated:${unquote(o("asExpression")) ?? ""}`;
        propColumn.set(m.name, name);
        t.columns.push(c);
        continue;
      }
      const rel = dec("ManyToOne") ?? (dec("JoinColumn") ? dec("OneToOne") : undefined);
      if (rel) {
        const ra = splitArgs(rel.args);
        const target = /=>\s*([\w$]+)/.exec(ra[0] ?? "")?.[1] ?? unquote(ra[0]);
        if (!target) continue;
        const jc = dec("JoinColumn")?.args ?? "";
        const jcObj = jc.trim().startsWith("[") ? jc.trim().slice(1) : jc;
        const refColumn = unquote(objProp(jcObj, "referencedColumnName")) ?? "id";
        const name = unquote(objProp(jcObj, "name")) ?? camelCase(`${m.name}_${refColumn}`);
        const relOpts = ra.find((x) => x.startsWith("{")) ?? "";
        const existing = t.columns.find((x) => x.name === name);
        const c = existing ?? col(name, "integer", { type: "integer", intBytes: 4 });
        if (!existing) {
          c.nullable = relOpts ? objProp(relOpts, "nullable") !== "false" : true;
          if (rel.name === "OneToOne") c.unique = true;
          t.columns.push(c);
        }
        pendingFks.push({ t, column: c, target, refColumn });
        continue;
      }
      const mm = dec("ManyToMany");
      const jt = dec("JoinTable");
      if (mm && jt) {
        const target = /=>\s*([\w$]+)/.exec(splitArgs(mm.args)[0] ?? "")?.[1];
        if (!target) continue;
        const targetTable = tableOf(target);
        const name = unquote(objProp(jt.args, "name")) ?? snakeCase(`${t.name}_${m.name}_${targetTable}`);
        const left = unquote(objProp(objProp(jt.args, "joinColumn") ?? "", "name")) ?? camelCase(`${t.name}_id`);
        const right = unquote(objProp(objProp(jt.args, "inverseJoinColumn") ?? "", "name")) ?? camelCase(`${targetTable}_id`);
        tables.push(
          normalizeTable({
            name,
            columns: [col(left, "integer", { type: "integer", intBytes: 4, nullable: false }), col(right, "integer", { type: "integer", intBytes: 4, nullable: false })],
            primaryKey: [left, right],
            foreignKeys: [
              { columns: [left], refTable: t.name, refColumns: ["id"] },
              { columns: [right], refTable: targetTable, refColumns: ["id"] },
            ],
            uniques: [],
            checks: [],
          }),
        );
      }
    }
    const colName = (p: string) => propColumn.get(p) ?? p;
    for (const d of cls.decorators) {
      if (d.name === "Unique" || (d.name === "Index" && /unique\s*:\s*true/.test(d.args))) {
        const arr = splitArgs(d.args).find((x) => x.startsWith("["));
        if (arr) t.uniques.push(stringsIn(arr).map(colName));
      } else if (d.name === "Check") {
        const a = splitArgs(d.args);
        const expr = unquote(a[a.length - 1]) ?? /^`([\s\S]*)`$/.exec(a[a.length - 1] ?? "")?.[1];
        if (expr) t.checks.push(expr.replace(/"(\w+)"/g, "$1"));
      }
    }
    tables.push(t);
  }
  for (const f of pendingFks) {
    const target = tables.find((x) => x.name === tableOf(f.target));
    const ref = target?.columns.find((c) => c.name === f.refColumn);
    if (ref && ref.type !== f.column.type && !f.column.rawType.startsWith("enum")) {
      f.column.type = ref.type;
      f.column.rawType = ref.rawType;
      if (ref.intBytes !== undefined) f.column.intBytes = ref.intBytes;
      if (ref.maxLength !== undefined) f.column.maxLength = ref.maxLength;
    }
    f.t.foreignKeys.push({ columns: [f.column.name], refTable: tableOf(f.target), refColumns: [f.refColumn] });
  }
  return tables.map(normalizeTable);
}

/* ------------------------------------------------------------------ Rails */

const RAILS_TYPES: Record<string, string> = {
  string: "varchar",
  text: "text",
  integer: "integer",
  bigint: "bigint",
  float: "double precision",
  decimal: "decimal",
  numeric: "numeric",
  boolean: "boolean",
  date: "date",
  datetime: "timestamp",
  timestamp: "timestamp",
  timestamptz: "timestamp",
  time: "time",
  json: "json",
  jsonb: "jsonb",
  hstore: "json",
  uuid: "uuid",
  binary: "bytea",
  blob: "bytea",
  inet: "inet",
  cidr: "cidr",
  macaddr: "macaddr",
  citext: "citext",
  interval: "interval",
  primary_key: "bigserial",
};

/** A Ruby string or symbol literal's value: "x", 'x' or :x. */
export function rubyStr(s: string | undefined): string | undefined {
  if (s === undefined) return undefined;
  const t = s.trim();
  const sym = /^:(\w+)$/.exec(t);
  return sym ? sym[1] : unquote(t);
}

/** Ruby keyword arguments (`null: false, limit: 120`) and positional ones. */
export function rubyArgs(text: string): { pos: string[]; kw: Record<string, string> } {
  const pos: string[] = [];
  const kw: Record<string, string> = {};
  for (const a of splitArgs(text)) {
    const m = /^(?::(\w+)\s*=>|(\w+):(?!:))\s*([\s\S]*)$/.exec(a);
    if (m) kw[m[1] ?? m[2]!] = m[3]!.trim();
    else pos.push(a);
  }
  return { pos, kw };
}

const plural = (s: string) => (/(s|x|ch|sh)$/.test(s) ? `${s}es` : /[^aeiou]y$/.test(s) ? `${s.slice(0, -1)}ies` : `${s}s`);
const singularOf = (s: string) => s.replace(/ies$/, "y").replace(/(ses|xes|ches|shes)$/, (m) => m.slice(0, -2)).replace(/s$/, "");

/** Rails db/schema.rb (and create_table blocks in migrations). */
export function parseRailsSchema(src: string): TableModel[] {
  const lines = src
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/^\s*#.*$/, "").replace(/\s+#\s.*$/, ""));
  const code = lines.join("\n");
  const enums = new Map<string, string[]>();
  for (const m of code.matchAll(/^\s*create_enum\s+(['"]|:)(\w+)['"]?\s*,\s*(\[[^\]]*\])/gm)) enums.set(m[2]!, stringsIn(m[3]!));
  const tables = new Map<string, TableModel>();
  const blocks = [...code.matchAll(/^([ \t]*)create_table\s+(?:(['"])([\w.]+)\2|:(\w+))\s*(,[^\n]*?)?\s*do\s*\|(\w+)\|[^\n]*$/gm)];
  for (const m of blocks) {
    const name = (m[3] ?? m[4]!).split(".").pop()!;
    const opts = rubyArgs((m[5] ?? "").replace(/^,/, "")).kw;
    const tv = m[6]!;
    const start = m.index! + m[0].length;
    const endRe = new RegExp(`^${m[1]}end\\b`, "m");
    const rest = code.slice(start);
    const endAt = endRe.exec(rest)?.index ?? rest.length;
    const body = rest.slice(0, endAt);
    const t: TableModel = { name, columns: [], primaryKey: [], foreignKeys: [], uniques: [], checks: [] };
    const pk = opts.primary_key;
    if (pk?.startsWith("[")) t.primaryKey = stringsIn(pk).length ? stringsIn(pk) : [...pk.matchAll(/:(\w+)/g)].map((x) => x[1]!);
    else if (opts.id !== "false") {
      const idType = rubyStr(opts.id) ?? "bigint";
      const c = col(rubyStr(pk) ?? "id", idType);
      applyMapped(c, mapSqlType(RAILS_TYPES[idType] ?? idType));
      if (c.type === "integer") c.autoIncrement = true;
      c.primaryKey = true;
      c.nullable = false;
      if (c.type === "uuid") c.defaultValue = "gen_random_uuid()";
      t.columns.push(c);
    }
    // Join continuation lines (a trailing comma) so each statement is one line.
    const stmts = body.replace(/,\s*\n\s*/g, ", ").split("\n");
    for (const line of stmts) {
      const lm = new RegExp(`^\\s*${tv}\\.(\\w+)\\b\\s*(.*)$`).exec(line);
      if (!lm) continue;
      railsColumn(t, lm[1]!, lm[2]!.replace(/^\(|\)$/g, ""), enums);
    }
    const prev = tables.get(name);
    if (prev) for (const c of t.columns) if (!prev.columns.some((p) => p.name === c.name)) prev.columns.push(c);
    tables.set(name, prev ?? t);
  }
  for (const m of code.matchAll(/^\s*add_foreign_key\s+(.*)$/gm)) {
    const { pos, kw } = rubyArgs(m[1]!.replace(/^\(|\)$/g, ""));
    const from = rubyStr(pos[0]);
    const to = rubyStr(pos[1]);
    const t = from ? tables.get(from) : undefined;
    if (!t || !to) continue;
    t.foreignKeys.push({ columns: [rubyStr(kw.column) ?? `${singularOf(to)}_id`], refTable: to, refColumns: [rubyStr(kw.primary_key) ?? "id"] });
  }
  return [...tables.values()].map(normalizeTable);
}

function railsColumn(t: TableModel, fn: string, args: string, enums: Map<string, string[]>): void {
  const { pos, kw } = rubyArgs(args);
  const nullable = kw.null !== "false";
  const add = (name: string, type: string, extra: Partial<ColumnModel> = {}) => {
    const sql = RAILS_TYPES[type] ?? type;
    let targs: string[] = [];
    if (sql === "varchar" && numOf(kw.limit)) targs = [kw.limit!];
    if ((sql === "decimal" || sql === "numeric") && numOf(kw.precision)) targs = [kw.precision!, ...(numOf(kw.scale) ? [kw.scale!] : [])];
    let base = sql;
    if (sql === "integer" && kw.limit === "8") base = "bigint";
    if (sql === "integer" && (kw.limit === "2" || kw.limit === "1")) base = "smallint";
    const c = col(name, targs.length ? `${base}(${targs.join(",")})` : base);
    applyMapped(c, mapSqlType(base, targs));
    if (base === "bigserial") {
      c.primaryKey = true;
      c.autoIncrement = true;
    }
    c.nullable = nullable;
    if (kw.default !== undefined && !kw.default.startsWith("->")) c.defaultValue = rubyStr(kw.default) ?? kw.default;
    Object.assign(c, extra);
    if (!t.columns.some((x) => x.name === name)) t.columns.push(c);
    return c;
  };
  switch (fn) {
    case "index": {
      if (kw.unique !== "true") return;
      const first = pos[0]?.trim() ?? "";
      const names = first.startsWith("[") ? stringsIn(first).concat([...first.matchAll(/:(\w+)/g)].map((x) => x[1]!)) : [rubyStr(first)].filter((x): x is string => !!x);
      if (names.length) t.uniques.push(names);
      return;
    }
    case "check_constraint": {
      const expr = rubyStr(pos[0]);
      if (expr) t.checks.push(expr);
      return;
    }
    case "timestamps":
      add("created_at", "datetime").nullable = kw.null === "true";
      add("updated_at", "datetime").nullable = kw.null === "true";
      return;
    case "references":
    case "belongs_to": {
      const name = rubyStr(pos[0]);
      if (!name) return;
      if (kw.polymorphic === "true") add(`${name}_type`, "string");
      const c = add(`${name}_id`, rubyStr(kw.type) ?? "bigint");
      if (kw.foreign_key && kw.foreign_key !== "false") {
        const to = /to_table:\s*:?['"]?(\w+)/.exec(kw.foreign_key)?.[1] ?? plural(name);
        t.foreignKeys.push({ columns: [c.name], refTable: to, refColumns: ["id"] });
      }
      if (kw.index && /unique:\s*true/.test(kw.index)) c.unique = true;
      return;
    }
    case "enum": {
      const name = rubyStr(pos[0]);
      if (!name) return;
      const c = add(name, "varchar");
      const values = enums.get(rubyStr(kw.enum_type) ?? "");
      if (values?.length) {
        c.type = "enum";
        c.enumValues = values;
        c.rawType = rubyStr(kw.enum_type)!;
      }
      return;
    }
    default: {
      if (!RAILS_TYPES[fn]) return;
      for (const p of pos) {
        const name = rubyStr(p);
        if (name) add(name, fn);
      }
    }
  }
}

export type { ForeignKey };
