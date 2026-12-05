#!/usr/bin/env python3
"""캔버스를 떠 와 design/snapshot/boards/ 를 새로 쓴다.

    python3 design/snapshot/pull.py <캔버스 project 디렉터리> <캔버스 버전> [페이지 id]

캔버스(Claude Design 아티팩트)를 읽을 수 있는 Claude 세션이 부른다. 그 세션이 아티팩트의
`project/` 를 내려받아 디렉터리로 넘긴다.

모든 페이지의 보드를 떠 온다. 페이지 id 를 주면 그 페이지의 보드와, 그 보드가 불러 쓰는 컴포넌트만 떠 온다. EXCLUDE 의 보드(결정 기록처럼 화면이 아닌 것)는 넣지 않는다.

하는 일
1. 보드(`*.dc.html`)를 boards/ 로 복사한다
2. canvas.json 을 그 보드, 순서, 메모, 페이지만 남겨 boards/canvas.json 으로 쓴다. 보드와 메모의 `page` 키는
   그대로 둔다. 페이지마다 좌표가 따로라 이 키를 지우면 다른 페이지의 보드끼리 겹친다
3. 보드가 참조하는 assets/, ds/ 파일, 캔버스 에셋(/_blob/<id>, 받은 디렉터리의 _blob/<id>), 그 CSS 가 url() 로 참조하는 파일을 boards/ 아래 같은 경로로 복사한다
4. SOURCE.json 에 캔버스 주소, 버전, 페이지, 떠 온 시각을 적는다

boards/ 는 매번 비우고 다시 쓴다. 스냅샷은 캔버스의 사본이라 손으로 고친 내용이 남으면 안 된다.
"""
import datetime
import json
import pathlib
import re
import shutil
import sys

HERE = pathlib.Path(__file__).resolve().parent
BOARDS = HERE / "boards"
SOURCE = HERE / "SOURCE.json"
CANVAS_URL = "https://claude.ai/artifact/VGHq7g8mgWNKpc2szPSzue"
EXCLUDE = {"Decisions.dc.html", "FontWeight.dc.html"}  # 2026-11-28 결정 기록 보드. 지금 기하(quiry DS)와 다른 옛 선택지가 있어 넣지 않는다
REF = re.compile(r"""(?:assets|ds)/[^"'()\s>]+|/_blob/[0-9a-f]+""")
CSS_URL = re.compile(r"""url\(\s*["']?([^"')]+)["']?\s*\)""")


def refs_of(src, names):
    """보드와 그 CSS 가 참조하는 파일(src 기준 상대 경로)을 모은다."""
    out, todo = set(), []
    for n in names:
        todo += REF.findall((src / n).read_text())
    while todo:
        r = todo.pop().lstrip("/")  # /_blob/<id> 는 캔버스 에셋. boards/_blob/<id> 로 둔다
        if r in out:
            continue
        out.add(r)
        f = src / r
        if f.suffix == ".css" and f.is_file():
            for u in CSS_URL.findall(f.read_text()):
                if u.startswith(("data:", "http:", "https:", "#")):
                    continue
                todo.append(str(pathlib.PurePosixPath(r).parent / u))
    return out


def main(src, version, page=None):
    src = pathlib.Path(src).resolve()
    canvas = json.loads((src / "canvas.json").read_text())
    pages = canvas.get("pages") or []
    pick = (lambda f: f.get("page") == page) if page else (lambda f: True)

    boards = {n: dict(f) for n, f in canvas["boards"].items() if pick(f) and n not in EXCLUDE}
    if not boards:
        print("떠 올 보드가 없습니다")
        return 1
    # 한 페이지만 떠 와도 그 보드가 불러 쓰는 컴포넌트는 다른 페이지에서 함께 가져온다
    todo = list(boards)
    while todo:
        for name in re.findall(r'<dc-import\b[^>]*?\sname="([^"{}]+)"', (src / todo.pop()).read_text()):
            n = name + ".dc.html"
            if n not in boards and n in canvas["boards"] and n not in EXCLUDE:
                boards[n] = dict(canvas["boards"][n])
                todo.append(n)
    used = {f.get("page") for f in boards.values()}
    notes = {k: dict(v) for k, v in (canvas.get("notes") or {}).items() if isinstance(v, dict) and pick(v)}

    if BOARDS.exists():
        shutil.rmtree(BOARDS)
    BOARDS.mkdir(parents=True)
    for n in boards:
        shutil.copy2(src / n, BOARDS / n)
    refs = refs_of(src, boards)
    missing = []
    for r in sorted(refs):
        a = src / r
        if not a.is_file():
            missing.append(r)
            continue
        (BOARDS / r).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(a, BOARDS / r)

    out = {k: v for k, v in canvas.items() if k not in ("boards", "order", "notes", "noteOrder", "pages", "launch")}
    out["boards"] = boards
    out["order"] = [n for n in canvas.get("order", []) if n in boards]
    out["notes"] = notes
    out["noteOrder"] = [k for k in canvas.get("noteOrder", []) if k in notes]
    out["pages"] = [p for p in pages if not page or (isinstance(p, dict) and p.get("id") in used)]
    out["launch"] = {"view": "canvas"}
    (BOARDS / "canvas.json").write_text(json.dumps(out, ensure_ascii=False, indent=2, sort_keys=True) + "\n")

    SOURCE.write_text(json.dumps({
        "canvas": CANVAS_URL,
        "version": version,
        "page": page or "",
        "excluded": sorted(EXCLUDE),
        "pulledAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }, ensure_ascii=False, indent=2) + "\n")

    print("보드 %d개, 참조 파일 %d개를 떠 왔습니다 (캔버스 %s)" % (len(boards), len(refs) - len(missing), version))
    for r in missing:
        print("    캔버스에 없는 참조:", r)
    return 1 if missing else 0


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        print(__doc__)
        raise SystemExit(2)
    raise SystemExit(main(*sys.argv[1:]))
