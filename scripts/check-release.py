#!/usr/bin/env python3
"""Validate the visible release and ensure each main push bumps its version."""
import json
import os
import re
import subprocess
from pathlib import Path

version = json.loads(Path('version.json').read_text(encoding='utf-8'))['version']
if not isinstance(version, str) or not re.fullmatch(r'\d+\.\d+\.\d+', version):
    raise SystemExit('version.json: expected numeric MAJOR.MINOR.PATCH')
html = Path('index.html').read_text(encoding='utf-8')
meta = re.search(r'<meta name="release-version" content="([^"]+)"', html)
visible = re.search(r'<strong id="releaseVersion">([^<]+)</strong>', html)
if not meta or not visible or meta.group(1) != version or visible.group(1) != version:
    raise SystemExit('Version in version.json, HTML meta and visible footer must match')
previous = os.environ.get('PREVIOUS_COMMIT', '')
if previous and not re.fullmatch(r'0+', previous):
    result = subprocess.run(['git', 'show', f'{previous}:version.json'], text=True, capture_output=True)
    if result.returncode == 0:
        old = json.loads(result.stdout)['version']
        if tuple(map(int, version.split('.'))) <= tuple(map(int, old.split('.'))):
            raise SystemExit(f'Increase release version for this deployment (previous: {old})')
    else:
        # A missing version file is allowed only for the first versioned release.
        exists = subprocess.run(['git', 'cat-file', '-e', previous], capture_output=True)
        if exists.returncode != 0:
            raise SystemExit('Cannot inspect previous deployment commit')
print(f'Release {version} validated')
