import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshStatusLine, SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();
type State = ApiResponse<typeof api, "getState">;
type Delegation = State["delegations"][number];
type Bookmark = State["bookmarks"][number];

const REFRESH_TEXT = {
  refreshing: "正在刷新…",
  updated: "更新于 {time}",
  lastUpdated: "上次更新 {time}",
  failed: "刷新失败，显示的是上次内容",
  slow: "刷新较慢，稍后再看",
};

function todayStr(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const inputCls =
  "w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base text-[var(--text)] outline-none focus:border-[var(--accent)]";
const btnCls =
  "rounded-[var(--radius)] bg-[var(--accent)] px-4 py-2 font-medium text-[var(--on-accent)] disabled:opacity-50";
const ghostCls =
  "rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--text)] disabled:opacity-50";
const chipCls = "inline-block rounded-full bg-[var(--surface-alt)] px-2 py-0.5 text-xs text-[var(--dim)]";

function Section({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-end justify-between gap-3 border-b-2 border-[var(--text)] pb-2">
        <h2 className="font-serif text-xl font-bold text-[var(--text)]">{title}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

function ExampleTag() {
  return <span className="ml-2 rounded-sm bg-[var(--accent)] px-1.5 py-0.5 align-middle text-[11px] font-medium text-[var(--on-accent)]">示例</span>;
}

export function App() {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [notice, setNotice] = useState("");
  const [showSettings, setShowSettings] = useState(false);

  const data = state.data;

  // 打开时若新闻/掲示板超过 6 小时未更新，后台自动刷新一次
  const newsAsOf = data?.newsStatus.asOf;
  const boardAsOf = data?.boardStatus.asOf;
  const refreshFeed = useMutation({
    mutationFn: (kind: "news" | "board") => api.refreshFeed({ kind }),
    onError: () => {},
    onSettled: invalidate,
  });
  useEffect(() => {
    if (!data) return;
    const stale = (asOf: string | null | undefined) =>
      !asOf || Date.now() - new Date(asOf).getTime() > 6 * 3600 * 1000;
    if (stale(newsAsOf)) refreshFeed.mutate("news");
    if (stale(boardAsOf)) refreshFeed.mutate("board");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!data]);

  if (state.isPending) {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-16 text-center text-[var(--dim)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        正在打开工作台…
      </div>
    );
  }
  if (state.error || !data) {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-16 text-center">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <p className="text-[var(--text)]">工作台没打开成功。</p>
        <button type="button" className={`${btnCls} mt-4`} onClick={() => state.refetch()}>重试</button>
      </div>
    );
  }

  const now = new Date();
  const dateLine = `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日 · 星期${"日一二三四五六"[now.getDay()]}`;
  const openCount = data.delegations.filter((d) => d.status !== "已完成").length;
  const todaySchedule = data.schedule.filter((s) => s.date === todayStr() && !s.done).length;

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-5xl px-4 pb-16">
        {/* 报头 */}
        <header className="border-b-4 border-double border-[var(--text)] pb-4 pt-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm text-[var(--dim)]">{dateLine}</p>
              <h1 className="mt-1 font-serif text-3xl font-black leading-tight text-[var(--text)]">
                {data.profile.name ? `${data.profile.name}的工作台` : "实用工作台"}
              </h1>
              <p className="mt-1 text-sm text-[var(--dim)]">
                {data.profile.role ? `${data.profile.role} · ` : ""}
                未完成委托 {openCount} 件 · 今日日程 {todaySchedule} 项
              </p>
            </div>
            <div className="flex gap-2">
              {data.hasExamples && <ClearExamplesButton onDone={() => { invalidate(); setNotice("示例已清空，现在是你的工作台了。"); }} />}
              {!data.hasExamples && <LoadExamplesButton onDone={() => { invalidate(); setNotice("示例已载入，可随时一键清空。"); }} />}
              <button type="button" className={ghostCls} aria-label="工作台设置" onClick={() => setShowSettings((v) => !v)}>
                {showSettings ? "收起设置" : "设置"}
              </button>
            </div>
          </div>
          {notice && <p role="status" className="mt-3 text-sm text-[var(--accent)]">{notice}</p>}
        </header>

        {(!data.profile.onboarded || showSettings) && (
          <ProfileForm
            profile={data.profile}
            firstRun={!data.profile.onboarded}
            onDone={() => { invalidate(); setShowSettings(false); setNotice("设置已保存。"); }}
          />
        )}

        <DelegationSection delegations={data.delegations} onChange={invalidate} setNotice={setNotice} />
        <SnsSection links={data.snsLinks} onChange={invalidate} setNotice={setNotice} />

        <div className="grid gap-x-8 lg:grid-cols-2">
          <FeedSection
            title="新闻话题"
            topic={data.profile.newsTopic}
            items={data.news}
            status={data.newsStatus}
            refreshing={refreshFeed.isPending}
            onRefresh={() => refreshFeed.mutate("news")}
            emptyText="还没有新闻。点「刷新」按你的话题关键词抓取最新报道。"
          />
          <ScheduleSection items={data.schedule} onChange={invalidate} setNotice={setNotice} />
        </div>

        <BookmarkSection bookmarks={data.bookmarks} onChange={invalidate} setNotice={setNotice} />

        <FeedSection
          title="掲示板 · 论坛汇总"
          topic={data.profile.boardTopic}
          items={data.board}
          status={data.boardStatus}
          refreshing={refreshFeed.isPending}
          onRefresh={() => refreshFeed.mutate("board")}
          emptyText="还没有帖子汇总。点「刷新」按你的掲示板关键词抓取热门帖子摘录。"
        />

        <footer className="mt-12 border-t border-[var(--border)] pt-4 text-center text-xs text-[var(--dim)]">
          委托、日程、书签与入口都保存在这个工作台里，随开随用。
        </footer>
      </main>
    </div>
  );
}

function ClearExamplesButton({ onDone }: { onDone: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const clear = useMutation({ mutationFn: () => api.clearExamples({}), onSuccess: onDone });
  if (!confirming) {
    return (
      <button type="button" className={ghostCls} aria-label="清空示例" onClick={() => setConfirming(true)}>
        清空示例
      </button>
    );
  }
  return (
    <span className="flex gap-2">
      <button type="button" className={btnCls} aria-label="确认清空示例" disabled={clear.isPending} onClick={() => clear.mutate()}>
        确认清空
      </button>
      <button type="button" className={ghostCls} aria-label="取消清空示例" onClick={() => setConfirming(false)}>
        取消
      </button>
    </span>
  );
}

function LoadExamplesButton({ onDone }: { onDone: () => void }) {
  const load = useMutation({ mutationFn: () => api.loadExamples({}), onSuccess: onDone });
  return (
    <button type="button" className={ghostCls} aria-label="载入示例" disabled={load.isPending} onClick={() => load.mutate()}>
      载入示例
    </button>
  );
}

function ProfileForm({
  profile, firstRun, onDone,
}: {
  profile: State["profile"]; firstRun: boolean; onDone: () => void;
}) {
  const [name, setName] = useState(profile.name);
  const [role, setRole] = useState(profile.role);
  const [newsTopic, setNewsTopic] = useState(profile.newsTopic);
  const [boardTopic, setBoardTopic] = useState(profile.boardTopic);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => api.saveProfile({ name, role, newsTopic, boardTopic }),
    onSuccess: onDone,
    onError: (e) => setError(e instanceof Error ? e.message : "保存失败，请重试"),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!newsTopic.trim() || !boardTopic.trim()) {
      setError("新闻话题和掲示板关键词都要填，刷新时按它们抓取。");
      return;
    }
    setError("");
    save.mutate();
  };
  return (
    <form onSubmit={submit} className="mt-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
      <h2 className="font-serif text-lg font-bold text-[var(--text)]">
        {firstRun ? "先填你的资料，工作台就是你的了" : "工作台设置"}
      </h2>
      {firstRun && (
        <p className="mt-1 text-sm text-[var(--dim)]">
          页面里带「示例」标记的都是演示内容，填完资料后点右上角「清空示例」，再换成你自己的委托、入口和书签。
        </p>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-[var(--dim)]">
          你的称呼
          <input {...FIELDS.saveProfile.name} aria-label="你的称呼" className={`${inputCls} mt-1`} value={name}
            onChange={(e) => setName(e.target.value)} placeholder="如：小林" />
        </label>
        <label className="block text-sm text-[var(--dim)]">
          身份 / 在做的事
          <input {...FIELDS.saveProfile.role} aria-label="身份或在做的事" className={`${inputCls} mt-1`} value={role}
            onChange={(e) => setRole(e.target.value)} placeholder="如：独立开发者、运营、学生" />
        </label>
        <label className="block text-sm text-[var(--dim)]">
          新闻话题关键词
          <input {...FIELDS.saveProfile.newsTopic} aria-label="新闻话题关键词" className={`${inputCls} mt-1`} value={newsTopic}
            onChange={(e) => setNewsTopic(e.target.value)} placeholder="如：AI 科技 新闻" />
        </label>
        <label className="block text-sm text-[var(--dim)]">
          掲示板 / 论坛关键词
          <input {...FIELDS.saveProfile.boardTopic} aria-label="掲示板论坛关键词" className={`${inputCls} mt-1`} value={boardTopic}
            onChange={(e) => setBoardTopic(e.target.value)} placeholder="如：某论坛 热帖" />
        </label>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-[var(--accent)]">{error}</p>}
      <button type="submit" className={`${btnCls} mt-4 w-full sm:w-auto`} disabled={save.isPending}>
        {save.isPending ? "保存中…" : firstRun ? "保存，开始使用" : "保存设置"}
      </button>
    </form>
  );
}

const PRIORITIES = ["低", "普通", "高", "紧急"] as const;
const STATUSES = ["待处理", "进行中", "已完成"] as const;

function DelegationSection({
  delegations, onChange, setNotice,
}: {
  delegations: Delegation[]; onChange: () => void; setNotice: (s: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [assignee, setAssignee] = useState("");
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>("普通");
  const [dueDate, setDueDate] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<string>("全部");

  const add = useMutation({
    mutationFn: () => api.addDelegation({ title, detail, assignee, priority, dueDate }),
    onSuccess: () => {
      setTitle(""); setDetail(""); setAssignee(""); setDueDate(""); setPriority("普通");
      setNotice("委托已派发，进入下方队列。");
      onChange();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "派发失败，请重试"),
  });
  const setStatus = useMutation({
    mutationFn: (v: { id: number; status: (typeof STATUSES)[number] }) => api.setDelegationStatus(v),
    onSuccess: onChange,
  });
  const del = useMutation({ mutationFn: (id: number) => api.deleteDelegation({ id }), onSuccess: onChange });

  const shown = delegations.filter((d) => filter === "全部" || d.status === filter);

  return (
    <Section
      title="新委托派发"
      extra={
        <div className="flex gap-1" role="group" aria-label="委托状态筛选">
          {["全部", ...STATUSES].map((s) => (
            <button key={s} type="button" aria-label={`筛选${s}`} aria-pressed={filter === s}
              className={`rounded-full px-2.5 py-1 text-xs ${filter === s ? "bg-[var(--text)] text-[var(--bg)]" : "bg-[var(--surface-alt)] text-[var(--dim)]"}`}
              onClick={() => setFilter(s)}>
              {s}
            </button>
          ))}
        </div>
      }
    >
      <form
        className="rounded-[var(--radius)] border-2 border-[var(--text)] bg-[var(--surface)] p-4 shadow-[4px_4px_0_var(--border)]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) { setError("先写清委托内容，再派发。"); return; }
          setError("");
          add.mutate();
        }}
      >
        <label className="block text-sm font-medium text-[var(--text)]">
          委托内容
          <input {...FIELDS.addDelegation.title} aria-label="委托内容" className={`${inputCls} mt-1 text-lg`} value={title}
            onChange={(e) => setTitle(e.target.value)} placeholder="要办什么事？一句话写清" />
        </label>
        <label className="mt-3 block text-sm text-[var(--dim)]">
          补充说明（可选）
          <textarea {...FIELDS.addDelegation.detail} aria-label="委托补充说明" className={`${inputCls} mt-1`} rows={2} value={detail}
            onChange={(e) => setDetail(e.target.value)} placeholder="背景、交付标准、注意事项…" />
        </label>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <label className="block text-sm text-[var(--dim)]">
            派发给
            <input {...FIELDS.addDelegation.assignee} aria-label="派发对象" className={`${inputCls} mt-1`} value={assignee}
              onChange={(e) => setAssignee(e.target.value)} placeholder="自己 / 某人" />
          </label>
          <label className="block text-sm text-[var(--dim)]">
            优先级
            <select aria-label="委托优先级" className={`${inputCls} mt-1`} value={priority}
              onChange={(e) => setPriority(e.target.value as (typeof PRIORITIES)[number])}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label className="block text-sm text-[var(--dim)]">
            截止日期
            <input type="date" aria-label="委托截止日期" className={`${inputCls} mt-1`} value={dueDate}
              onChange={(e) => setDueDate(e.target.value)} />
          </label>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-[var(--accent)]">{error}</p>}
        <button type="submit" className={`${btnCls} mt-4 w-full text-lg`} disabled={add.isPending}>
          {add.isPending ? "派发中…" : "派发委托"}
        </button>
      </form>

      <ul className="mt-4 divide-y divide-[var(--border)]">
        {shown.map((d) => {
          const overdue = d.dueDate && d.dueDate < todayStr() && d.status !== "已完成";
          return (
            <li key={d.id} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <p className={`font-medium text-[var(--text)] ${d.status === "已完成" ? "line-through opacity-50" : ""}`}>
                  {d.title}{d.isExample && <ExampleTag />}
                </p>
                <button type="button" aria-label={`删除委托：${d.title}`} className="shrink-0 text-sm text-[var(--dim)]"
                  onClick={() => del.mutate(d.id)}>删除</button>
              </div>
              {d.detail && <p className="mt-1 text-sm text-[var(--dim)]">{d.detail}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className={chipCls}>{d.priority}优先级</span>
                {d.assignee && <span className={chipCls}>派给 {d.assignee}</span>}
                {d.dueDate && (
                  <span className={overdue ? "inline-block rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs text-[var(--on-accent)]" : chipCls}>
                    {overdue ? "已逾期 " : "截止 "}{d.dueDate}
                  </span>
                )}
                <span className="ml-auto flex gap-1" role="group" aria-label={`委托状态：${d.title}`}>
                  {STATUSES.map((s) => (
                    <button key={s} type="button" aria-label={`设为${s}：${d.title}`} aria-pressed={d.status === s}
                      className={`rounded-full px-2.5 py-1 text-xs ${d.status === s ? "bg-[var(--link)] text-white" : "bg-[var(--surface-alt)] text-[var(--dim)]"}`}
                      onClick={() => setStatus.mutate({ id: d.id, status: s })}>
                      {s}
                    </button>
                  ))}
                </span>
              </div>
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="py-6 text-center text-sm text-[var(--dim)]">
            {filter === "全部" ? "委托队列是空的，在上面派发第一件吧。" : `没有「${filter}」的委托。`}
          </li>
        )}
      </ul>
    </Section>
  );
}

function SnsSection({
  links, onChange, setNotice,
}: {
  links: State["snsLinks"]; onChange: () => void; setNotice: (s: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const add = useMutation({
    mutationFn: () => api.addSnsLink({ name, url, note }),
    onSuccess: () => { setName(""); setUrl(""); setNote(""); setAdding(false); setNotice("直达入口已添加。"); onChange(); },
    onError: (e) => setError(e instanceof Error ? e.message : "添加失败，请重试"),
  });
  const del = useMutation({ mutationFn: (id: number) => api.deleteSnsLink({ id }), onSuccess: onChange });

  return (
    <Section
      title="SNS / 平台直达"
      extra={
        <button type="button" className={ghostCls} aria-label="添加直达入口" onClick={() => setAdding((v) => !v)}>
          {adding ? "收起" : "＋ 添加入口"}
        </button>
      }
    >
      {adding && (
        <form
          className="mb-4 grid gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || !url.trim()) { setError("平台名称和网址都要填。"); return; }
            setError("");
            add.mutate();
          }}
        >
          <label className="block text-sm text-[var(--dim)]">
            平台名称
            <input {...FIELDS.addSnsLink.name} aria-label="平台名称" className={`${inputCls} mt-1`} value={name}
              onChange={(e) => setName(e.target.value)} placeholder="如：小红书" />
          </label>
          <label className="block text-sm text-[var(--dim)]">
            网址
            <input {...FIELDS.addSnsLink.url} aria-label="平台网址" className={`${inputCls} mt-1`} value={url}
              onChange={(e) => setUrl(e.target.value)} placeholder="如：xiaohongshu.com" inputMode="url" />
          </label>
          <label className="block text-sm text-[var(--dim)]">
            备注（可选）
            <input {...FIELDS.addSnsLink.note} aria-label="入口备注" className={`${inputCls} mt-1`} value={note}
              onChange={(e) => setNote(e.target.value)} placeholder="上去干什么" />
          </label>
          {error && <p role="alert" className="text-sm text-[var(--accent)] sm:col-span-3">{error}</p>}
          <button type="submit" aria-label="保存直达入口" className={`${btnCls} sm:col-span-3`} disabled={add.isPending}>
            {add.isPending ? "添加中…" : "添加入口"}
          </button>
        </form>
      )}
      {links.length === 0 ? (
        <p className="py-4 text-center text-sm text-[var(--dim)]">还没有直达入口，点「添加入口」把你常用的平台放进来。</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {links.map((l) => (
            <li key={l.id} className="relative rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3">
              <a href={l.url} target="_blank" rel="noreferrer" aria-label={`打开${l.name}`}
                className="block min-h-[3.5rem]">
                <span className="font-serif text-lg font-bold text-[var(--link)]">{l.name}</span>
                {l.isExample && <ExampleTag />}
                {l.note && <span className="mt-1 block text-xs text-[var(--dim)]">{l.note}</span>}
              </a>
              <button type="button" aria-label={`删除入口：${l.name}`}
                className="absolute right-1 top-1 px-2 text-sm text-[var(--dim)]" onClick={() => del.mutate(l.id)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function FeedSection({
  title, topic, items, status, refreshing, onRefresh, emptyText,
}: {
  title: string;
  topic: string;
  items: State["news"];
  status: State["newsStatus"];
  refreshing: boolean;
  onRefresh: () => void;
  emptyText: string;
}) {
  return (
    <Section
      title={title}
      extra={
        <button type="button" className={ghostCls} aria-label={`刷新${title}`} disabled={refreshing} onClick={onRefresh}>
          {refreshing ? "刷新中…" : "刷新"}
        </button>
      }
    >
      <p className="text-sm text-[var(--dim)]">
        话题：{topic}
        <RefreshStatusLine status={status} text={REFRESH_TEXT} locale="zh-CN" className="ml-2" />
      </p>
      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--dim)]">{emptyText}</p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--border)]">
          {items.map((it) => (
            <li key={it.id} className="py-3">
              {it.url ? (
                <a href={it.url} target="_blank" rel="noreferrer" className="font-medium leading-snug text-[var(--text)] underline-offset-2 hover:underline">
                  {it.title}
                </a>
              ) : (
                <p className="font-medium leading-snug text-[var(--text)]">{it.title}</p>
              )}
              {it.excerpt && <p className="mt-1 line-clamp-3 text-sm text-[var(--dim)]">{it.excerpt}</p>}
              {it.source && <p className="mt-1 text-xs text-[var(--dim)]">来源：{it.source}</p>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function ScheduleSection({
  items, onChange, setNotice,
}: {
  items: State["schedule"]; onChange: () => void; setNotice: (s: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(todayStr());
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const add = useMutation({
    mutationFn: () => api.addSchedule({ title, date, time, note }),
    onSuccess: () => { setTitle(""); setTime(""); setNote(""); setAdding(false); setNotice("日程已添加。"); onChange(); },
    onError: (e) => setError(e instanceof Error ? e.message : "添加失败，请重试"),
  });
  const toggle = useMutation({
    mutationFn: (v: { id: number; done: boolean }) => api.toggleSchedule(v),
    onSuccess: onChange,
  });
  const del = useMutation({ mutationFn: (id: number) => api.deleteSchedule({ id }), onSuccess: onChange });

  const label = (d: string) =>
    d === todayStr() ? "今天" : d === todayStr(1) ? "明天" : d === todayStr(-1) ? "昨天" : d;

  return (
    <Section
      title="日程提醒"
      extra={
        <button type="button" className={ghostCls} aria-label="添加日程" onClick={() => setAdding((v) => !v)}>
          {adding ? "收起" : "＋ 添加日程"}
        </button>
      }
    >
      {adding && (
        <form
          className="mb-4 grid gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) { setError("先写日程标题。"); return; }
            if (!date) { setError("请选择日期。"); return; }
            setError("");
            add.mutate();
          }}
        >
          <label className="block text-sm text-[var(--dim)]">
            日程标题
            <input {...FIELDS.addSchedule.title} aria-label="日程标题" className={`${inputCls} mt-1`} value={title}
              onChange={(e) => setTitle(e.target.value)} placeholder="如：和客户开会" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm text-[var(--dim)]">
              日期
              <input type="date" aria-label="日程日期" className={`${inputCls} mt-1`} value={date}
                onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="block text-sm text-[var(--dim)]">
              时间（可选）
              <input type="time" aria-label="日程时间" className={`${inputCls} mt-1`} value={time}
                onChange={(e) => setTime(e.target.value)} />
            </label>
          </div>
          <label className="block text-sm text-[var(--dim)]">
            备注（可选）
            <input {...FIELDS.addSchedule.note} aria-label="日程备注" className={`${inputCls} mt-1`} value={note}
              onChange={(e) => setNote(e.target.value)} placeholder="地点、要带的东西…" />
          </label>
          {error && <p role="alert" className="text-sm text-[var(--accent)]">{error}</p>}
          <button type="submit" aria-label="保存日程" className={btnCls} disabled={add.isPending}>
            {add.isPending ? "添加中…" : "添加日程"}
          </button>
        </form>
      )}
      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--dim)]">还没有日程，点「添加日程」记下接下来要做的事。</p>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {items.map((s) => {
            const overdue = s.date < todayStr() && !s.done;
            return (
              <li key={s.id} className="flex items-start gap-3 py-3">
                <input type="checkbox" aria-label={`完成日程：${s.title}`} checked={s.done}
                  className="mt-1 h-5 w-5 shrink-0 accent-[var(--accent)]"
                  onChange={(e) => toggle.mutate({ id: s.id, done: e.target.checked })} />
                <div className="min-w-0 flex-1">
                  <p className={`font-medium text-[var(--text)] ${s.done ? "line-through opacity-50" : ""}`}>
                    {s.title}{s.isExample && <ExampleTag />}
                  </p>
                  <p className={`mt-0.5 text-sm ${overdue ? "font-medium text-[var(--accent)]" : "text-[var(--dim)]"}`}>
                    {label(s.date)}{s.time ? ` ${s.time}` : ""}{overdue ? " · 已过期" : ""}
                    {s.note ? ` · ${s.note}` : ""}
                  </p>
                </div>
                <button type="button" aria-label={`删除日程：${s.title}`} className="shrink-0 text-sm text-[var(--dim)]"
                  onClick={() => del.mutate(s.id)}>删除</button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function BookmarkSection({
  bookmarks, onChange, setNotice,
}: {
  bookmarks: Bookmark[]; onChange: () => void; setNotice: (s: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [tryToday, setTryToday] = useState(true);
  const [error, setError] = useState("");
  const add = useMutation({
    mutationFn: () => api.addBookmark({ title, url, summary1: "", summary2: "", summary3: "", tryToday }),
    onSuccess: () => { setTitle(""); setUrl(""); setAdding(false); setNotice("书签已收藏，点「生成三行摘要」自动补摘要。"); onChange(); },
    onError: (e) => setError(e instanceof Error ? e.message : "收藏失败，请重试"),
  });

  return (
    <Section
      title="书签 · 今日试用"
      extra={
        <button type="button" className={ghostCls} aria-label="收藏书签" onClick={() => setAdding((v) => !v)}>
          {adding ? "收起" : "＋ 收藏网址"}
        </button>
      }
    >
      {adding && (
        <form
          className="mb-4 grid gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim() || !url.trim()) { setError("书签标题和网址都要填。"); return; }
            setError("");
            add.mutate();
          }}
        >
          <label className="block text-sm text-[var(--dim)]">
            书签标题
            <input {...FIELDS.addBookmark.title} aria-label="书签标题" className={`${inputCls} mt-1`} value={title}
              onChange={(e) => setTitle(e.target.value)} placeholder="这个站叫什么" />
          </label>
          <label className="block text-sm text-[var(--dim)]">
            网址
            <input {...FIELDS.addBookmark.url} aria-label="书签网址" className={`${inputCls} mt-1`} value={url}
              onChange={(e) => setUrl(e.target.value)} placeholder="如：example.com/tool" inputMode="url" />
          </label>
          <label className="flex items-center gap-2 text-sm text-[var(--text)]">
            <input type="checkbox" aria-label="标记为今日试用" checked={tryToday}
              className="h-5 w-5 accent-[var(--accent)]" onChange={(e) => setTryToday(e.target.checked)} />
            标记为今日试用
          </label>
          {error && <p role="alert" className="text-sm text-[var(--accent)] sm:col-span-2">{error}</p>}
          <button type="submit" aria-label="保存书签" className={`${btnCls} sm:col-span-2`} disabled={add.isPending}>
            {add.isPending ? "收藏中…" : "收藏书签"}
          </button>
        </form>
      )}
      {bookmarks.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--dim)]">还没有书签。把想试的工具站、文章收藏进来，配上三行摘要，今天就试一个。</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {bookmarks.map((b) => (
            <BookmarkCard key={b.id} bookmark={b} onChange={onChange} setNotice={setNotice} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function BookmarkCard({
  bookmark: b, onChange, setNotice,
}: {
  bookmark: Bookmark; onChange: () => void; setNotice: (s: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [lines, setLines] = useState<string[]>([b.summary[0] ?? "", b.summary[1] ?? "", b.summary[2] ?? ""]);
  const summarize = useMutation({
    mutationFn: () => api.summarizeBookmark({ id: b.id }),
    onSuccess: (r) => { setNotice(r.message); onChange(); },
    onError: () => setNotice("摘要生成失败，可以点编辑手动填写。"),
  });
  const update = useMutation({
    mutationFn: (v: { summary1: string; summary2: string; summary3: string; tryToday: boolean; tried: boolean }) =>
      api.updateBookmark({ id: b.id, ...v }),
    onSuccess: () => { setEditing(false); onChange(); },
  });
  const del = useMutation({ mutationFn: () => api.deleteBookmark({ id: b.id }), onSuccess: onChange });

  const saveEdit = () => {
    const [s1 = "", s2 = "", s3 = ""] = lines;
    update.mutate({ summary1: s1, summary2: s2, summary3: s3, tryToday: b.tryToday, tried: b.tried });
  };

  return (
    <li className={`rounded-[var(--radius)] border bg-[var(--surface)] p-4 ${b.tryToday && !b.tried ? "border-2 border-[var(--accent)]" : "border-[var(--border)]"}`}>
      <div className="flex items-start justify-between gap-2">
        <a href={b.url} target="_blank" rel="noreferrer" aria-label={`打开书签：${b.title}`}
          className="font-serif text-lg font-bold leading-snug text-[var(--link)]">
          {b.title}
        </a>
        {b.tryToday && !b.tried && (
          <span className="shrink-0 rounded-sm bg-[var(--accent)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--on-accent)]">今日试用</span>
        )}
        {b.tried && <span className={`${chipCls} shrink-0`}>已试用</span>}
      </div>
      {b.isExample && <p className="mt-1"><ExampleTag /></p>}
      <p className="mt-1 break-all text-xs text-[var(--dim)]">{b.url}</p>

      {editing ? (
        <div className="mt-3 grid gap-2">
          {[0, 1, 2].map((i) => (
            <label key={i} className="block text-sm text-[var(--dim)]">
              摘要第{i + 1}行
              <input aria-label={`摘要第${i + 1}行：${b.title}`} className={`${inputCls} mt-1`} value={lines[i] ?? ""}
                onChange={(e) => setLines((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))} />
            </label>
          ))}
          <div className="flex gap-2">
            <button type="button" className={btnCls} aria-label={`保存摘要：${b.title}`} disabled={update.isPending} onClick={saveEdit}>
              保存摘要
            </button>
            <button type="button" className={ghostCls} aria-label={`取消编辑：${b.title}`} onClick={() => setEditing(false)}>
              取消
            </button>
          </div>
        </div>
      ) : b.summary.length > 0 ? (
        <ol className="mt-3 space-y-1 text-sm leading-relaxed text-[var(--text)]">
          {b.summary.map((line, i) => (
            <li key={i} className="flex gap-2">
              <span className="font-serif font-bold text-[var(--accent)]">{i + 1}</span>
              <span>{line}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-sm text-[var(--dim)]">还没有摘要，生成三行或手动填写。</p>
      )}

      {!editing && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={ghostCls} aria-label={`生成三行摘要：${b.title}`}
            disabled={summarize.isPending} onClick={() => summarize.mutate()}>
            {summarize.isPending ? "生成中…" : "生成三行摘要"}
          </button>
          <button type="button" className={ghostCls} aria-label={`编辑摘要：${b.title}`}
            onClick={() => { setLines([b.summary[0] ?? "", b.summary[1] ?? "", b.summary[2] ?? ""]); setEditing(true); }}>
            编辑
          </button>
          <button type="button" className={ghostCls}
            aria-label={b.tried ? `取消已试用：${b.title}` : `标记已试用：${b.title}`}
            onClick={() => update.mutate({
              summary1: b.summary[0] ?? "", summary2: b.summary[1] ?? "", summary3: b.summary[2] ?? "",
              tryToday: b.tryToday, tried: !b.tried,
            })}>
            {b.tried ? "取消已试用" : "试过了"}
          </button>
          <button type="button" className={ghostCls}
            aria-label={b.tryToday ? `取消今日试用：${b.title}` : `设为今日试用：${b.title}`}
            onClick={() => update.mutate({
              summary1: b.summary[0] ?? "", summary2: b.summary[1] ?? "", summary3: b.summary[2] ?? "",
              tryToday: !b.tryToday, tried: b.tried,
            })}>
            {b.tryToday ? "取消今日试用" : "今日试用"}
          </button>
          <button type="button" className={ghostCls} aria-label={`删除书签：${b.title}`} onClick={() => del.mutate()}>
            删除
          </button>
        </div>
      )}
    </li>
  );
}
