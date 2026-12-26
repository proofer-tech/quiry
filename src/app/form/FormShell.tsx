import "@/styles/q-base.css";
import "./form.css";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";

// quiry 설문(form.quiry.me) 빈 자리 화면 공통 틀. 실제 화면은 다른 티켓이 채운다.
export default function FormShell({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="qf">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <div className="qf-card">
        <span className="qf-chip">quiry 설문</span>
        <h1>{title}</h1>
        {children}
        <a className="qf-link" href="https://quiry.me">quiry.me 로 가기</a>
      </div>
    </main>
  );
}
