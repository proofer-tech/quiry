#!/usr/bin/env python3
"""시안 스냅샷이 제 모양인지 검사한다.

    python3 design/snapshot/stamp.py --check

아무 파일도 쓰지 않는다. 맞으면 0, 어긋나면 1 을 반환한다. `--check` 는 다른 레포와
사용법을 맞추려고 받는다. 주든 안 주든 하는 일은 같다.

검사하는 것
1. boards/ 의 `*.dc.html` 과 canvas.json 의 `boards` 가 같은 목록인가
2. `order` 가 `boards` 와 같은 목록이고 겹치는 이름이 없는가
3. 보드마다 프레임(x, y, w, h)과 제목이 있는가
4. 보드와 메모의 `page` 가 `pages` 에 있는 페이지인가. 페이지가 있으면 보드마다 `page` 가 있는가
   (`pages` 가 비어 있는 예전 스냅샷은 `page` 키가 없으면 통과한다)
5. 보드와 그 CSS 가 참조하는 assets/, ds/, _blob/ 파일이 boards/ 아래에 다 있는가
6. boards/ 에 참조되지 않는 파일이 없는가
7. SOURCE.json 에 캔버스 주소, 버전, 떠 온 시각이 있는가
8. 보드가 불러 쓰는 컴포넌트(`<dc-import name="X">`)마다 boards/X.dc.html 이 있는가

스냅샷이 캔버스보다 오래됐는지는 여기서 따지지 않는다. 캔버스를 읽을 수 있는 세션만 알 수
있어서다. SOURCE.json 의 버전을 캔버스 버전과 견주는 것은 그 세션의 몫이다.
"""
import json
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
BOARDS = HERE / "boards"
SOURCE = HERE / "SOURCE.json"
sys.path.insert(0, str(HERE))
from pull import refs_of  # noqa: E402  같은 참조 규칙을 쓴다


def main():
    problems = []
    canvas_path = BOARDS / "canvas.json"
    try:
        canvas = json.loads(canvas_path.read_text())
    except (OSError, json.JSONDecodeError) as e:
        print("canvas.json 을 읽을 수 없습니다: %s" % e)
        return 1

    files = {p.name for p in BOARDS.glob("*.dc.html")}
    frames = canvas.get("boards") or {}
    order = canvas.get("order") or []
    for n in sorted(files - set(frames)):
        problems.append("canvas.json 에 프레임이 없는 보드 파일: %s" % n)
    for n in sorted(set(frames) - files):
        problems.append("파일이 없는 canvas.json 보드: %s" % n)
    for n in sorted({n for n in order if order.count(n) > 1}):
        problems.append("order 에 두 번 이상 들어간 보드: %s" % n)
    for n in sorted(set(frames) ^ set(order)):
        problems.append("boards 와 order 가 다른 이름: %s" % n)
    for n, f in sorted(frames.items()):
        miss = [k for k in ("x", "y", "w", "h") if not isinstance(f.get(k), (int, float))]
        if miss:
            problems.append("프레임 값이 빠진 보드: %s (%s)" % (n, ", ".join(miss)))
        if not f.get("title"):
            problems.append("제목이 없는 보드: %s" % n)
    page_ids = [p.get("id") for p in (canvas.get("pages") or []) if isinstance(p, dict)]
    for i in sorted({i for i in page_ids if page_ids.count(i) > 1 or not i}, key=str):
        problems.append("pages 에 id 가 없거나 겹치는 페이지: %s" % i)
    for n, f in sorted(frames.items()):
        if "page" in f and f["page"] not in page_ids:
            problems.append("pages 에 없는 페이지를 가리키는 보드: %s (%s)" % (n, f["page"]))
        elif page_ids and "page" not in f:
            problems.append("page 가 없는 보드: %s" % n)
    for k, note in sorted((canvas.get("notes") or {}).items()):
        if isinstance(note, dict) and "page" in note and note["page"] not in page_ids:
            problems.append("pages 에 없는 페이지를 가리키는 메모: %s (%s)" % (k, note["page"]))

    refs = refs_of(BOARDS, files)
    for r in sorted(refs):
        if not (BOARDS / r).is_file():
            problems.append("보드가 참조하는데 없는 파일: %s" % r)
    known = refs | files | {"canvas.json"}
    for p in sorted(BOARDS.rglob("*")):
        rel = p.relative_to(BOARDS).as_posix()
        if p.is_file() and rel not in known:
            problems.append("있으면 안 되는 파일: %s" % rel)

    for n in sorted(files):
        for name in sorted(set(re.findall(r'<dc-import\b[^>]*?\sname="([^"{}]+)"', (BOARDS / n).read_text()))):
            if name + ".dc.html" not in files:
                problems.append("불러 쓰는 컴포넌트 파일이 없음: %s 가 %s.dc.html 을 씀" % (n, name))

    try:
        source = json.loads(SOURCE.read_text())
        for k in ("canvas", "version", "pulledAt"):
            if not source.get(k):
                problems.append("SOURCE.json 에 %s 가 없습니다" % k)
    except (OSError, json.JSONDecodeError):
        problems.append("SOURCE.json 을 읽을 수 없습니다")
        source = {}

    if problems:
        print("어긋남 %d건" % len(problems))
        for p in problems:
            print("   ", p)
        return 1
    print("일치. 보드 %d개, 참조 파일 %d개, 캔버스 %s (%s)" % (len(files), len(refs), source.get("version"), source.get("pulledAt")))
    return 0


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--check"]
    if args:
        print("인자를 받지 않습니다:", " ".join(args))
        raise SystemExit(2)
    raise SystemExit(main())
