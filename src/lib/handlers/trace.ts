import "server-only";
import { registerEvent } from "./index";

// 처리 확인용 소비자: 처리된 이벤트를 로그에 남긴다(Vercel 로그에서 이벤트 흐름 확인)
registerEvent({
  name: "trace",
  on: "*",
  async handle(e) {
    console.log(`[event] #${e.id} ${e.type} ${e.aggregate_type}:${e.aggregate_id}`);
  },
});
