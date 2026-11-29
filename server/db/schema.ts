import {
  pgTable,
  pgEnum,
  text,
  boolean,
  integer,
  timestamp,
  primaryKey,
  unique,
} from "drizzle-orm/pg-core";
const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const time = (name: string) => timestamp(name, { withTimezone: true });
const created = () => time("created_at").notNull().defaultNow();
const updated = () => time("updated_at").notNull().defaultNow();
export const user = pgTable("user", {
  id: id(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text(),
  createdAt: created(),
  updatedAt: updated(),
});
const userRef = (name: string) =>
  text(name)
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
export const session = pgTable("session", {
  id: id(),
  userId: userRef("user_id"),
  token: text().notNull().unique(),
  expiresAt: time("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: created(),
  updatedAt: updated(),
});
export const account = pgTable(
  "account",
  {
    id: id(),
    userId: userRef("user_id"),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: time("access_token_expires_at"),
    refreshTokenExpiresAt: time("refresh_token_expires_at"),
    scope: text(),
    password: text(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [unique().on(t.providerId, t.accountId)],
);
export const verification = pgTable("verification", {
  id: id(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: time("expires_at").notNull(),
  createdAt: created(),
  updatedAt: updated(),
});
export const workspace = pgTable("workspace", {
  id: id(),
  name: text().notNull(),
  createdAt: created(),
});
export const role = pgEnum("workspace_role", ["admin", "member"]);
const workspaceRef = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspace.id);
export const membership = pgTable(
  "membership",
  {
    workspaceId: workspaceRef(),
    userId: userRef("user_id"),
    role: role().notNull(),
    createdAt: created(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    unique().on(t.userId),
  ],
);
export const skill = pgTable(
  "skill",
  {
    id: id(),
    workspaceId: workspaceRef(),
    name: text().notNull(),
    description: text().notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: created(),
  },
  (t) => [unique().on(t.workspaceId, t.name)],
);
export const skillVersion = pgTable(
  "skill_version",
  {
    id: id(),
    skillId: text("skill_id")
      .notNull()
      .references(() => skill.id),
    number: integer().notNull(),
    message: text().notNull(),
    authorUserId: text("author_user_id")
      .notNull()
      .references(() => user.id),
    authorAgent: text("author_agent"),
    createdAt: created(),
  },
  (t) => [unique().on(t.skillId, t.number)],
);
export const blob = pgTable("blob", {
  hash: text().primaryKey(),
  content: text().notNull(),
  size: integer().notNull(),
});
export const skillVersionFile = pgTable(
  "skill_version_file",
  {
    versionId: text("version_id")
      .notNull()
      .references(() => skillVersion.id),
    path: text().notNull(),
    blobHash: text("blob_hash")
      .notNull()
      .references(() => blob.hash),
  },
  (t) => [primaryKey({ columns: [t.versionId, t.path] })],
);
