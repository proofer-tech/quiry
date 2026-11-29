import { redirect } from "next/navigation";

// manifest 바로가기 /c/new: 새 문의는 서비스를 먼저 골라야 하므로 서비스 서랍으로 보낸다
export default function CNew() { redirect("/c/services"); }
