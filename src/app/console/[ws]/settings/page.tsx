import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { audit, done, settingsCtx, str } from "@/lib/settings";

export const dynamic = "force-dynamic";

type BH = { tz: string; days: number[]; start: string; end: string };
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export default async function General({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "workspace.settings", "settings");
  const bh = ((ctx.workspace.settings as { businessHours?: BH }).businessHours ?? { tz: "Asia/Seoul", days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" }) as BH;

  async function save(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings");
    const name = str(f, "name", 80);
    const start = str(f, "start", 5), end = str(f, "end", 5), tz = str(f, "tz", 60) || "Asia/Seoul";
    const days = f.getAll("days").map(Number).filter((d) => d >= 0 && d <= 6);
    if (!name || !TIME.test(start) || !TIME.test(end) || start >= end) redirect(`/console/${ws}/settings?e=1`);
    const cur = must(await db().from("workspaces").select("settings").eq("id", c.workspace.id).single()) as { settings: Record<string, unknown> };
    const settings = { ...cur.settings, businessHours: { tz, days, start, end } };
    must(await db().from("workspaces").update({ name, settings }).eq("id", c.workspace.id).select("id").single());
    await audit(c, "workspace.settings_updated", "workspace", c.workspace.id, { name, businessHours: settings.businessHours });
    done(ws, "");
    redirect(`/console/${ws}/settings?ok=1`);
  }

  return (
    <>
      <h1>일반</h1>
      <p className="qs-desc">워크스페이스 이름과 운영 시간. 운영 시간은 위젯 안내 문구에만 쓰고, 고객은 언제든 문의할 수 있습니다.</p>
      {sp.ok && <p className="qs-msg">저장했습니다.</p>}
      {sp.e && <p className="qs-err">이름과 시간(HH:MM, 시작이 끝보다 앞)을 확인해 주세요.</p>}
      <form action={save} className="qs-card">
        <div className="qs-field">
          <label htmlFor="name">워크스페이스 이름</label>
          <input className="qs-input" id="name" name="name" defaultValue={ctx.workspace.name} required maxLength={80} />
        </div>
        <div className="qs-field">
          <span className="qs-label">운영 요일</span>
          <div className="qs-row">
            {DAYS.map((d, i) => (
              <label key={i} className="qs-check"><input type="checkbox" name="days" value={i} defaultChecked={bh.days.includes(i)} /> {d}</label>
            ))}
          </div>
        </div>
        <div className="qs-row">
          <div className="qs-field"><label htmlFor="start">시작</label><input className="qs-input" id="start" name="start" type="time" defaultValue={bh.start} /></div>
          <div className="qs-field"><label htmlFor="end">끝</label><input className="qs-input" id="end" name="end" type="time" defaultValue={bh.end} /></div>
          <div className="qs-field"><label htmlFor="tz">시간대</label><input className="qs-input" id="tz" name="tz" defaultValue={bh.tz} /></div>
        </div>
        <button className="qs-btn">저장</button>
      </form>
    </>
  );
}
