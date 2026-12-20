"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import { isUtm, normTarget, normValue, parseJson, parseQuery, REQUIRED, RESERVED, toJson, toQuery, validate, withRequired, isRequired, QLK, type Pair, type PairError } from "@/lib/link-utm";
import { trackEvent } from "@/components/track";
import { createLinkAction, updateLinkAction } from "./actions";
import { copyText, toast } from "./ToastHost";
import { errText, JsonView, jsonKeyLines, QueryView } from "./utm-view";
import PartnerBadge from "@/components/PartnerBadge";
import LkIcon from "./LkIcon";

// 새 링크, 링크 고치기 창(시안 LinkCreate, LinkUtmFields, LinkCreateQuery, LinkCreateRaw).
// 짧은 주소, 복사, QR 은 저장한 뒤에만 보인다(시안 메모 n-link): 이 창에는 없고, 만들기를 누르면 상세로 가서 짧은 주소를 복사한다.
// quiry 이동 화면(3초)은 기본으로 켜져 있고 Business 만 링크마다 끌 수 있다(판정 src/lib/brand.ts skipScreenOf). Free 는 켜진 채로 잠근다.
// 키·값은 표, 쿼리, JSON 세 방식이 서로 바로 바뀌고 같은 규칙(link-utm.ts validate)으로 검사한다. 어기면 그 줄을 표시하고 만들기를 막는다.

type Row = { k: string; v: string; custom: boolean };
type Mode = "table" | "query" | "json";
export type EditorLink = { id: string; name: string; target_url: string; params: Pair[]; skip_screen: boolean };

const KEY_RE = /^[A-Za-z0-9_.\-[\]]{1,64}$/;
// 워크스페이스에 쓴 값이 적을 때 채우는 흔한 값
const COMMON: Record<string, string[]> = {
  utm_source: ["linkedin", "instagram", "naver", "kakao", "newsletter", "google", "facebook"],
  utm_medium: ["social", "email", "cpc", "display", "qr", "referral"],
};

const toRows = (pairs: Pair[], table: boolean): Row[] =>
  (table ? withRequired(pairs) : pairs).map(([k, v]) => ({ k, v, custom: !isUtm(k) }));
const pairsOf = (rows: Row[]): Pair[] => rows.map((r) => [r.k.trim(), normValue(r.k.trim(), r.v)]);

