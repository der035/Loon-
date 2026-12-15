"""Generate all Loon files deterministically from the reviewed manifest."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGIONS = dict(CN='直连', Asia='香港', TW='台湾', JP='日本', KR='韩国', Global='新加坡', Source='美国')
HOST = re.compile(r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}')
SHARED = set('github.com github.io githubusercontent.com amazonaws.com cloudfront.net cloudflare.com pages.dev workers.dev googleapis.com qq.com bilibili.com naver.com kakao.com pstatic.net tokyo-cdn.com co.jp com.tw'.split())


def manifest():
    return json.loads((ROOT / 'sources.json').read_text())


def collect(data):
    groups = {r: set() for r in REGIONS}
    seen = {}
    for site in data['sites']:
        region = site['region']
        if not site['rules'] or not site['files']:
            raise ValueError(site['name'])
        for rule in site['rules']:
            suffix = rule.startswith('+')
            host = rule.removeprefix('+')
            if len(host) > 253 or not HOST.fullmatch(host) or host in SHARED:
                raise ValueError(rule)
            if suffix and any(host.endswith('.' + d) for d in SHARED) and host != 'comic.naver.com':
                raise ValueError(rule)
            for old, (wide, other) in seen.items():
                if (old == host or wide and host.endswith('.'+old)
                        or suffix and old.endswith('.'+host)):
                    if (old, wide, other) != (host, suffix, region):
                        raise ValueError(f'overlap {old}/{other} {host}/{region}')
            seen[host] = suffix, region
            groups[region].add(('DOMAIN-SUFFIX,' if suffix else 'DOMAIN,') + host)
    if not all(groups.values()):
        raise ValueError('empty region')
    return {k: sorted(v) for k, v in groups.items()}


def render(data):
    files = {}
    combined = []
    header = '#!name = AA Manga Routing{}\n#!desc = 漫画智能区域分流\n#!author = AA\n\n[Rule]\n'
    for region, rules in collect(data).items():
        files[f'rules/{region}.list'] = '\n'.join(rules) + '\n'
        policy = 'DIRECT' if region == 'CN' else 'PROXY'
        lines = [r + ',' + policy + '\n' for r in rules]
        combined.extend(lines)
        files[f'regions/{region}.plugin'] = header.format(' · ' + region) + ''.join(lines)
    files['Manga.plugin'] = header.format('') + ''.join(combined)
    return files


if __name__ == '__main__':
    for path, body in render(manifest()).items():
        (ROOT / path).parent.mkdir(exist_ok=True)
        (ROOT / path).write_text(body)
