"""Build a single-file USB copy of the talk, replay and lessons, without a server."""
from __future__ import annotations

import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
FRONT = ROOT / 'frontend'
OUTPUT = ROOT / 'dist' / '多仓补货课堂汇报.html'
PAGES = ('index', 'lightgbm-talk', 'gnn-talk', 'models', 'lightgbm-short')
STYLES = re.compile(r'<link rel="stylesheet" href="([^"]+)">')
SCRIPTS = re.compile(r'<script defer src="([^"]+)"></script>')
LINK = re.compile(r'href="\./([\w-]+)\.html"(?: target="_blank" rel="noopener")?')
CSP = re.compile(r'<meta http-equiv="Content-Security-Policy" content="[^"]*">')
POLICY = ('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; '
          'style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data:; '
          'frame-src about:; connect-src \'none\'; base-uri \'none\'; form-action \'none\'">')


def read(path: Path) -> str:
    return path.read_text(encoding='utf-8-sig')


def inline(name: str) -> str:
    html = read(FRONT / f'{name}.html')
    html, count = CSP.subn(POLICY, html)
    if count != 1 or html.count('</body>') != 1:
        raise ValueError(f'Unexpected document structure: {name}')
    html = STYLES.sub(lambda m: '<style>' + read(FRONT / m[1]) + '</style>', html)
    # Deferred scripts must see a complete body and run in their original order.
    scripts = []
    for src in SCRIPTS.findall(html):
        code = re.sub(r'</script', r'<\\/script', read(FRONT / src), flags=re.I)
        scripts.append(f'<script>\n{code}\n</script>')
    html = SCRIPTS.sub('', html).replace('</body>', '\n'.join(scripts) + '\n</body>')

    def link(match: re.Match) -> str:
        page = match[1]
        if page not in PAGES:
            raise ValueError(f'Missing embedded page: {page}')
        return f'href="#{page}" target="_blank" rel="noopener" data-view="{page}"'

    html = LINK.sub(link, html)
    if re.search(r'<(?:link |script [^>]*src=|a\s[^>]*href="[^#])', html, re.I):
        raise ValueError(f'Unbundled reference in {name}')
    return html


def build() -> str:
    pages = {page: inline(page) for page in PAGES}
    echarts = ROOT / 'vendor' / 'echarts'
    credits = '\n'.join([read(echarts / 'NOTICE'), read(echarts / 'LICENSE'),
                         'Dingdong-Inc, FreshRetailNet-50K. Sales data aggregated for forecasting and simulation.',
                         'https://huggingface.co/datasets/Dingdong-Inc/FreshRetailNet-50K',
                         'CC BY 4.0 https://creativecommons.org/licenses/by/4.0/'])
    marker = '<!-- classroom-pages -->'
    html = inline('presentation')
    if html.count(marker) != 1:
        raise ValueError('Missing deck embed marker')
    # Escape HTML before inserting JSON in raw-text script elements (including embedded scripts).
    for key, value in [('classroom-pages', pages), ('notices', credits)]:
        data = json.dumps(value, ensure_ascii=False).replace('<', r'\u003c')
        html = html.replace(marker, f'<script type="application/json" id="{key}">{data}</script>\n{marker}')
    return html.replace(marker, '')


if __name__ == '__main__':
    result = build()
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_bytes(result.encode('utf-8'))
    print(f'{OUTPUT} ({OUTPUT.stat().st_size:,} bytes)')
