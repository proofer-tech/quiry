import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import { saveProfile, uploadAvatar } from "./actions";
import ProfileForm from "./ProfileForm";

export const dynamic = "force-dynamic";

// 내 정보: 모든 멤버가 자기 것을 본다(권한 키 없음)
export default async function ProfilePage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const { account: a, locale } = await settingsCtx(ws, undefined, "settings/profile");
  return (
    <>
      <header className="q-head"><div><h1>{t(locale, "settings.nav.profile")}</h1></div></header>
      <ProfileForm
        locale={locale}
        init={{ name: a.name ?? "", email: a.email, photo: a.avatar_url, animal: a.avatar_animal ?? "otter", color: a.avatar_color ?? "sky", locale: a.locale === "en" ? "en" : "ko" }}
        supabaseUrl={process.env.SUPABASE_URL!} supabasePk={process.env.SUPABASE_PUBLISHABLE_KEY!}
        save={saveProfile.bind(null, ws)} upload={uploadAvatar.bind(null, ws)}
      />
    </>
  );
}
