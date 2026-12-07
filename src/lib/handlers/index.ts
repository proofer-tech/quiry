import "server-only";
import type { EventRow } from "../db";

// 이벤트 소비자 등록부. 소비자는 이벤트 종류를 보고 일을 하며, 같은 이벤트가 두 번 와도 결과가 같아야 한다(멱등).
// 지연 작업은 jobs 큐로 예약하고 jobHandlers 가 처리한다.
export type EventHandler = { name: string; on: string[] | "*"; handle: (e: EventRow) => Promise<void> };
export type JobHandler = { kind: string; handle: (job: Record<string, unknown>) => Promise<void> };

export const eventHandlers: EventHandler[] = [];
export const jobHandlers: JobHandler[] = [];

export function registerEvent(h: EventHandler) {
  eventHandlers.push(h);
}
export function registerJob(h: JobHandler) {
  jobHandlers.push(h);
}
import "./send";
