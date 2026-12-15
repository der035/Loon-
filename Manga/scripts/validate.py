"""Offline checks of provenance, artifacts, overlaps and representative requests."""
import json
from build import ROOT, manifest, render, collect


def matches(rule, host):
    return host == rule.removeprefix('+') or (rule.startswith('+') and host.endswith('.'+rule[1:]))


def validate():
    data = manifest()
    obs = json.loads((ROOT / 'observations.json').read_text())
    groups = collect(data)
    for site in data['sites']:
        for rule in site['rules']:
            if not any(matches(rule, h) for h in obs[site['name']]['hosts']):
                raise ValueError(f"missing upstream evidence: {site['name']} {rule}")
    for path, body in render(data).items():
        if (ROOT / path).read_text() != body:
            raise ValueError(f'stale artifact: {path}')
    policies = {}
    for line in (ROOT / 'Manga.plugin').read_text().split('[Rule]\n')[1].splitlines():
        kind, host, target = line.split(',')
        if kind not in ('DOMAIN', 'DOMAIN-SUFFIX') or target not in ('DIRECT', 'PROXY'):
            raise ValueError(line)
        policies[('+' if kind == 'DOMAIN-SUFFIX' else '') + host] = target
    tests = {
        'DIRECT': 'manga.bilibili.com ac.qq.com api.kkmh.com',
        'PROXY': 'api.mangadex.org uploads.mangadex.org api.copy4000.com cf.hamreus.com webtoon-phinf.pstatic.net jumpg-webapi.tokyo-cdn.com page.kakao.com m.comic.naver.com rcdn.lezhin.com api.creative-comic.tw img.comic-fuz.com keiyoushi.github.io',
        None: 'youtube.com www.youtube.com github.com raw.githubusercontent.com other.github.io api.bilibili.com www.qq.com nid.naver.com amazonaws.com cloudflare.com notmangadex.org',
    }
    for expected, urls in tests.items():
        for host in urls.split():
            result = [v for k, v in policies.items() if matches(k, host)]
            if result != ([expected] if expected else []):
                raise ValueError((host, result))
    for r, lines in groups.items():
        print(r, len(lines), sum(s['region'] == r for s in data['sites']))


if __name__ == '__main__':
    validate()
