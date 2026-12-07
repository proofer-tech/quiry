import "server-only";
import { registerJob } from "./index";
import { dispatchSend } from "../send-data";

// quiry 센드: 예약 시각이 되면(또는 지금 보내기) 받는 사람에게 메일을 보낸다. 같은 작업이 두 번 와도 한 사람에게 두 번 나가지 않는다(cmd_send_claim)
registerJob({ kind: "send.dispatch", handle: async (job) => { await dispatchSend(String(job.send_id ?? "")); } });
