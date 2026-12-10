import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detect, loadSchema } from "../../src/connect/load.js";
import { parseDrizzle, parseRailsSchema, parseTypeOrm, stripJsComments, tsClasses } from "../../src/connect/orm.js";
import type { TableModel } from "../../src/connect/types.js";
import { generateSeed } from "../../src/gen/seed.js";
import { validate } from "../../src/gen/validate.js";
import { infer } from "../../src/engine/infer.js";

const tbl = (tables: TableModel[], name: string): TableModel => {
  const t = tables.find((x) => x.name === name);
  if (!t) throw new Error(`no table ${name}; have ${tables.map((x) => x.name).join(", ")}`);
  return t;
};
const col = (t: TableModel, name: string) => {
  const c = t.columns.find((x) => x.name === name);
  if (!c) throw new Error(`no column ${name} in ${t.name}; have ${t.columns.map((x) => x.name).join(", ")}`);
  return c;
};

describe("parseDrizzle", () => {
  const pg = `
import { pgTable, pgEnum, serial, varchar, integer, numeric, text, timestamp, uuid, boolean, primaryKey, unique, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const roleEnum = pgEnum("role", ["admin", "member", "viewer"]);

// The people who sign in
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: varchar("email", { length: 120 }).notNull().unique(),
  role: roleEnum("role").default("member").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    total: numeric("total", { precision: 10, scale: 2 }).notNull(),
    note: text("note"), /* free text */
    status: text("status", { enum: ["open", "paid"] }).notNull(),
    paid: boolean().default(false),
  },
  (t) => [unique("orders_user_note").on(t.userId, t.note), check("total_positive", sql\`\${t.total} >= 0\`)],
);

export const tags = pgTable("order_tags", {
  orderId: uuid("order_id").notNull().references(() => orders.id),
  tag: varchar("tag", { length: 30 }).notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.orderId, t.tag] }) }));
`;
  const tables = parseDrizzle(pg);

  it("finds every table by its SQL name", () => {
    expect(tables.map((t) => t.name)).toEqual(["users", "orders", "order_tags"]);
  });

  it("reads types, lengths, not null, unique and keys", () => {
    const u = tbl(tables, "users");
    expect(col(u, "id")).toMatchObject({ type: "integer", primaryKey: true, autoIncrement: true, nullable: false });
    expect(col(u, "email")).toMatchObject({ type: "text", maxLength: 120, nullable: false, unique: true });
    expect(col(u, "role")).toMatchObject({ type: "enum", enumValues: ["admin", "member", "viewer"] });
    expect(col(u, "created_at")).toMatchObject({ type: "datetime", nullable: true });
  });

  it("reads numeric precision, inline enums and unnamed columns", () => {
    const o = tbl(tables, "orders");
    expect(col(o, "total")).toMatchObject({ type: "decimal", precision: 10, scale: 2 });
    expect(col(o, "status")).toMatchObject({ type: "enum", enumValues: ["open", "paid"] });
    expect(col(o, "paid").type).toBe("boolean");
    expect(col(o, "id")).toMatchObject({ type: "uuid", primaryKey: true });
  });

  it("reads references, composite keys, uniques and checks", () => {
    const o = tbl(tables, "orders");
    expect(o.foreignKeys).toEqual([{ columns: ["user_id"], refTable: "users", refColumns: ["id"] }]);
    expect(o.uniques).toEqual([["user_id", "note"]]);
    expect(o.checks).toEqual(["total >= 0"]);
    const t = tbl(tables, "order_tags");
    expect(t.primaryKey).toEqual(["order_id", "tag"]);
    expect(t.foreignKeys[0]).toEqual({ columns: ["order_id"], refTable: "orders", refColumns: ["id"] });
  });

  it("reads MySQL and SQLite tables", () => {
    const my = parseDrizzle(`
      import { mysqlTable, int, varchar, mysqlEnum, serial } from "drizzle-orm/mysql-core";
      export const items = mysqlTable("items", {
        id: serial("id").primaryKey(),
        qty: int("qty").notNull(),
        size: mysqlEnum("size", ["S", "M", "L"]),
      });`);
    expect(col(tbl(my, "items"), "id")).toMatchObject({ type: "integer", intBytes: 8, autoIncrement: true });
    expect(col(tbl(my, "items"), "size").enumValues).toEqual(["S", "M", "L"]);
    const lite = parseDrizzle(`
      import { sqliteTable, integer, text } from "drizzle-orm/sqlite-core";
      export const notes = sqliteTable("notes", {
        id: integer("id", { mode: "number" }).primaryKey({ autoIncrement: true }),
        done: integer("done", { mode: "boolean" }).notNull(),
        meta: text("meta", { mode: "json" }),
      });`);
    const n = tbl(lite, "notes");
    expect(col(n, "id").autoIncrement).toBe(true);
    expect(col(n, "done").type).toBe("boolean");
    expect(col(n, "meta").type).toBe("json");
  });

  it("generates valid rows from a Drizzle schema", () => {
    const schema = { dialect: "postgres" as const, source: "schema.ts", tables };
    const plan = infer(schema);
    const out = generateSeed({ schema, plan, seed: 7, rows: 40 });
    expect(validate(out, plan).violations).toEqual([]);
  });
});

