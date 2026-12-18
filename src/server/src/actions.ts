import {
defineAction,
refreshData,
refreshStatus,
refreshStatusSchema,
z,
type ActionsModule,
type Ctx,
} from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const okResponse = z.object({ ok: z.literal(true) });
const idResponse = z.object({ id: z.number() });

function todayStr(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function ensureProfile(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.profile).limit(1);
  if (rows[0]) return rows[0];
  const [inserted] = await db.insert(schema.profile).values({ id: 1 }).returning();
  if (!inserted) throw new Error("初始化失败");
  await seedExamples(ctx);
  return inserted;
}

async function seedExamples(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const existing = await db.select().from(schema.delegations).limit(1);
  if (existing.length) return;
  await db.batch([
    db.insert(schema.delegations).values([
      { title: "示例：整理本周会议纪要并同步到共享文档", detail: "把三场会议的结论合并成一页，标注待跟进项。", assignee: "自己", priority: "高", dueDate: todayStr(1), status: "待处理", isExample: 1 },
      { title: "示例：给新工具做一次试用评估", detail: "记录上手成本、核心功能和是否值得长期使用。", assignee: "自己", priority: "普通", dueDate: todayStr(3), status: "进行中", isExample: 1 },
    ]),
    db.insert(schema.snsLinks).values([
      { name: "示例·微博", url: "https://weibo.com", note: "热搜与动态", sort: 1, isExample: 1 },
      { name: "示例·知乎", url: "https://www.zhihu.com", note: "问答与专栏", sort: 2, isExample: 1 },
      { name: "示例·B站", url: "https://www.bilibili.com", note: "视频与直播", sort: 3, isExample: 1 },
      { name: "示例·GitHub", url: "https://github.com", note: "代码与项目", sort: 4, isExample: 1 },
    ]),
    db.insert(schema.scheduleItems).values([
      { title: "示例：上午专注时段，处理最重要的一件委托", date: todayStr(0), time: "09:30", note: "关掉通知，只做一件事", isExample: 1 },
      { title: "示例：复盘今天的书签试用结果", date: todayStr(0), time: "21:00", note: "决定保留还是删除", isExample: 1 },
      { title: "示例：规划下周选题与日程", date: todayStr(2), time: "10:00", note: "", isExample: 1 },
    ]),
    db.insert(schema.bookmarks).values([
      {
        title: "示例书签：一个值得试用的效率工具站",
        url: "https://example.com",
        summary1: "第一行摘要：这个站是做什么的，一句话说清。",
        summary2: "第二行摘要：最值得试的功能或内容是什么。",
        summary3: "第三行摘要：适合谁、什么时候用、要注意什么。",
        tryToday: 1,
        isExample: 1,
      },
    ]),
  ]);
}

