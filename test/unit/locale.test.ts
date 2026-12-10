import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { parseDDL } from "../../src/connect/ddl.js";
import type { SchemaModel } from "../../src/connect/types.js";
import { LOCALE_TAGS, LOCALES } from "../../src/engine/data.js";
import { resolveLocale } from "../../src/engine/domains.js";
import { infer } from "../../src/engine/infer.js";
import type { LoadedPack } from "../../src/engine/rulepacks.js";
import { mergeRules, readRulesFile, writeRulesFile } from "../../src/engine/rulesfile.js";
import { generateSeed } from "../../src/gen/seed.js";
import { validate } from "../../src/gen/validate.js";

const schema: SchemaModel = {
  dialect: "postgres",
  source: "people.sql",
  tables: parseDDL(`
    CREATE TABLE people (
      id SERIAL PRIMARY KEY,
      first_name VARCHAR(60) NOT NULL,
      last_name VARCHAR(60) NOT NULL,
      email VARCHAR(160) NOT NULL UNIQUE,
      username VARCHAR(40) NOT NULL,
      phone VARCHAR(30) NOT NULL,
      street VARCHAR(120) NOT NULL,
      city VARCHAR(60) NOT NULL,
      region VARCHAR(60) NOT NULL,
      postal_code VARCHAR(10) NOT NULL,
      country VARCHAR(60) NOT NULL,
      country_code CHAR(2) NOT NULL,
      address VARCHAR(255) NOT NULL
    );
  `),
};

const rowsFor = (locale: string | undefined, seed = 11) => {
  const plan = infer(schema);
  if (locale) plan.locale = locale;
  const out = generateSeed({ schema, plan, seed, rows: 80 });
  expect(validate(out, plan).violations).toEqual([]);
  return out[0]!.rows;
};

describe("--locale value packs", () => {
  it("accepts every supported tag, in any case or with an underscore", () => {
    expect(resolveLocale("si_lk")).toBe("si-LK");
    expect(resolveLocale("EN-gb")).toBe("en-GB");
    expect(() => resolveLocale("fr-FR")).toThrow(/Supported: en-US, en-GB, en-LK, si-LK, ta-LK, en-IN, de-DE/);
    for (const t of LOCALE_TAGS) expect(resolveLocale(t)).toBe(t);
  });

  it("keeps the default output byte for byte without a locale or with en-US", () => {
    expect(JSON.stringify(rowsFor("en-US"))).toBe(JSON.stringify(rowsFor(undefined)));
  });

  it("is deterministic per seed for every locale", () => {
    for (const tag of LOCALE_TAGS) {
      expect(JSON.stringify(rowsFor(tag, 5))).toBe(JSON.stringify(rowsFor(tag, 5)));
      expect(JSON.stringify(rowsFor(tag, 5))).not.toBe(JSON.stringify(rowsFor(tag, 6)));
    }
  });

  it("uses the pack's names, places and country", () => {
    for (const tag of LOCALE_TAGS.filter((t) => t !== "en-US")) {
      const L = LOCALES[tag]!;
      const rows = rowsFor(tag);
      for (const r of rows) {
        expect(L.first).toContain(r.first_name);
        expect(L.last).toContain(r.last_name);
        expect(L.cities.map((c) => c[0])).toContain(r.city);
        expect(r.country).toBe(L.countryName);
        expect(r.country_code).toBe(L.country);
        expect(L.streets.some((s) => String(r.address).includes(s))).toBe(true);
      }
    }
  });

  it("keeps city and region together in a row", () => {
    for (const r of rowsFor("de-DE")) {
      const city = LOCALES["de-DE"]!.cities.find((c) => c[0] === r.city)!;
      expect(r.region).toBe(city[1]);
    }
  });

  it("writes Sinhala and Tamil values with Latin-script emails and usernames", () => {
    for (const tag of ["si-LK", "ta-LK"]) {
      const rows = rowsFor(tag);
      const nativeScript = tag === "si-LK" ? /[඀-෿]/ : /[஀-௿]/;
      for (const r of rows) {
        expect(String(r.first_name)).toMatch(nativeScript);
        expect(String(r.city)).toMatch(nativeScript);
        expect(String(r.email)).toMatch(/^[a-z0-9.]+@[a-z.]+$/);
        expect(String(r.username)).toMatch(/^[a-z0-9_]+$/);
        expect(String(r.email).startsWith("user.")).toBe(false);
      }
      const latin = LOCALES[tag]!.latin!;
      const r = rows[0]!;
      expect(String(r.email).startsWith(`${latin[String(r.first_name)]!.toLowerCase()}.${latin[String(r.last_name)]!.toLowerCase()}`)).toBe(true);
    }
  });

  it("formats phone numbers and postcodes per country", () => {
    const check: Record<string, [RegExp, RegExp]> = {
      "en-GB": [/^\+44 (7700 900\d{3}|20 7946 0\d{3})$/, /^[A-Z]{1,2}\d{1,2} \d[A-Z]{2}$/],
      "en-LK": [/^\+94 (7[0-8] \d{3} \d{4}|11 2\d{2} \d{4})$/, /^\d{5}$/],
      "si-LK": [/^\+94 /, /^\d{5}$/],
      "ta-LK": [/^\+94 /, /^\d{5}$/],
      "en-IN": [/^\+91 [6-9]\d{4} \d{5}$/, /^\d{6}$/],
      "de-DE": [/^\+49 (15\d \d{7}|30 \d{7})$/, /^\d{5}$/],
    };
    for (const [tag, [phone, pc]] of Object.entries(check)) {
      for (const r of rowsFor(tag)) {
        expect(String(r.phone)).toMatch(phone);
        expect(String(r.postal_code)).toMatch(pc);
      }
    }
    expect(rowsFor("de-DE").some((r) => /straße \d+$/.test(String(r.street)))).toBe(true);
    expect(rowsFor("en-LK").every((r) => /^No\. \d+, /.test(String(r.street)))).toBe(true);
  });
});

