"use client";
import { useState, useTransition } from "react";
import { ANIMALS, COLORS, avatarView, randomName } from "@/lib/avatar";
import { browserSupabase } from "@/lib/supabase-browser";
import Avatar from "@/components/console/Avatar";
import Icon from "@/components/console/Icon";

type R = { ok?: true; error?: string; url?: string };
type Init = { name: string; email: string; photo: string | null; animal: string; color: string; locale: string };

export default function ProfileForm(p: {
  init: Init; supabaseUrl: string; supabasePk: string;
  save: (f: FormData) => Promise<R>; upload: (f: FormData) => Promise<R>;
}) {
  const [name, setName] = useState(p.init.name);
  const [email, setEmail] = useState(p.init.email);
  const [photo, setPhoto] = useState(p.init.photo);
  const [animal, setAnimal] = useState(p.init.animal);
  const [color, setColor] = useState(p.init.color);
  const [locale, setLocale] = useState(p.init.locale);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const who = { avatar_url: photo, avatar_animal: animal, avatar_color: color };
  const bg = avatarView({ avatar_color: color }).bg;

  function upload(file: File) {
    setMsg(null);
    const f = new FormData(); f.append("file", file);
    start(async () => {
      const r = await p.upload(f);
      if (r.error) setMsg({ ok: false, text: r.error }); else setPhoto(r.url ?? null);
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    start(async () => {
      const f = new FormData();
      f.append("name", name); f.append("animal", animal); f.append("color", color); f.append("photo", photo ?? ""); f.append("locale", locale);
      const r = await p.save(f);
      if (r.error) return setMsg({ ok: false, text: r.error });
      const next = email.trim().toLowerCase();
      if (next && next !== p.init.email.toLowerCase()) {
        const { error } = await browserSupabase(p.supabaseUrl, p.supabasePk).auth.updateUser({ email: next });
        if (error) return setMsg({ ok: false, text: "이름과 사진은 저장했어요. 이메일은 바꾸지 못했어요. 주소를 확인해 주세요." });
        return setMsg({ ok: true, text: `저장했어요. ${next} 로 확인 메일을 보냈어요. 확인한 뒤부터 이메일이 바뀌어요.` });
      }
      setMsg({ ok: true, text: "저장했어요." });
    });
  }

  return (
    <form onSubmit={submit}>
      <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
        <div className="q-frow top"><span className="lbl">사진</span>
          <div className="q-frow-ctl" style={{ flexDirection: "column", alignItems: "stretch", gap: 16 }}>
            <div className="q-frow-ctl" style={{ gap: 16 }}>
              <Avatar who={who} label={name || p.init.email} size="xl" />
              <label className="q-btn outline" style={{ cursor: "pointer" }} aria-disabled={pending}>
                사진 올리기
                <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" disabled={pending}
                  onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) upload(file); }} />
              </label>
              <span className="q-muted">png, jpg, webp · 2MB 이하</span>
            </div>
            <div className="q-frow-ctl" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
              <span className="q-muted">기본 그림에서 고르기</span>
              <div className="q-pav-pick" role="radiogroup" aria-label="기본 그림">
                {ANIMALS.map((a) => (
                  <label key={a.key} className="q-avopt" title={a.name} style={{ background: bg }}>
                    <input className="sr-only" type="radio" name="avatar" value={a.key} checked={!photo && animal === a.key} onChange={() => { setAnimal(a.key); setPhoto(null); }} />
                    <img src={`/avatars/${a.key}.webp`} alt={a.name} />
                  </label>
                ))}
              </div>
              <div className="q-pav-pick" role="radiogroup" aria-label="배경색" style={{ gap: 10, marginTop: 4 }}>
                {COLORS.map((c) => (
                  <label key={c.key} className="q-avopt sm" title={c.name}>
                    <input className="sr-only" type="radio" name="bg" value={c.key} checked={color === c.key} onChange={() => setColor(c.key)} />
                    <span className="q-sw2" style={{ background: c.hex }} />
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="q-frow top"><label className="lbl" htmlFor="pname">이름</label>
          <div className="q-frow-ctl" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            <div className="q-frow-ctl">
              <input id="pname" className="q-input" name="name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} style={{ maxWidth: 320 }} />
              <button type="button" className="q-btn ghost" onClick={() => setName(randomName())}><Icon name="dice" />다른 이름 추천</button>
            </div>
            <span className="q-muted">상담할 때 고객에게 이 이름과 사진이 보여요</span>
          </div>
        </div>
        <div className="q-frow top"><label className="lbl" htmlFor="pemail">이메일</label>
          <div className="q-frow-ctl" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            <input id="pemail" className="q-input" type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ maxWidth: 320 }} />
            <span className="q-muted">로그인과 알림 메일에 써요. 바꾸면 새 주소로 확인 메일을 보내고, 확인한 뒤부터 바뀌어요</span>
          </div>
        </div>
        <div className="q-frow top"><label className="lbl" htmlFor="plang">언어</label>
          <div className="q-frow-ctl" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
            <select id="plang" className="q-input" name="locale" value={locale} onChange={(e) => setLocale(e.target.value)} style={{ width: 200 }}>
              <option value="ko">한국어</option><option value="en">English</option>
            </select>
            <span className="q-muted">콘솔 화면과 나에게 오는 알림 메일에 써요</span>
          </div>
        </div>
      </section>
      <section className="q-sec">
        <h2>고객에게 이렇게 보여요</h2>
        <div className="q-pv" aria-label="위젯 미리 보기">
          <Avatar who={who} label={name} />
          <span className="who"><span className="nm">{name || "이름"}</span><span className="bb">안녕하세요, 무엇을 도와드릴까요?</span></span>
        </div>
      </section>
      <div className="q-actions" style={{ paddingTop: 24, borderTop: "var(--q-hair) solid var(--q-line)" }}>
        <button className="q-btn" disabled={pending}>저장</button>
        {msg && <span className={msg.ok ? "q-muted" : "q-err"} role={msg.ok ? "status" : "alert"}>{msg.text}</span>}
      </div>
    </form>
  );
}
