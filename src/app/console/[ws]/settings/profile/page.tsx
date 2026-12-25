import { settingsCtx } from "@/lib/settings";
import { consoleTitle } from "@/lib/console-title";
import { t } from "@/lib/i18n";
import { saveProfile, uploadAvatar, withdraw } from "./actions";
import { db, must } from "@/lib/db";
import ConfirmDialog from "@/components/console/ConfirmDialog";
import ProfileForm from "./ProfileForm";
import { chatBaseUrl } from "@/lib/base-url";

export const dynamic = "force-dynamic";

export const generateMetadata = consoleTitle("settings.nav.profile", true);

// 내 정보: 모든 멤버가 자기 것을 본다(권한 키 없음)
export default async function ProfilePage({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ e?: string; pc?: string }> }) {
  const { ws } = await params;
  const { e, pc } = await searchParams;
  const { account: a, locale } = await settingsCtx(ws, undefined, "settings/profile");
  const owned = e === "owner" ? (must(await db().from("workspaces").select("name").eq("owner_account_id", a.id)) as { name: string }[]).map((w) => w.name).join(", ") : "";
  return (
    <>
      <header className="q-head"><div><h1>{t(locale, "settings.nav.profile")}</h1></div></header>
      {pc === "1" && <div className="q-note q-pcnote" role="status"><b>{t(locale, "settings.pcNote.title")}</b>{t(locale, "settings.pcNote.body")}</div>}
      <ProfileForm
        locale={locale}
        init={{ name: a.name ?? "", email: a.email, photo: a.avatar_url, animal: a.avatar_animal ?? "otter", color: a.avatar_color ?? "sky", locale: a.locale === "en" ? "en" : "ko" }}
        supabaseUrl={process.env.SUPABASE_URL!} supabasePk={process.env.SUPABASE_PUBLISHABLE_KEY!}
        save={saveProfile.bind(null, ws)} upload={uploadAvatar.bind(null, ws)}
        generalUrl={`${chatBaseUrl()}/console/${ws}/settings`}
      />
      <section className="q-sec">
        <h2>{t(locale, "settings.privacy.withdrawTitle")}</h2>
        <span className="q-muted">{t(locale, "settings.privacy.withdrawHint")}</span>
        {e && <p className="q-flash err" role="alert">{e === "owner" ? t(locale, "settings.privacy.withdrawBlocked", { names: owned }) : e === "email" ? t(locale, "settings.privacy.nameMismatch") : t(locale, "settings.privacy.failed")}</p>}
        <div className="q-actions">
          <ConfirmDialog locale={locale} trigger={t(locale, "settings.privacy.withdrawButton")} title={t(locale, "settings.privacy.withdrawDialogTitle")} body={t(locale, "settings.privacy.withdrawDialogBody")}
            confirm={t(locale, "settings.privacy.withdrawButton")} expect={a.email} expectHint={t(locale, "settings.privacy.typeEmail", { email: a.email })} action={withdraw.bind(null, ws)} />
        </div>
      </section>
    </>
  );
}