describe("locale in the rules file", () => {
  let dir: string;
  let path: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "ghostrow-locale-"));
    path = join(dir, "ghostrow.rules.yaml");
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("reads locale:, writes it back and keeps the same rows", () => {
    const plan = infer(schema);
    plan.locale = "ta-LK";
    writeRulesFile(path, plan, schema);
    expect(parse(readFileSync(path, "utf8")).locale).toBe("ta-LK");
    const merged = mergeRules(infer(schema), schema, readRulesFile(path)).plan;
    expect(merged.locale).toBe("ta-LK");
    const a = generateSeed({ schema, plan, seed: 2, rows: 20 });
    const b = generateSeed({ schema, plan: merged, seed: 2, rows: 20 });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it("does not write a locale when none is set", () => {
    writeRulesFile(path, infer(schema), schema);
    expect(parse(readFileSync(path, "utf8")).locale).toBeUndefined();
  });

  it("stops on an unknown locale", () => {
    writeFileSync(path, "locale: xx-YY\n", "utf8");
    expect(() => mergeRules(infer(schema), schema, readRulesFile(path))).toThrow(/rules file: Unknown locale "xx-YY"/);
  });

  it("takes a rule pack's locale but does not copy it into your file", () => {
    const pack = { ref: "team.yaml", file: { locale: "en-IN" } } as unknown as LoadedPack;
    const merged = mergeRules(infer(schema), schema, null, [{ pack, label: "team.yaml" }]).plan;
    expect(merged.locale).toBe("en-IN");
    writeRulesFile(path, merged, schema);
    expect(parse(readFileSync(path, "utf8")).locale).toBeUndefined();
  });
});

describe("full addresses", () => {
  it("formats a full address per locale", () => {
    const s: SchemaModel = { dialect: "postgres", source: "a.sql", tables: parseDDL(`CREATE TABLE sites (id SERIAL PRIMARY KEY, full_address VARCHAR(255) NOT NULL);`) };
    const plan = infer(s);
    plan.columns.find((c) => c.column === "full_address")!.meaning = "address";
    for (const tag of ["en-GB", "de-DE", "si-LK"]) {
      plan.locale = tag;
      const rows = generateSeed({ schema: s, plan, seed: 1, rows: 10 })[0]!.rows;
      for (const r of rows) expect(String(r.full_address).endsWith(`, ${LOCALES[tag]!.countryName}`)).toBe(true);
    }
  });
});
