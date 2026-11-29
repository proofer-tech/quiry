import { notFound } from "next/navigation";

// /w/<ws> 처럼 위젯 주소가 아닌 경로는 w/not-found.tsx 가 위젯 화면으로 그린다
export default function WidgetRest() { notFound(); }