describe("parseTypeOrm", () => {
  const src = `
import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, OneToMany, ManyToMany, JoinTable, CreateDateColumn, Unique, Check, Index } from "typeorm";

export enum Role { Admin = "admin", Member = "member" }

abstract class Base {
  @PrimaryGeneratedColumn()
  id!: number;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;
}

@Entity("users")
@Unique(["email", "tenant"])
export class User extends Base {
  @Column({ length: 120 })
  email!: string;

  @Column()
  tenant!: string;

  @Column({ type: "enum", enum: Role, default: Role.Member })
  role!: Role;

  @Column({ nullable: true })
  nickname?: string;

  @OneToMany(() => BlogPost, (p) => p.author)
  posts!: BlogPost[];

  greet(): string {
    return \`hi \${this.email}\`;
  }
}

@Entity()
@Check(\`"price" >= 0\`)
export class BlogPost {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column("decimal", { precision: 8, scale: 2 })
  price!: number;

  @Index({ unique: true })
  @Column({ type: "varchar", length: 80 })
  slug!: string;

  @ManyToOne(() => User, (u) => u.posts, { nullable: false })
  @JoinColumn({ name: "author_id" })
  author!: User;

  @ManyToOne(() => User)
  editor?: User;

  @ManyToMany(() => Tag)
  @JoinTable()
  tags!: Tag[];
}

@Entity({ name: "tags" })
export class Tag {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ unique: true }) label!: string;
}
`;
  const tables = parseTypeOrm(src);

  it("names tables from @Entity or the class name in snake_case", () => {
    expect(tables.map((t) => t.name).sort()).toEqual(["blog_post", "blog_post_tags_tags", "tags", "users"]);
  });

  it("reads columns, inherited columns, enums and uniques", () => {
    const u = tbl(tables, "users");
    expect(col(u, "id")).toMatchObject({ type: "integer", primaryKey: true, autoIncrement: true });
    expect(col(u, "created_at").type).toBe("datetime");
    expect(col(u, "email")).toMatchObject({ type: "text", maxLength: 120, nullable: false });
    expect(col(u, "role")).toMatchObject({ type: "enum", enumValues: ["admin", "member"] });
    expect(col(u, "nickname").nullable).toBe(true);
    expect(u.uniques).toEqual([["email", "tenant"]]);
    expect(u.columns.map((c) => c.name)).not.toContain("posts");
  });

  it("reads relations, join columns, join tables and checks", () => {
    const p = tbl(tables, "blog_post");
    expect(col(p, "price")).toMatchObject({ type: "decimal", precision: 8, scale: 2 });
    expect(col(p, "slug").unique).toBe(true);
    expect(col(p, "author_id")).toMatchObject({ type: "integer", nullable: false });
    expect(col(p, "editorId").nullable).toBe(true);
    expect(p.foreignKeys).toEqual([
      { columns: ["author_id"], refTable: "users", refColumns: ["id"] },
      { columns: ["editorId"], refTable: "users", refColumns: ["id"] },
    ]);
    expect(p.checks).toEqual(["price >= 0"]);
    const j = tbl(tables, "blog_post_tags_tags");
    expect(j.primaryKey).toEqual(["blogPostId", "tagsId"]);
    expect(j.foreignKeys.map((f) => f.refTable)).toEqual(["blog_post", "tags"]);
  });

  it("reads decorators on classes and members without running anything", () => {
    const classes = tsClasses(src);
    expect(classes.find((c) => c.name === "User")?.decorators.map((d) => d.name)).toEqual(["Entity", "Unique"]);
    expect(classes.find((c) => c.name === "User")?.members.map((m) => m.name)).toEqual(["email", "tenant", "role", "nickname", "posts"]);
  });
});

