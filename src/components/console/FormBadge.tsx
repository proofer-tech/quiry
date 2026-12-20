import Icon from "./Icon";

// 문의 행의 설문 뱃지. 응답이 있으면 응답 상세(form.quiry.me)로 가는 링크이고, 행 덮개 링크(q-item-hit) 위에 형제로 올라간다.
export default function FormBadge({ ws, formId, responseId, label }: { ws: string; formId: string; responseId?: string | null; label: string }) {
  if (!responseId) return <span className="q-src-form"><Icon name="form" />{label}</span>;
  return <a className="q-src-form link" href={`https://form.quiry.me/console/${ws}/f/${formId}/responses?r=${responseId}`}><Icon name="form" />{label}</a>;
}