export default function LinkEditor({ locale: L, ws, link, partner, suggestions, prefill, onClose, onDirty }: {
  locale: Locale; ws: string; link?: EditorLink; prefill?: string; partner: boolean; suggestions: Record<string, string[]>; onClose: () => void; onDirty?: (d: boolean) => void;
}) {
  const router = useRouter();
  // 랜딩에서 넘어온 주소(prefill): ? 뒤 키·값은 표로 옮기고 주소에서는 뗀다. 필수 UTM 은 다른 새 링크와 같이 비어 있다
  const pre = useMemo(() => (prefill && !link ? normTarget(prefill) : null), [prefill, link]);
  const [target, setTarget] = useState(link?.target_url ?? pre?.url ?? "");
  const [name, setName] = useState(link?.name ?? "");
  const [skip, setSkip] = useState(link?.skip_screen === true);
  const [rows, setRows] = useState<Row[]>(() => toRows(link?.params ?? pre?.pairs.map(([k, v]) => [k, normValue(k, v)] as Pair) ?? [], true));
  const [mode, setMode] = useState<Mode>("table");
  const [text, setText] = useState("");
  const [jsonErr, setJsonErr] = useState<{ error: string; line: number } | null>(null);
  const [focus, setFocus] = useState(-1);
  const [menu, setMenu] = useState(false);
  const [menuMax, setMenuMax] = useState<number | undefined>(undefined);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [server, setServer] = useState<{ code: string; errors?: PairError[] } | null>(null);
  const valueRefs = useRef<(HTMLInputElement | null)[]>([]);
  const focusNext = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const pairs = useMemo(() => pairsOf(rows), [rows]);
  const errs = useMemo(() => validate(pairs, mode === "table" ? rows.map((r) => r.custom) : []), [pairs, rows, mode]);
  const tgt = normTarget(target);
  const nameOk = !!name.trim();
  const blocked = errs.length > 0 || !!jsonErr;

  // 고치는 중(저장 전 바뀐 내용)인지 상세 화면에 알린다(그동안 복사와 QR 을 숨긴다)
  const skipChanged = partner && skip !== (link?.skip_screen === true);
  const dirty = !!link && (name !== link.name || (tgt?.url ?? target) !== link.target_url || JSON.stringify(pairs) !== JSON.stringify(link.params) || skipChanged);
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty?.(false), [onDirty]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key !== "Escape") return; if (menu) setMenu(false); else onClose(); };
    const down = (e: PointerEvent) => { if (menu && menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("keydown", esc);
    document.addEventListener("pointerdown", down);
    return () => { document.removeEventListener("keydown", esc); document.removeEventListener("pointerdown", down); };
  }, [menu, onClose]);
  useEffect(() => {
    if (focusNext.current !== null) { valueRefs.current[focusNext.current]?.focus(); focusNext.current = null; }
  });

  // 방식 바꾸기: 지금 키·값을 새 방식의 글로 옮긴다(JSON 문법 오류 중이면 마지막으로 읽힌 키·값을 쓴다)
  const switchMode = (m: Mode) => {
    if (m === mode) return;
    setJsonErr(null); setMenu(false);
    if (m === "table") setRows(toRows(pairs, true));
    else { setRows(toRows(pairs, false)); setText(m === "query" ? toQuery(pairs) : toJson(pairs)); }
    setMode(m);
  };
  const onText = (s: string) => {
    setText(s);
    if (mode === "query") { setRows(toRows(parseQuery(s), false)); return; }
    const r = parseJson(s);
    if ("error" in r) { setJsonErr(r); return; }
    setJsonErr(null); setRows(toRows(r.pairs, false));
  };

  // 줄일 주소에 ? 뒤 키·값이 붙어 있으면 표로 옮기고 주소에서는 뗀다
  const onTargetBlur = () => {
    const n = normTarget(target);
    if (!n || !n.pairs.length) return;
    const next = [...rows];
    for (const [k, v] of n.pairs) {
      const i = next.findIndex((r) => r.k === k);
      if (i < 0) next.push({ k, v: normValue(k, v), custom: !isUtm(k) });
      else if (!next[i].v) next[i] = { ...next[i], v: normValue(k, v) };
    }
    setRows(next); setTarget(n.url);
    if (mode !== "table") setText(mode === "query" ? toQuery(pairsOf(next)) : toJson(pairsOf(next)));
  };

  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setValue = (i: number, v: string) => setRow(i, { v: isUtm(rows[i].k.trim()) ? v.toLowerCase() : v });
  const addKey = (k: string, isCustom: boolean) => {
    focusNext.current = rows.length;
    setRows((rs) => [...rs, { k, v: "", custom: isCustom }]);
    setMenu(false); setCustom("");
  };
  const cKey = custom.trim();
  const cBad = /^utm_/i.test(cKey) || cKey.toLowerCase() === QLK;
  const cDup = rows.some((r) => r.k.trim() === cKey);
  const cInvalid = !!cKey && !cBad && !KEY_RE.test(cKey);
  const cOk = !!cKey && !cBad && !cDup && !cInvalid;

  const sugFor = (k: string) => {
    if (!isUtm(k)) return [];
    const own = suggestions[k] ?? [];
    return [...new Set([...own, ...(own.length < 5 ? COMMON[k] ?? [] : [])])].slice(0, 5);
  };

  // 오류 자리: 표는 그 줄, 쿼리는 그 조각, JSON 은 그 줄
  const keyLines = mode === "json" ? jsonKeyLines(text) : null;
  const badIdx = new Set(errs.map((e) => e.index).filter((i) => i >= 0));
  const badLines = new Set<number>(jsonErr ? [jsonErr.line] : errs.map((e) => (e.index >= 0 ? keyLines?.get(pairs[e.index]?.[0] ?? "") ?? 0 : 0)).filter(Boolean));
  const shown = server?.errors?.[0] ?? errs.find((e) => e.code !== "empty") ?? errs[0];
  const onlyEmpty = mode === "table" && errs.length > 0 && errs.every((e) => e.code === "empty");
  const errMsg = (() => {
    if (jsonErr) return t(L, "link.console.err.line", { line: jsonErr.line, msg: t(L, jsonErr.error === "not_object" ? "link.console.err.jsonObject" : "link.console.err.json") });
    if (!shown) return null;
    if (onlyEmpty && !tried) return null;
    const msg = errText(L, shown);
    if (mode === "json" && shown.index >= 0) { const line = keyLines?.get(pairs[shown.index]?.[0] ?? ""); if (line) return t(L, "link.console.err.line", { line, msg }); }
    if (mode === "query" && shown.index >= 0) return t(L, "link.console.err.pair", { n: shown.index + 1, msg });
    return msg;
  })();

  const submit = async () => {
    setTried(true); setServer(null);
    if (!tgt || !nameOk || blocked || busy) return;
    setBusy(true);
    // 이동 화면은 바꿨을 때만 보낸다(Business 에서 내려간 링크의 저장값을 건드리지 않는다)
    const input = { name: name.trim(), target_url: tgt.url, params: pairs, ...(skipChanged ? { skip_screen: skip } : {}) };
    const r = link ? await updateLinkAction(ws, link.id, input) : await createLinkAction(ws, input);
    setBusy(false);
    if (!r.ok) { setServer({ code: r.code, errors: r.errors }); if (r.code === "fail" || r.code === "auth") toast(t(L, "link.console.toast.fail")); if (r.code === "plan") toast(t(L, "link.console.err.plan")); return; }
    if (link) { onDirty?.(false); onClose(); router.refresh(); toast(t(L, "link.console.toast.saved")); return; }
    if (pre) trackEvent({ name: "link_onboard", step: "create" });
    const copied = await copyText(r.short);
    onClose();
    router.push(`/console/${ws}/links/${r.id}`);
    toast(t(L, copied ? "link.console.toast.created" : "link.console.toast.createdNoCopy"));
  };

  const targetBad = (tried && !tgt) || server?.code === "target";
  const nameBad = (tried && !nameOk) || server?.code === "name";
  const q = toQuery(pairs.filter(([k]) => k));

  return (
    <>
      <div className="lk-scrim" onClick={onClose} />
      <div className={`lk-modal${menu ? " menu-open" : ""}`} role="dialog" aria-modal="true" aria-labelledby="lk-ed-title">
        <div className="lk-mh"><h2 id="lk-ed-title">{t(L, link ? "link.console.editor.editTitle" : "link.console.editor.newTitle")}</h2>
          <button type="button" className="lk-ib" aria-label={t(L, "link.console.editor.close")} onClick={onClose}><LkIcon name="x" /></button></div>
        <div className="lk-mb">
          <div className="lk-fld"><label htmlFor="lk-u">{t(L, "link.console.editor.target")}</label>
            <input id="lk-u" className="lk-input" value={target} placeholder={t(L, "link.console.editor.targetPh")} inputMode="url" autoComplete="off" autoFocus={!link && !pre}
              aria-invalid={targetBad || undefined} onChange={(e) => setTarget(e.target.value)} onBlur={onTargetBlur} />
            {targetBad ? <p className="lk-ferr"><LkIcon name="alert" />{t(L, "link.console.err.target")}</p>
              : pre && target === pre.url && <p className="lk-hint">{t(L, "link.console.editor.fromLanding")}</p>}</div>
          <div className="lk-fld"><label htmlFor="lk-n">{t(L, "link.console.editor.name")}</label>
            <input id="lk-n" className="lk-input" value={name} maxLength={200} placeholder={t(L, "link.console.editor.namePh")} autoComplete="off" autoFocus={!!pre}
              aria-invalid={nameBad || undefined} onChange={(e) => setName(e.target.value)} />
            {nameBad && <p className="lk-ferr"><LkIcon name="alert" />{t(L, "link.console.err.name")}</p>}</div>
          <div className="lk-fld"><span className="lb lk-utmh">{t(L, "link.console.editor.utm")}
            <span className="lk-seg2" role="group" aria-label={t(L, "link.console.editor.mode")}>
              {(["table", "query", "json"] as Mode[]).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => switchMode(m)}>{t(L, `link.console.editor.mode.${m}`)}</button>)}
            </span></span>
            {mode === "table" ? (
              <div className="lk-kvt">
                {rows.map((r, i) => {
                  const req = isRequired(r.k) && i < REQUIRED.length;
                  const rowErr = errs.find((e) => e.index === i);
                  const keyErr = rowErr && rowErr.code !== "empty" && rowErr.code !== "too_long";
                  const sug = focus === i ? sugFor(r.k.trim()) : [];
                  return (
                    <div className="lk-kvr" key={i}>
                      {r.custom
                        ? <input className="lk-kk cus" value={r.k} aria-label={t(L, "link.console.editor.key")} aria-invalid={keyErr || undefined} spellCheck={false} autoComplete="off" onChange={(e) => setRow(i, { k: e.target.value })} />
                        : <span className="lk-kk rsv">{r.k}{req && <span className="req">{t(L, "link.console.editor.required")}</span>}</span>}
                      <input ref={(el) => { valueRefs.current[i] = el; }} className="lk-input sm" value={r.v} aria-label={t(L, "link.console.editor.valueOf", { key: r.k })} autoComplete="off" spellCheck={false}
                        aria-invalid={(rowErr && !keyErr && (rowErr.code !== "empty" || tried)) || undefined}
                        onChange={(e) => setValue(i, e.target.value)} onFocus={() => setFocus(i)} onBlur={() => setFocus((f) => (f === i ? -1 : f))} />
                      {req
                        ? <span className="lock" title={t(L, "link.console.editor.lock")} aria-label={t(L, "link.console.editor.lock")} role="img"><LkIcon name="lock" /></span>
                        : <button type="button" className="rm" aria-label={t(L, "link.console.editor.remove", { key: r.k || t(L, "link.console.editor.key") })} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}><LkIcon name="x" /></button>}
                      {sug.length > 0 && (
                        <div className="lk-sug" aria-label={t(L, "link.console.editor.suggest")}>
                          {sug.map((s) => <button key={s} type="button" tabIndex={-1} className={s === r.v ? "on" : undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => setValue(i, s)}>{s}</button>)}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="lk-kvadd" ref={menuRef}>
                  <button type="button" className="lk-btn xs ghost" aria-haspopup="menu" aria-expanded={menu} onClick={(e) => { setMenuMax(Math.max(240, window.innerHeight - e.currentTarget.getBoundingClientRect().bottom - 24)); setMenu((o) => !o); }}><LkIcon name="plus" />{t(L, "link.console.editor.addKey")}</button>
                  {menu && (
                    <div className="lk-kvmenu" role="menu" aria-label={t(L, "link.console.editor.addKey")} style={{ maxHeight: menuMax }}>
                      <h4>{t(L, "link.console.editor.menu.reserved")}</h4>
                      {RESERVED.map((k) => {
                        const added = rows.some((r) => r.k.trim() === k);
                        return (
                          <button key={k} type="button" className="mi" role="menuitem" disabled={added} aria-disabled={added || undefined} onClick={() => addKey(k, false)}>
                            <code>{k}</code><span className="st">{added ? t(L, "link.console.editor.menu.added") : ""}</span><small>{t(L, `link.console.editor.desc.${k}`)}</small>
                          </button>
                        );
                      })}
                      <h4>{t(L, "link.console.editor.menu.custom")}</h4>
                      <div className="cus2">
                        <input className="lk-input sm" value={custom} placeholder={t(L, "link.console.editor.menu.customPh")} aria-label={t(L, "link.console.editor.menu.customLabel")} autoComplete="off" spellCheck={false}
                          aria-invalid={(!!cKey && !cOk) || undefined} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (cOk) addKey(cKey, true); } }} />
                        <button type="button" className="lk-btn xs" disabled={!cOk} onClick={() => addKey(cKey, true)}>{t(L, "link.console.editor.menu.add")}</button>
                      </div>
                      <p className={`warn${cBad || cDup || cInvalid ? " bad" : ""}`} role={cBad || cDup || cInvalid ? "alert" : undefined}>
                        {t(L, cDup && !cBad ? "link.console.editor.menu.dup" : cInvalid ? "link.console.editor.menu.badKey" : "link.console.editor.menu.warn")}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className={`lk-raw${mode === "query" ? " q" : ""}${errMsg && !onlyEmpty ? " bad" : ""}`}>
                <pre aria-hidden="true">{mode === "query" ? <QueryView text={text} bad={badIdx} /> : <JsonView text={text} badLines={badLines} />}</pre>
                <textarea value={text} spellCheck={false} autoCapitalize="off" autoComplete="off" rows={1} aria-label={t(L, mode === "query" ? "link.console.editor.queryLabel" : "link.console.editor.jsonLabel")}
                  aria-invalid={!!errMsg || undefined} aria-describedby={errMsg ? "lk-raw-err" : undefined} onChange={(e) => onText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Tab" && mode === "json" && !e.shiftKey) { e.preventDefault(); const el = e.currentTarget, s = el.selectionStart; onText(text.slice(0, s) + "  " + text.slice(el.selectionEnd)); requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2)); } }} />
              </div>
            )}
            {errMsg ? <p className="lk-ferr" id="lk-raw-err" role="alert"><LkIcon name="alert" />{errMsg}</p>
              : onlyEmpty ? <p className="lk-hint">{t(L, "link.console.editor.fillRequired")}</p> : null}
          </div>
          <div className={`lk-fld lk-screen${partner ? "" : " locked"}`}>
            <label className="lk-sw">
              <input type="checkbox" role="switch" className="lk-sr" checked={partner ? !skip : true} disabled={!partner} onChange={(e) => setSkip(!e.target.checked)} />
              <span className={`lk-tg${partner && skip ? " off" : ""}`} aria-hidden="true" />
              <span className="lb">{t(L, "link.console.editor.screen")}</span>{!partner && <PartnerBadge label={t(L, "link.console.editor.screenChip")} />}
            </label>
            <p className="lk-hint">{t(L, partner ? "link.console.editor.screenDescPartner" : "link.console.editor.screenDescFree")}</p>
            {server?.code === "plan" && <p className="lk-ferr" role="alert"><LkIcon name="alert" />{t(L, "link.console.err.plan")}</p>}
          </div>
          <p className="lk-final">{t(L, "link.console.editor.final")} <b>{tgt?.url ?? (target.trim() || "https://…")}</b>{q && <i>?{q}</i>}<i>{q ? "&" : "?"}qlk=…</i></p>
        </div>
        <div className="lk-mf">
          <button type="button" className="lk-btn ghost" onClick={onClose}>{t(L, "link.console.editor.cancel")}</button>
          <button type="button" className="lk-btn" disabled={blocked || busy} onClick={submit}>{t(L, link ? "link.console.editor.save" : "link.console.editor.create")}</button>
        </div>
      </div>
    </>
  );
}
