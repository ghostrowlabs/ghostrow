import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyCodeRules, scanCode, type FieldRule } from "../../src/code/index.js";
import { readClassValidator, readJoi, readValibot, readYup } from "../../src/code/js.js";
import { readRails } from "../../src/code/rails.js";
import { parseDDL } from "../../src/connect/ddl.js";
import type { SchemaModel } from "../../src/connect/types.js";
import { infer } from "../../src/engine/infer.js";
import { generateSeed } from "../../src/gen/seed.js";
import { validate } from "../../src/gen/validate.js";

/** Rules as compact strings, `field kind value`, for readable expectations. */
const brief = (rules: FieldRule[]) => rules.map((r) => `${r.model}.${r.field} ${r.kind} ${Array.isArray(r.value) ? r.value.join("/") : r.value}`);

describe("readYup", () => {
  const src = `
import * as yup from "yup";
// A sign-up form
export const userSchema = yup.object({
  email: yup.string().email().required().max(120),
  age: yup.number().integer().min(18).max(99),
  role: yup.string().oneOf(["admin", "member"]),
  code: yup.string().length(6).matches(/^[A-Z]{3}\\d{3}$/),
  site: yup.string().url(),
  price: yup.number().moreThan(0).lessThan(1000),
});
export const OrderForm = yup.object().shape({ id: yup.string().uuid(), qty: yup.number().positive().integer() });
`;
  it("reads formats, limits, allowed values and patterns", () => {
    expect(brief(readYup(src, "forms.ts"))).toEqual([
      "user.email format email",
      "user.email maxLength 120",
      "user.age integer 1",
      "user.age min 18",
      "user.age max 99",
      "user.role values admin/member",
      "user.code length 6",
      "user.code pattern ^[A-Z]{3}\\d{3}$",
      "user.site format url",
      "user.price min 0.01",
      "user.price max 999.99",
      "Order.id format uuid",
      "Order.qty min 1",
      "Order.qty integer 1",
    ]);
  });
  it("needs a yup import", () => {
    expect(readYup(src.replace(`import * as yup from "yup";`, ""), "forms.ts")).toEqual([]);
  });
});

describe("readJoi", () => {
  it("reads Joi object schemas", () => {
    const src = `
const Joi = require("joi");
const accountSchema = Joi.object({
  username: Joi.string().alphanum().min(3).max(30).required(),
  email: Joi.string().email({ tlds: { allow: false } }),
  birth_year: Joi.number().integer().min(1900).max(2013),
  plan: Joi.string().valid("free", "plus", "pro"),
  zip: Joi.string().pattern(/^\\d{5}$/),
  id: Joi.string().guid(),
  score: Joi.number().greater(0).less(10),
});
const tagSchema = Joi.object().keys({ label: Joi.string().length(8) });
`;
    expect(brief(readJoi(src, "api.js"))).toEqual([
      "account.username pattern ^[a-zA-Z0-9]+$",
      "account.username minLength 3",
      "account.username maxLength 30",
      "account.email format email",
      "account.birth_year integer 1",
      "account.birth_year min 1900",
      "account.birth_year max 2013",
      "account.plan values free/plus/pro",
      "account.zip pattern ^\\d{5}$",
      "account.id format uuid",
      "account.score min 0.01",
      "account.score max 9.99",
      "tag.label length 8",
    ]);
  });
});

describe("readValibot", () => {
  it("reads pipes, picklists, enums and literal unions", () => {
    const src = `
import * as v from "valibot";
enum Kind { Retail = "retail", Wholesale = "wholesale" }
export const CustomerSchema = v.object({
  email: v.pipe(v.string(), v.email(), v.maxLength(120)),
  age: v.pipe(v.number(), v.integer(), v.minValue(18), v.maxValue(99)),
  tier: v.picklist(["gold", "silver"]),
  kind: v.enum(Kind),
  status: v.union([v.literal("open"), v.literal("closed")]),
  code: v.optional(v.pipe(v.string(), v.length(6), v.regex(/^[A-Z]+$/))),
  name: v.pipe(v.string(), v.nonEmpty(), v.minLength(2)),
});
`;
    expect(brief(readValibot(src, "schema.ts"))).toEqual([
      "Customer.email format email",
      "Customer.email maxLength 120",
      "Customer.age integer 1",
      "Customer.age min 18",
      "Customer.age max 99",
      "Customer.tier values gold/silver",
      "Customer.kind values retail/wholesale",
      "Customer.status values open/closed",
      "Customer.code length 6",
      "Customer.code pattern ^[A-Z]+$",
      "Customer.name minLength 1",
      "Customer.name minLength 2",
    ]);
  });
});