async function fetchFeed(ctx: Ctx, kind: "news" | "board", topic: string) {
  const query = kind === "news" ? `${topic} 今日` : `${topic} 热帖`;
  const res = await ctx.tool.web_search(query);
  const results = res.content.results.filter((r) => r.title && !r.is_index_page).slice(0, 10);
  if (!results.length) throw new Error("没有搜到相关内容，换个关键词试试");
  return results.map((r) => ({
    kind,
    title: r.title.slice(0, 200),
    url: r.url ?? "",
    source: r.source ?? "",
    excerpt: (r.snippet ?? "")
      .replace(/Last Updated:[^]*?Last Crawl:[^\n]*\n?/i, "")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/\d+\s*回复\s*\/\s*\d+\s*亮\s*\d+\s*浏览/g, "")
      .replace(/[#>*_`|]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 220),
  }));
}

async function refreshFeed(ctx: Ctx, kind: "news" | "board") {
  const prof = await ensureProfile(ctx);
  const topic = kind === "news" ? prof.newsTopic : prof.boardTopic;
  const db = ctx.db<typeof schema>();
  return refreshData(ctx, `feed-${kind}`, {
    label: kind === "news" ? "新闻话题" : "掲示板汇总",
    fetch: () => fetchFeed(ctx, kind, topic),
    save: async (rows) => {
      await db.batch([
        db.delete(schema.feedItems).where(eq(schema.feedItems.kind, kind)),
        db.insert(schema.feedItems).values(rows),
      ]);
    },
  });
}

export const Actions = {
  getState: defineAction({
    description: "读取工作台全部数据：资料、委托、直达入口、日程、书签、新闻与掲示板汇总及刷新状态。",
    request: z.object({}),
    response: z.object({
      profile: z.object({
        name: z.string(), role: z.string(), newsTopic: z.string(), boardTopic: z.string(), onboarded: z.boolean(),
      }),
      delegations: z.array(z.object({
        id: z.number(), title: z.string(), detail: z.string(), assignee: z.string(),
        priority: z.string(), dueDate: z.string(), status: z.string(), isExample: z.boolean(), createdAt: z.string(),
      })),
      snsLinks: z.array(z.object({
        id: z.number(), name: z.string(), url: z.string(), note: z.string(), isExample: z.boolean(),
      })),
      schedule: z.array(z.object({
        id: z.number(), title: z.string(), date: z.string(), time: z.string(), note: z.string(),
        done: z.boolean(), isExample: z.boolean(),
      })),
      bookmarks: z.array(z.object({
        id: z.number(), title: z.string(), url: z.string(),
        summary: z.array(z.string()), tryToday: z.boolean(), tried: z.boolean(), isExample: z.boolean(),
      })),
      news: z.array(z.object({ id: z.number(), title: z.string(), url: z.string(), source: z.string(), excerpt: z.string() })),
      board: z.array(z.object({ id: z.number(), title: z.string(), url: z.string(), source: z.string(), excerpt: z.string() })),
      newsStatus: refreshStatusSchema,
      boardStatus: refreshStatusSchema,
      hasExamples: z.boolean(),
    }),
    async handler(ctx) {
      const prof = await ensureProfile(ctx);
      const db = ctx.db<typeof schema>();
      const [delegations, snsLinks, schedule, bookmarks, feed] = await Promise.all([
        db.select().from(schema.delegations).orderBy(desc(schema.delegations.id)),
        db.select().from(schema.snsLinks).orderBy(asc(schema.snsLinks.sort), asc(schema.snsLinks.id)),
        db.select().from(schema.scheduleItems).orderBy(asc(schema.scheduleItems.date), asc(schema.scheduleItems.time)),
        db.select().from(schema.bookmarks).orderBy(desc(schema.bookmarks.tryToday), desc(schema.bookmarks.id)),
        db.select().from(schema.feedItems).orderBy(asc(schema.feedItems.id)),
      ]);
      const mapFeed = (kind: string) => feed.filter((f) => f.kind === kind)
        .map((f) => ({ id: f.id, title: f.title, url: f.url, source: f.source, excerpt: f.excerpt }));
      return {
        profile: {
          name: prof.name, role: prof.role, newsTopic: prof.newsTopic,
          boardTopic: prof.boardTopic, onboarded: prof.onboarded === 1,
        },
        delegations: delegations.map((d) => ({
          id: d.id, title: d.title, detail: d.detail, assignee: d.assignee, priority: d.priority,
          dueDate: d.dueDate, status: d.status, isExample: d.isExample === 1, createdAt: d.createdAt.toISOString(),
        })),
        snsLinks: snsLinks.map((s) => ({ id: s.id, name: s.name, url: s.url, note: s.note, isExample: s.isExample === 1 })),
        schedule: schedule.map((s) => ({
          id: s.id, title: s.title, date: s.date, time: s.time, note: s.note,
          done: s.done === 1, isExample: s.isExample === 1,
        })),
        bookmarks: bookmarks.map((b) => ({
          id: b.id, title: b.title, url: b.url,
          summary: [b.summary1, b.summary2, b.summary3].filter(Boolean),
          tryToday: b.tryToday === 1, tried: b.tried === 1, isExample: b.isExample === 1,
        })),
        news: mapFeed("news"),
        board: mapFeed("board"),
        newsStatus: await refreshStatus(ctx, "feed-news"),
        boardStatus: await refreshStatus(ctx, "feed-board"),
        hasExamples: [...delegations, ...snsLinks, ...schedule, ...bookmarks].some((r) => r.isExample === 1),
      };
    },
  }),

  saveProfile: defineAction({
    description: "保存使用者的称呼、身份、新闻话题与掲示板关键词，并标记已完成首次设置。",
    request: z.object({
      name: z.string().trim().max(40),
      role: z.string().trim().max(60),
      newsTopic: z.string().trim().min(1, "请填新闻话题关键词").max(80),
      boardTopic: z.string().trim().min(1, "请填掲示板关键词").max(80),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      await ensureProfile(ctx);
      const db = ctx.db<typeof schema>();
      await db.update(schema.profile).set({ ...args, onboarded: 1 }).where(eq(schema.profile.id, 1));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  clearExamples: defineAction({
    description: "一键清空全部示例数据（委托、入口、日程、书签中的示例行）。",
    request: z.object({}),
    response: okResponse,
    async handler(ctx): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db.batch([
        db.delete(schema.delegations).where(eq(schema.delegations.isExample, 1)),
        db.delete(schema.snsLinks).where(eq(schema.snsLinks.isExample, 1)),
        db.delete(schema.scheduleItems).where(eq(schema.scheduleItems.isExample, 1)),
        db.delete(schema.bookmarks).where(eq(schema.bookmarks.isExample, 1)),
      ]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  loadExamples: defineAction({
    description: "重新载入示例数据，方便预览各模块的样子。",
    request: z.object({}),
    response: okResponse,
    async handler(ctx): Promise<z.infer<typeof okResponse>> {
      await ensureProfile(ctx);
      await seedExamples(ctx);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addDelegation: defineAction({
    description: "派发一件新委托：标题、详情、派发对象、优先级与截止日期。",
    request: z.object({
      title: z.string().trim().min(1, "请填写委托内容").max(200),
      detail: z.string().trim().max(1000).default(""),
      assignee: z.string().trim().max(40).default(""),
      priority: z.enum(["低", "普通", "高", "紧急"]).default("普通"),
      dueDate: z.string().max(10).default(""),
    }),
    response: idResponse,
    async handler(ctx, args) {
      await ensureProfile(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.delegations).values(args).returning();
      if (!row) throw new Error("派发失败，请重试");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  setDelegationStatus: defineAction({
    description: "更新委托状态：待处理、进行中或已完成。",
    request: z.object({ id: z.number().int(), status: z.enum(["待处理", "进行中", "已完成"]) }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db.update(schema.delegations).set({ status: args.status }).where(eq(schema.delegations.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteDelegation: defineAction({
    description: "删除一件委托。",
    request: z.object({ id: z.number().int() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.delegations).where(eq(schema.delegations.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addSnsLink: defineAction({
    description: "添加一个 SNS / 平台直达入口（名称、网址、备注）。",
    request: z.object({
      name: z.string().trim().min(1, "请填写平台名称").max(40),
      url: z.string().trim().min(1, "请填写网址").max(500),
      note: z.string().trim().max(80).default(""),
    }),
    response: idResponse,
    async handler(ctx, args) {
      await ensureProfile(ctx);
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.snsLinks);
      const url = /^https?:\/\//i.test(args.url) ? args.url : `https://${args.url}`;
      const [row] = await db.insert(schema.snsLinks)
        .values({ name: args.name, url, note: args.note, sort: existing.length + 1 }).returning();
      if (!row) throw new Error("添加失败，请重试");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteSnsLink: defineAction({
    description: "删除一个直达入口。",
    request: z.object({ id: z.number().int() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.snsLinks).where(eq(schema.snsLinks.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addSchedule: defineAction({
    description: "添加一条日程提醒（标题、日期、时间、备注）。",
    request: z.object({
      title: z.string().trim().min(1, "请填写日程标题").max(200),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "请选择日期"),
      time: z.string().max(5).default(""),
      note: z.string().trim().max(300).default(""),
    }),
    response: idResponse,
    async handler(ctx, args) {
      await ensureProfile(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.scheduleItems).values(args).returning();
      if (!row) throw new Error("添加失败，请重试");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  toggleSchedule: defineAction({
    description: "勾选或取消一条日程的完成状态。",
    request: z.object({ id: z.number().int(), done: z.boolean() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db.update(schema.scheduleItems).set({ done: args.done ? 1 : 0 })
        .where(eq(schema.scheduleItems.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteSchedule: defineAction({
    description: "删除一条日程。",
    request: z.object({ id: z.number().int() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.scheduleItems).where(eq(schema.scheduleItems.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addBookmark: defineAction({
    description: "收藏一个书签网址，可附三行摘要，并可标记为今日试用。",
    request: z.object({
      title: z.string().trim().min(1, "请填写书签标题").max(200),
      url: z.string().trim().min(1, "请填写网址").max(500),
      summary1: z.string().trim().max(200).default(""),
      summary2: z.string().trim().max(200).default(""),
      summary3: z.string().trim().max(200).default(""),
      tryToday: z.boolean().default(false),
    }),
    response: idResponse,
    async handler(ctx, args) {
      await ensureProfile(ctx);
      const db = ctx.db<typeof schema>();
      const url = /^https?:\/\//i.test(args.url) ? args.url : `https://${args.url}`;
      const [row] = await db.insert(schema.bookmarks)
        .values({ ...args, url, tryToday: args.tryToday ? 1 : 0 }).returning();
      if (!row) throw new Error("收藏失败，请重试");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateBookmark: defineAction({
    description: "更新书签的三行摘要、今日试用与已试用标记。",
    request: z.object({
      id: z.number().int(),
      summary1: z.string().trim().max(200),
      summary2: z.string().trim().max(200),
      summary3: z.string().trim().max(200),
      tryToday: z.boolean(),
      tried: z.boolean(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const { id, tryToday, tried, ...rest } = args;
      await db.update(schema.bookmarks)
        .set({ ...rest, tryToday: tryToday ? 1 : 0, tried: tried ? 1 : 0 })
        .where(eq(schema.bookmarks.id, id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteBookmark: defineAction({
    description: "删除一个书签。",
    request: z.object({ id: z.number().int() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.bookmarks).where(eq(schema.bookmarks.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  summarizeBookmark: defineAction({
    description: "为书签网址生成三行中文摘要（结合搜索到的页面信息），结果可再手动修改。",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [bm] = await db.select().from(schema.bookmarks).where(eq(schema.bookmarks.id, args.id)).limit(1);
      if (!bm) return { ok: false, message: "找不到这个书签" };
      let context = "";
      try {
        const res = await ctx.tool.web_search(bm.url);
        context = res.content.results.slice(0, 3)
          .map((r) => `${r.title}：${(r.snippet ?? "").slice(0, 300)}`).join("\n");
      } catch { /* 搜索失败时仅凭网址与标题生成 */ }
      try {
        const out = await ctx.inference.complete(
          `为下面这个网址写三行中文摘要，每行一句、简洁实用：第一行说清这个站/页面是做什么的，第二行说最值得看或试的内容，第三行说适合谁或使用提示。不要编造搜索信息里没有的具体数字或功能；信息不足时就写通用但准确的描述。\n标题：${bm.title}\n网址：${bm.url}\n搜索到的信息：\n${context || "（无）"}`,
          { schema: z.object({ lines: z.array(z.string().max(200)).length(3) }) },
        );
        const [l1 = "", l2 = "", l3 = ""] = out.lines;
        await db.update(schema.bookmarks)
          .set({ summary1: l1, summary2: l2, summary3: l3 })
          .where(eq(schema.bookmarks.id, args.id));
        ctx.invalidateQueries();
        return { ok: true, message: "三行摘要已生成，可点编辑修改" };
      } catch {
        return { ok: false, message: "摘要生成失败，可以点编辑手动填写三行摘要" };
      }
    },
  }),

  refreshFeed: defineAction({
    description: "按已设置的话题关键词刷新新闻话题或掲示板/论坛帖子汇总摘录。",
    request: z.object({ kind: z.enum(["news", "board"]) }),
    response: z.object({ status: refreshStatusSchema }),
    async handler(ctx, args) {
      try {
        const status = await refreshFeed(ctx, args.kind);
        ctx.invalidateQueries();
        return { status };
      } catch {
        ctx.invalidateQueries();
        return { status: await refreshStatus(ctx, `feed-${args.kind}`) };
      }
    },
  }),

  refreshAll: defineAction({
    description: "同时刷新新闻话题与掲示板汇总（供每日定时刷新调用）。",
    request: z.object({}),
    response: okResponse,
    async handler(ctx): Promise<z.infer<typeof okResponse>> {
      await refreshFeed(ctx, "news").catch(() => undefined);
      await refreshFeed(ctx, "board").catch(() => undefined);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
