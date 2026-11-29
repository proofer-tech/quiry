"use client";
import { useState } from "react";
import { useConsoleAction } from "@/hooks/useConsoleAction";
import { t, type Locale } from "@/lib/i18n";
import { ANIMALS, COLORS, avatarView, randomName } from "@/lib/avatar";
import { browserSupabase } from "@/lib/supabase-browser";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";

type R = { ok?: true; error?: string; url?: string };
type Init = { name: string; email: string; photo: string | null; animal: string; color: string; locale: string };

export default function ProfileForm(p: {
  locale: Locale; init: Init; supabaseUrl: string; supabasePk: string;
  save: (f: FormData) => Promise<R>; upload: (f: FormData) => Promise<R>;
}) {
  const [name, setName] = useState(p.init.name);
  const [email, setEmail] = useState(p.init.email);
  const [photo, setPhoto] = useState(p.init.photo);
  const [animal, setAnimal] = useState(p.init.animal);
  const [color, setColor] = useState(p.init.color);
  const [locale, setLocale] = useState(p.init.locale);
  const [okText, setOkText] = useState<string | null>(null);
  const { pending, error, run } = useConsoleAction();
  const msg = error ? { ok: false, text: error } : okText ? { ok: true, text: okText } : null;
  const T = (key: string, vars?: Record<string, string | number>) => t(p.locale, key, vars);
  const who = { avatar_url: photo, avatar_animal: animal, avatar_color: color };
  const bg = avatarView({ avatar_color: color }).bg;

  function upload(file: File) {
    setOkText(null);
    const f = new FormData(); f.append("file", file);
    run(async () => {
      const r = await p.upload(f);
      if (r.error) throw new Error(r.error);
      setPhoto(r.url ?? null);
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setOkText(null);
    run(async () => {
      const f = new FormData();
      f.append("name", name); f.append("animal", animal); f.append("color", color); f.append("photo", photo ?? ""); f.append("locale", locale);
      const r = await p.save(f);
      if (r.error) throw new Error(r.error);
      const next = email.trim().toLowerCase();
      if (next && next !== p.init.email.toLowerCase()) {
        const { error } = await browserSupabase(p.supabaseUrl, p.supabasePk).auth.updateUser({ email: next });
        if (error) throw new Error(T("settings.profile.saveEmailFailed"));
        return setOkText(T("settings.profile.saveEmailSent", { email: next }));
      }
      setOkText(T("common.saved"));
    });
  }

  return (
    <form onSubmit={submit}>
      <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
        <div className="q-frow top"><span className="lbl">{T("settings.profile.photo")}</span>
          <div className="q-frow-ctl" style={{ flexDirection: "column", alignItems: "stretch", gap: 16 }}>
            <div className="q-frow-ctl" style={{ gap: 16 }}>
              <Avatar who={who} label={name || p.init.email} size="xl" />
              <label className="q-btn outline" style={{ cursor: "pointer" }} aria-disabled={pending}>
                {T("settings.profile.uploadPhoto")}
                <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" disabled={pending}
                  onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) upload(file); }} />
              </label>
              <span className="q-muted">{T("settings.profile.photoHint")}</span>
            </div>
            <div className="q-frow-ctl" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
              <span className="q-muted">{T("settings.profile.pickDefault")}</span>
              <div className="q-pav-pick" role="radiogroup" aria-label={T("settings.profile.defaultAvatar")}>
                {ANIMALS.map((a) => (
                  <label key={a.key} className="q-avopt" title={T(a.label)} style={{ background: bg }}>
                    <input className="sr-only" type="radio" name="avatar" value={a.key} checked={!photo && animal === a.key} onChange={() => { setAnimal(a.key); setPhoto(null); }} />
                    <img src={`/avatars/${a.key}.webp`} alt={T(a.label)} />
                  </label>
                ))}
              </div>
              <div className="q-pav-pick" role="radiogroup" aria-label={T("settings.profile.bgColor")} style={{ gap: 10, marginTop: 4 }}>
                {COLORS.map((c) => (
                  <label key={c.key} className="q-avopt sm" title={T(c.label)}>
                    <input className="sr-only" type="radio" name="bg" value={c.key} checked={color === c.key} onChange={() => setColor(c.key)} />
                    <span className="q-sw2" style={{ background: c.hex }} />
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="q-frow top"><label className="lbl" htmlFor="pname">{T("common.name")}</label>
          <div className="q-frow-ctl" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            <div className="q-frow-ctl">
              <input id="pname" className="q-input" name="name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} style={{ maxWidth: 320 }} />
              <button type="button" className="q-btn ghost" onClick={() => setName(randomName(p.locale))}><Icon name="dice" />{T("settings.profile.suggestName")}</button>
            </div>
            <span className="q-muted">{T("settings.profile.nameHint")}</span>
          </div>
        </div>
        <div className="q-frow top"><label className="lbl" htmlFor="pemail">{T("settings.notifications.kind.email")}</label>
          <div className="q-frow-ctl" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            <input id="pemail" className="q-input" type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ maxWidth: 320 }} />
            <span className="q-muted">{T("settings.profile.emailHint")}</span>
          </div>
        </div>
        <div className="q-frow top"><label className="lbl" htmlFor="plang">{T("settings.profile.language")}</label>
          <div className="q-frow-ctl" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            <select id="plang" className="q-input" name="locale" value={locale} onChange={(e) => setLocale(e.target.value)} style={{ width: 200 }}>
              <option value="ko">{T("settings.language.ko")}</option><option value="en">{T("settings.language.en")}</option>
            </select>
            <span className="q-muted">{T("settings.profile.languageHint")}</span>
          </div>
        </div>
      </section>
      <section className="q-sec">
        <h2>{T("settings.profile.previewTitle")}</h2>
        <div className="q-pv" aria-label={T("settings.profile.previewAria")}>
          <Avatar who={who} label={name} />
          <span className="who"><span className="nm">{name || T("common.name")}</span><span className="bb">{T("settings.profile.previewGreeting")}</span></span>
        </div>
      </section>
      <div className="q-actions" style={{ paddingTop: 24, borderTop: "var(--q-hair) solid var(--q-line)" }}>
        <button className="q-btn" disabled={pending}>{T("common.save")}</button>
        {msg && <span className={msg.ok ? "q-muted" : "q-err"} role={msg.ok ? "status" : "alert"}>{msg.text}</span>}
      </div>
    </form>
  );
}