describe("readClassValidator", () => {
  it("reads decorators on DTO classes", () => {
    const src = `
import { IsEmail, IsInt, Min, Max, IsIn, IsEnum, Length, Matches, IsOptional, MaxLength, IsUUID } from "class-validator";
export enum Plan { Free = "free", Pro = "pro" }
export class CreateUserDto {
  @IsEmail()
  @MaxLength(120)
  email: string;

  @IsInt() @Min(18) @Max(99)
  age: number;

  @IsIn(["admin", "member"])
  role: string;

  @IsEnum(Plan)
  plan: Plan;

  @IsOptional()
  @Length(2, 50)
  name?: string;

  @Matches(/^[A-Z]{2}\\d{4}$/)
  code: string;

  @IsUUID("4") ref: string;
}
`;
    expect(brief(readClassValidator(src, "user.dto.ts"))).toEqual([
      "User.email format email",
      "User.email maxLength 120",
      "User.age integer 1",
      "User.age min 18",
      "User.age max 99",
      "User.role values admin/member",
      "User.plan values free/pro",
      "User.name minLength 2",
      "User.name maxLength 50",
      "User.code pattern ^[A-Z]{2}\\d{4}$",
      "User.ref format uuid",
    ]);
  });
});

describe("readRails", () => {
  it("reads validates, validates_*_of and enum", () => {
    const src = `
class Order < ApplicationRecord
  belongs_to :customer
  enum :status, { pending: 0, paid: 1, shipped: 2 }
  enum channel: %w[web store]
  enum :kind, { retail: "retail", wholesale: "wholesale" }

  validates :email, presence: true, format: { with: URI::MailTo::EMAIL_REGEXP }, length: { maximum: 120 }
  validates :quantity, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: 100 }
  validates :currency, inclusion: { in: %w[USD EUR LKR] }
  validates :code, length: { is: 6 },
                   format: { with: /\\A[A-Z]{3}\\d{3}\\z/ }
  validates_length_of :note, within: 2..500
  validates_numericality_of :rating, in: 1..5
  validates_inclusion_of :priority, in: ["low", "high"] # set by support
end
`;
    expect(brief(readRails(src, "app/models/order.rb"))).toEqual([
      "Order.status values 0/1/2",
      "Order.channel values 0/1",
      "Order.kind values retail/wholesale",
      "Order.email maxLength 120",
      "Order.email format email",
      "Order.quantity integer 1",
      "Order.quantity min 1",
      "Order.quantity max 100",
      "Order.currency values USD/EUR/LKR",
      "Order.code length 6",
      "Order.code pattern ^[A-Z]{3}\\d{3}$",
      "Order.note minLength 2",
      "Order.note maxLength 500",
      "Order.rating min 1",
      "Order.rating max 5",
      "Order.priority values low/high",
    ]);
  });
});

describe("scanCode and applyCodeRules with the new readers", () => {
  const schema: SchemaModel = {
    dialect: "postgres",
    source: "t.sql",
    tables: parseDDL(`
      CREATE TABLE customers (id SERIAL PRIMARY KEY, email VARCHAR(200) NOT NULL, age INT NOT NULL, tier VARCHAR(20) NOT NULL);
      CREATE TABLE orders (id SERIAL PRIMARY KEY, customer_id INT NOT NULL REFERENCES customers(id), quantity INT NOT NULL, currency CHAR(3) NOT NULL);
    `),
  };

  it("finds rules in a project folder and the generated rows keep them", () => {
    const dir = mkdtempSync(join(tmpdir(), "ghostrow-code-"));
    try {
      mkdirSync(join(dir, "src"));
      mkdirSync(join(dir, "app", "models"), { recursive: true });
      writeFileSync(join(dir, "src", "customer.ts"), `import * as v from "valibot";\nexport const CustomerSchema = v.object({ age: v.pipe(v.number(), v.minValue(21), v.maxValue(30)), tier: v.picklist(["gold", "silver"]) });\n`);
      writeFileSync(join(dir, "app", "models", "order.rb"), `class Order < ApplicationRecord\n  validates :quantity, numericality: { greater_than_or_equal_to: 5, less_than_or_equal_to: 9 }\n  validates :currency, inclusion: { in: %w[USD LKR] }\nend\n`);
      const rules = scanCode(dir);
      expect(rules.map((r) => r.source.replace(/^.*\((.*)\)$/, "$1"))).toEqual(["Rails", "Rails", "Rails", "Valibot", "Valibot", "Valibot"]);
      const plan = infer(schema);
      const applied = applyCodeRules(plan, schema, rules);
      expect(applied.unmatched).toBe(0);
      const out = generateSeed({ schema, plan, seed: 3, rows: 60 });
      expect(validate(out, plan).violations).toEqual([]);
      const customers = out.find((o) => o.table.name === "customers")!.rows;
      const orders = out.find((o) => o.table.name === "orders")!.rows;
      expect(customers.every((r) => (r.age as number) >= 21 && (r.age as number) <= 30)).toBe(true);
      expect(new Set(customers.map((r) => r.tier))).toEqual(new Set(["gold", "silver"]));
      expect(orders.every((r) => (r.quantity as number) >= 5 && (r.quantity as number) <= 9)).toBe(true);
      expect(new Set(orders.map((r) => r.currency))).toEqual(new Set(["USD", "LKR"]));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
