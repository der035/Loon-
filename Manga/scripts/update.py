"""Refresh domain observations only. Never execute upstream code or auto-trust new domains."""
import argparse
import concurrent.futures
import datetime
import hashlib
import json
import re
import socket
import time
import urllib.request
from pathlib import Path

from build import ROOT, manifest, collect

PATTERN = re.compile(r'(?<![\w.-])(?:[a-z0-9-]+\.)+(?:com|net|org|tw|io|co|cn|cc|fun|top|jp|to|me|app|dev|xyz|tv|site|info|us|kr|moe|club|one|online|vip|cloud|fans|pro|im|in|ru|eu|fr|de|es|gg|bz|uk|au|ai|tech|world|art|shop|live|link|work|space|mobi|ws|la|fm|so|cx|ink|sh|ac|coffee|cloudfront\.net)(?![\w.-])')


def read_file(key):
    alias, path = key.split(':', 1)
    repo = data['repos'][alias]
    if args.local:
        return (Path(args.local) / alias / path).read_bytes()
    url = f"https://raw.githubusercontent.com/{repo['repo']}/{repo['branch']}/{path}"
    with urllib.request.urlopen(url, timeout=30) as response:
        return response.read()


def observe(site):
    digest = hashlib.sha256()
    hosts = set()
    for key in site['files']:
        body = read_file(key)
        digest.update(hashlib.sha256(body).digest())
        hosts.update(PATTERN.findall(body.decode().lower().replace('%2f','/').replace('dispatchers.io','')))
    return site['name'], dict(hosts=sorted(hosts), sha256=digest.hexdigest())


def dns(host):
    for delay in (0, 1, 3, 6):
        time.sleep(delay)
        try:
            socket.getaddrinfo(host, 443)
            return None
        except socket.gaierror:
            continue
    return host


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--local', help='directory of upstream checkouts by alias')
    parser.add_argument('--bootstrap', action='store_true')
    args = parser.parse_args()
    data = manifest()
    groups = collect(data)
    path = ROOT / 'observations.json'
    old = {} if args.bootstrap else json.loads(path.read_text())
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        new = dict(pool.map(observe, data['sites']))
        if not args.local:
            targets = []
            for site in data['sites']:
                hosts = new[site['name']]['hosts']
                for rule in site['rules']:
                    host = rule.removeprefix('+')
                    if rule.startswith('+'):
                        children = [h for h in hosts if h.endswith('.'+host)]
                        if children:
                            targets.extend(children)
                            continue
                    targets.append(host)
            failed = sorted(filter(None, pool.map(dns, targets)))
            if failed:
                raise SystemExit(f'DNS failures, review before release: {failed}')
    changes = []
    for name, record in new.items():
        prior = old.get(name, {})
        if prior != record:
            a, b = set(prior.get('hosts', [])), set(record['hosts'])
            changes.append(f"- {name} 新增 {sorted(b-a)}，移除 {sorted(a-b)}" if a != b else f"- {name} 源码更新，域名未变")
    if changes and not args.bootstrap:
        log = ROOT / 'CHANGELOG.md'
        log.write_text(f'## {datetime.date.today()} 上游观察（待审核）\n\n' + '\n'.join(changes) + '\n\n' + log.read_text())
    path.write_text(json.dumps(new, ensure_ascii=False, indent=2) + '\n')
