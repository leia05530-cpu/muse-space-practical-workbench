import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const profile = sqliteTable("profile", {
  id: integer("id").primaryKey(),
  name: text("name").notNull().default(""),
  role: text("role").notNull().default(""),
  newsTopic: text("news_topic").notNull().default("科技 新闻 热点"),
  boardTopic: text("board_topic").notNull().default("论坛 热帖 讨论"),
  onboarded: integer("onboarded").notNull().default(0),
});

export const delegations = sqliteTable("delegations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  detail: text("detail").notNull().default(""),
  assignee: text("assignee").notNull().default(""),
  priority: text("priority", { enum: ["低", "普通", "高", "紧急"] }).notNull().default("普通"),
  dueDate: text("due_date").notNull().default(""),
  status: text("status", { enum: ["待处理", "进行中", "已完成"] }).notNull().default("待处理"),
  isExample: integer("is_example").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const snsLinks = sqliteTable("sns_links", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  url: text("url").notNull(),
  note: text("note").notNull().default(""),
  sort: integer("sort").notNull().default(0),
  isExample: integer("is_example").notNull().default(0),
});

export const scheduleItems = sqliteTable("schedule_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  date: text("date").notNull(),
  time: text("time").notNull().default(""),
  note: text("note").notNull().default(""),
  done: integer("done").notNull().default(0),
  isExample: integer("is_example").notNull().default(0),
});

export const bookmarks = sqliteTable("bookmarks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  url: text("url").notNull(),
  summary1: text("summary1").notNull().default(""),
  summary2: text("summary2").notNull().default(""),
  summary3: text("summary3").notNull().default(""),
  tryToday: integer("try_today").notNull().default(0),
  tried: integer("tried").notNull().default(0),
  isExample: integer("is_example").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const feedItems = sqliteTable("feed_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ["news", "board"] }).notNull(),
  title: text("title").notNull(),
  url: text("url").notNull().default(""),
  source: text("source").notNull().default(""),
  excerpt: text("excerpt").notNull().default(""),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
