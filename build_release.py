"""Stamp the V3 plugin and produce the explicit manual Loon entry point."""
import argparse
from datetime import datetime
from pathlib import Path
import re
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
VERSION = (ROOT / "VERSION").read_text().strip()
VERSION_PATTERN = r"\d+\.\d+\.\d+"
JS_VERSION = rf'(?m)^  const version = "{VERSION_PATTERN}"'
DESC_PREFIX = rf"^V{VERSION_PATTERN} · \d{{4}}-\d{{2}}-\d{{2}} \d{{2}}:\d{{2}} 北京时间 \| "
SCRIPT_URL = r"(https://raw\.githubusercontent\.com/der035/Loon-/)([0-9a-f]{40})(/yt(?:-selftest)?\.js)"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--stamp", action="store_true")
    parser.add_argument("--pin")
    args = parser.parse_args()
    if not re.fullmatch(VERSION_PATTERN, VERSION):
        parser.error("Invalid VERSION")
    if args.pin and not re.fullmatch(r"[0-9a-f]{40}", args.pin):
        parser.error("Invalid script commit")
    js_path=ROOT/"yt.js"
    plugin_path=ROOT/"YouTube.plugin"
    manual_path=ROOT/"yt-selftest.js"
    js=js_path.read_text()
    config=plugin_path.read_text()
    if args.stamp:
        js, replaced=re.subn(JS_VERSION,f'  const version = "{VERSION}"',js)
        if replaced != 1:
            parser.error("Expected one JS version declaration")
        config=re.sub(r"(?m)^#!version = .*",f"#!version = {VERSION}",config)
        now=datetime.now(ZoneInfo("Asia/Shanghai")).strftime("%Y-%m-%d %H:%M")
        config=re.sub(r"(?m)^#!desc = (.*)$",lambda m:
            f"#!desc = V{VERSION} · {now} 北京时间 | "+re.sub(DESC_PREFIX,"",m[1]),config)
        js_path.write_text(js)
        manual_path.write_text(js.replace("const manualEntry = false;","const manualEntry = true;"))
    if args.pin:
        config=re.sub(SCRIPT_URL,lambda m:m[1]+args.pin+m[3],config)
    if args.stamp or args.pin:
        plugin_path.write_text(config)
    desc=next(line.removeprefix("#!desc = ") for line in config.splitlines() if line.startswith("#!desc = "))
    if (f"#!version = {VERSION}" not in config.splitlines() or not re.match(DESC_PREFIX,desc)
        or not desc.startswith(f"V{VERSION} · ")):
        parser.error("Plugin version or timestamp inconsistent")
    if (re.findall(JS_VERSION,js)!=[f'  const version = "{VERSION}"'] or
        not re.search(r"(?m)^  const manualEntry = false;$",js) or
        manual_path.read_text()!=js.replace("const manualEntry = false;","const manualEntry = true;")):
        parser.error("Runtime or generated self-test out of sync")
    urls=re.findall(SCRIPT_URL,config)
    if len(urls)!=3 or len({sha for _,sha,_ in urls})!=1 or [path for _,_,path in urls].count("/yt-selftest.js")!=1:
        parser.error("Expected immutable URLs pinned to the same commit")
    if not re.search(r'(?m)^generic then script\("[^"]+/yt-selftest\.js"',config):
        parser.error("Manual rule must run the explicit self-test entry point")
    print(f"Verified {VERSION} config, runtime, manual entry and script pin")


if __name__ == "__main__":
    main()
