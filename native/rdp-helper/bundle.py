#!/usr/bin/env python3
"""Упаковка RDP-helper вместе со всеми библиотеками (macOS).

Берёт собранный helper, рекурсивно собирает все его не-системные dylib (FreeRDP, WinPR,
OpenSSL, ffmpeg и т.д.) в <dist>/libs, переписывает ссылки на @executable_path/libs/<имя>,
удаляет rpath на Homebrew, подписывает ad-hoc и проверяет:
  - ни в одном файле не осталось ссылок на /opt/homebrew, /usr/local, @rpath, @loader_path;
  - helper запускается (без аргументов печатает usage и выходит с кодом 2).
Если проверка не прошла — выход с ошибкой, и сборка .dmg не продолжится.

Запуск: bundle.py <путь к helper> <папка dist>
"""
from __future__ import annotations

import glob
import os
import shutil
import subprocess
import sys

SYSTEM_PREFIXES = ('/usr/lib/', '/System/')
BAD_MARKERS = ('/opt/homebrew', '/usr/local/', '@rpath', '@loader_path')


def run(*args: str) -> str:
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def deps_of(path: str) -> list[str]:
    """Зависимости из otool -L (без собственного id библиотеки)."""
    out = run('otool', '-L', path).splitlines()[1:]
    deps = []
    own_id = None
    if path.endswith('.dylib'):
        id_out = run('otool', '-D', path).splitlines()
        own_id = id_out[1].strip() if len(id_out) > 1 else None
    for line in out:
        line = line.strip()
        if not line:
            continue
        dep = line.split(' (compatibility')[0].strip()
        if dep == own_id:
            continue
        deps.append(dep)
    return deps


def rpaths_of(path: str) -> list[str]:
    lines = run('otool', '-l', path).splitlines()
    res = []
    for i, line in enumerate(lines):
        if line.strip() == 'cmd LC_RPATH':
            for j in range(i + 1, min(i + 4, len(lines))):
                s = lines[j].strip()
                if s.startswith('path '):
                    res.append(s[5:].split(' (offset')[0].strip())
                    break
    return res


def brew_prefix() -> str:
    try:
        return run('brew', '--prefix').strip()
    except Exception:
        return '/opt/homebrew'


def resolve(dep: str, ref_orig: str, helper_orig: str) -> str | None:
    """Найти реальный файл для зависимости dep, на которую ссылается файл с исходным путём ref_orig."""
    ref_dir = os.path.dirname(ref_orig)
    if dep.startswith('@loader_path/'):
        p = os.path.join(ref_dir, dep[len('@loader_path/'):])
        return os.path.realpath(p) if os.path.exists(p) else None
    if dep.startswith('@executable_path/'):
        p = os.path.join(os.path.dirname(helper_orig), dep[len('@executable_path/'):])
        return os.path.realpath(p) if os.path.exists(p) else None
    if dep.startswith('@rpath/'):
        rest = dep[len('@rpath/'):]
        candidates = []
        for rp in rpaths_of(ref_orig):
            rp = rp.replace('@loader_path', ref_dir).replace('@executable_path', os.path.dirname(helper_orig))
            candidates.append(os.path.join(rp, rest))
        bp = brew_prefix()
        candidates.append(os.path.join(bp, 'lib', rest))
        candidates += glob.glob(os.path.join(bp, 'opt', '*', 'lib', rest))
        for c in candidates:
            if os.path.exists(c):
                return os.path.realpath(c)
        return None
    return os.path.realpath(dep) if os.path.exists(dep) else None


