// 압축 없는(stored) zip 을 조각으로 써 내려간다. 서버 스트림(Business 내보내기)과 브라우저 조립(이어 받기)이 같이 쓴다.
// 크기와 CRC 는 파일 뒤 data descriptor 에 적어서 내용을 다 모으지 않고 흘려보낼 수 있다. 의존성 없음.
// ponytail: zip64 없음. 묶음 전체 4GB, 파일 65,535개를 넘으면 깨진다. 넘는 워크스페이스가 생기면 zip64 레코드를 더한다.
const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(b: Uint8Array, prev = 0): number {
  let c = ~prev >>> 0;
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

type Bytes = Uint8Array<ArrayBuffer>;
type Entry = { name: Bytes; crc: number; size: number; offset: number };

export function zipWriter(now = new Date()) {
  const enc = new TextEncoder();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const done: Entry[] = [];
  let offset = 0, cur: Entry | null = null;
  const out = (b: Bytes) => { offset += b.length; return b; };
  return {
    begin(path: string): Bytes {
      const name = enc.encode(path);
      cur = { name, crc: 0, size: 0, offset };
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0808, true); // 8: data descriptor, 0x800: UTF-8 이름
      h.setUint16(8, 0, true); h.setUint16(10, time, true); h.setUint16(12, date, true);
      h.setUint16(26, name.length, true);
      const b = new Uint8Array(30 + name.length); b.set(new Uint8Array(h.buffer)); b.set(name, 30);
      return out(b);
    },
    data(b: Bytes): Bytes {
      if (!cur) throw new Error("zip: begin first");
      cur.crc = crc32(b, cur.crc); cur.size += b.length;
      return out(b);
    },
    end(): Bytes {
      if (!cur) throw new Error("zip: begin first");
      const d = new DataView(new ArrayBuffer(16));
      d.setUint32(0, 0x08074b50, true); d.setUint32(4, cur.crc, true); d.setUint32(8, cur.size, true); d.setUint32(12, cur.size, true);
      done.push(cur); cur = null;
      return out(new Uint8Array(d.buffer));
    },
    finish(): Bytes {
      const parts: Bytes[] = [];
      const start = offset;
      for (const e of done) {
        const c = new DataView(new ArrayBuffer(46));
        c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0808, true);
        c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, e.crc, true); c.setUint32(20, e.size, true); c.setUint32(24, e.size, true);
        c.setUint16(28, e.name.length, true); c.setUint32(42, e.offset, true);
        parts.push(new Uint8Array(c.buffer), e.name);
      }
      const cdSize = parts.reduce((n, p) => n + p.length, 0);
      const z = new DataView(new ArrayBuffer(22));
      z.setUint32(0, 0x06054b50, true); z.setUint16(8, done.length, true); z.setUint16(10, done.length, true);
      z.setUint32(12, cdSize, true); z.setUint32(16, start, true);
      parts.push(new Uint8Array(z.buffer));
      const b = new Uint8Array(cdSize + 22);
      let i = 0; for (const p of parts) { b.set(p, i); i += p.length; }
      return out(b);
    },
  };
}

// export.json 의 메시지 첨부에 적는 zip 안 경로. 저장 경로 <ws>/<대화>/<uuid>-<이름> 의 마지막 칸을 써서 같은 이름 파일이 겹치지 않는다.
export const zipPathOf = (storagePath: string) => {
  const [, conv, file] = storagePath.split("/");
  return `attachments/${conv}/${file}`;
};