describe("parseRailsSchema", () => {
  const src = `
# This file is auto-generated from the current state of the database.
ActiveRecord::Schema[7.1].define(version: 2024_05_01_120000) do
  enable_extension "plpgsql"
  create_enum "order_status", ["pending", "paid", "shipped"]

  create_table "users", force: :cascade do |t|
    t.string "email", null: false
    t.string "name", limit: 80
    t.integer "age"
    t.integer "visits", limit: 8, default: 0, null: false
    t.boolean "admin", default: false
    t.datetime "created_at", null: false
    t.index ["email"], name: "index_users_on_email", unique: true
    t.check_constraint "age >= 18", name: "age_adult"
  end

  create_table "orders", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.decimal "total", precision: 10, scale: 2, null: false
    t.enum "status", default: "pending", null: false, enum_type: "order_status"
    t.jsonb "meta", default: {}
    t.index ["user_id", "total"], name: "idx_orders", unique: true
  end

  create_table "settings", id: :uuid, force: :cascade do |t|
    t.text "value"
  end

  create_table "taggings", id: false, force: :cascade do |t|
    t.references "tag", null: false, foreign_key: true
    t.string "taggable_type"
  end

  add_foreign_key "orders", "users"
end
`;
  const tables = parseRailsSchema(src);

  it("reads tables with their implicit id", () => {
    expect(tables.map((t) => t.name)).toEqual(["users", "orders", "settings", "taggings"]);
    expect(col(tbl(tables, "users"), "id")).toMatchObject({ type: "integer", intBytes: 8, primaryKey: true, autoIncrement: true });
    expect(col(tbl(tables, "settings"), "id").type).toBe("uuid");
    expect(tbl(tables, "taggings").columns.some((c) => c.name === "id")).toBe(false);
  });

  it("reads types, limits, null, enums, uniques and checks", () => {
    const u = tbl(tables, "users");
    expect(col(u, "email")).toMatchObject({ type: "text", nullable: false, unique: true });
    expect(col(u, "name").maxLength).toBe(80);
    expect(col(u, "visits").intBytes).toBe(8);
    expect(u.checks).toEqual(["age >= 18"]);
    const o = tbl(tables, "orders");
    expect(col(o, "total")).toMatchObject({ type: "decimal", precision: 10, scale: 2 });
    expect(col(o, "status")).toMatchObject({ type: "enum", enumValues: ["pending", "paid", "shipped"] });
    expect(o.uniques).toEqual([["user_id", "total"]]);
  });

  it("reads add_foreign_key and t.references", () => {
    expect(tbl(tables, "orders").foreignKeys).toEqual([{ columns: ["user_id"], refTable: "users", refColumns: ["id"] }]);
    expect(tbl(tables, "taggings").foreignKeys).toEqual([{ columns: ["tag_id"], refTable: "tags", refColumns: ["id"] }]);
  });
});

describe("detect and loadSchema for the new readers", () => {
  it("detects Drizzle, TypeORM and Rails files", () => {
    expect(detect("db/schema.ts", `export const a = pgTable("a", {})`)).toBe("drizzle");
    expect(detect("user.entity.ts", `@Entity() class User {}`)).toBe("typeorm");
    expect(detect("db/schema.rb", `create_table "a" do |t|\nend`)).toBe("rails");
    expect(detect("src/app.ts", `const q = "CREATE TABLE x (id int)";`)).toBeNull();
  });

  it("loads a folder with a Drizzle schema and takes its dialect", () => {
    const dir = mkdtempSync(join(tmpdir(), "ghostrow-drizzle-"));
    try {
      mkdirSync(join(dir, "db"));
      writeFileSync(join(dir, "db", "schema.ts"), `import { mysqlTable, int, varchar } from "drizzle-orm/mysql-core";\nexport const a = mysqlTable("a", { id: int("id").primaryKey(), name: varchar("name", { length: 20 }) });\n`);
      writeFileSync(join(dir, "db", "types.d.ts"), `declare const x: number;`);
      const s = loadSchema(dir);
      expect(s.dialect).toBe("mysql");
      expect(s.tables.map((t) => t.name)).toEqual(["a"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps strings and regexes when stripping comments", () => {
    expect(stripJsComments(`const a = "http://x"; // note\nconst r = /'[a-z]/; /* c */ const b = 1;`)).toBe(`const a = "http://x"; \nconst r = /'[a-z]/;   const b = 1;`);
  });
});