def main() -> int:
    helper_src, dist = sys.argv[1], sys.argv[2]
    libs = os.path.join(dist, 'libs')
    shutil.rmtree(dist, ignore_errors=True)
    os.makedirs(libs)

    helper = os.path.join(dist, os.path.basename(helper_src))
    shutil.copy2(helper_src, helper)
    os.chmod(helper, 0o755)

    orig = {helper: os.path.realpath(helper_src)}  # файл в dist → исходный путь
    queue = [helper]
    done = set()

    def bundle_queue() -> int:
        """Разобрать очередь: скопировать зависимости в libs и переписать ссылки на них."""
        while queue:
            cur = queue.pop()
            if cur in done:
                continue
            done.add(cur)
            for dep in deps_of(cur):
                if dep.startswith(SYSTEM_PREFIXES):
                    continue
                real = resolve(dep, orig[cur], orig[helper])
                if not real:
                    print(f'ERROR: не найдена зависимость {dep} (из {orig[cur]})', file=sys.stderr)
                    return 1
                name = os.path.basename(dep)
                dest = os.path.join(libs, name)
                if not os.path.exists(dest):
                    shutil.copy2(real, dest)
                    os.chmod(dest, 0o755)
                    orig[dest] = real
                    run('install_name_tool', '-id', f'@executable_path/libs/{name}', dest)
                    queue.append(dest)
                run('install_name_tool', '-change', dep, f'@executable_path/libs/{name}', cur)
        return 0

    if bundle_queue():
        return 1

    # Модуль OpenSSL legacy (MD4 для NTLM/NLA) лежит рядом с libcrypto в ossl-modules.
    crypto = [d for d in orig if os.path.basename(d).startswith('libcrypto')]
    if not crypto:
        print('ERROR: libcrypto не найдена среди зависимостей', file=sys.stderr)
        return 1
    legacy_src = os.path.join(os.path.dirname(orig[crypto[0]]), 'ossl-modules', 'legacy.dylib')
    if not os.path.exists(legacy_src):
        print(f'ERROR: нет модуля OpenSSL legacy: {legacy_src}', file=sys.stderr)
        return 1
    mods = os.path.join(libs, 'ossl-modules')
    os.makedirs(mods)
    legacy = os.path.join(mods, 'legacy.dylib')
    shutil.copy2(legacy_src, legacy)
    os.chmod(legacy, 0o755)
    orig[legacy] = os.path.realpath(legacy_src)
    run('install_name_tool', '-id', '@executable_path/libs/ossl-modules/legacy.dylib', legacy)
    queue.append(legacy)
    if bundle_queue():
        return 1

    # Убрать rpath, ведущие наружу.
    for f in list(done):
        for rp in rpaths_of(f):
            if any(m in rp for m in ('/opt/homebrew', '/usr/local', '@loader_path', '@executable_path')):
                subprocess.run(['install_name_tool', '-delete_rpath', rp, f], capture_output=True)

    # Подпись ad-hoc (install_name_tool ломает прежнюю подпись).
    for f in sorted(done, key=lambda p: p == helper):  # helper последним
        run('codesign', '--force', '--sign', '-', '--timestamp=none', f)

    # Проверка: никаких внешних ссылок.
    bad = []
    for f in done:
        for dep in deps_of(f):
            if any(m in dep for m in BAD_MARKERS):
                bad.append(f'{os.path.relpath(f, dist)} → {dep}')
        for rp in rpaths_of(f):
            if '/opt/homebrew' in rp or '/usr/local' in rp:
                bad.append(f'{os.path.relpath(f, dist)} rpath {rp}')
    if bad:
        print('ERROR: остались внешние ссылки:\n  ' + '\n  '.join(bad), file=sys.stderr)
        return 1

    # Тестовый запуск: helper должен загрузиться со своими библиотеками.
    r = subprocess.run([helper], capture_output=True, timeout=30)
    if r.returncode != 2 or b'usage' not in r.stdout:
        print(f'ERROR: helper не запустился (код {r.returncode})\n{r.stderr.decode(errors="replace")}', file=sys.stderr)
        return 1

    # Самопроверка: со своими библиотеками и модулем legacy helper должен уметь MD4 (NTLM).
    r = subprocess.run([helper, '--selftest'], capture_output=True, timeout=30)
    if r.returncode != 0 or b'selftest ok md4' not in r.stdout:
        print(f'ERROR: самопроверка MD4 не прошла (код {r.returncode})\n{r.stdout!r}\n{r.stderr.decode(errors="replace")}', file=sys.stderr)
        return 1

    print(f'OK: helper + {len(done) - 1} библиотек в {dist}, MD4 доступен')
    for f in sorted(done):
        print('  ', os.path.relpath(f, dist), os.path.getsize(f) // 1024, 'KB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
