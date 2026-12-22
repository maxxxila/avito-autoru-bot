"""Автообновление из GitHub: бот сам проверяет, есть ли новая версия, и перезапускается.

Перезапуск делает start.bat: бот выходит с кодом RESTART_CODE, start.bat делает git pull,
доставляет пакеты и запускает бота снова.
"""
from __future__ import annotations

import asyncio
import logging
import shutil
from pathlib import Path

log = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent.parent
RESTART_CODE = 42


async def _git(*args: str, timeout: float = 60) -> tuple[int, str]:
    proc = await asyncio.create_subprocess_exec(
        "git", *args, cwd=ROOT, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout)
    except asyncio.TimeoutError:
        proc.kill()
        return 1, "git не ответил вовремя"
    return proc.returncode or 0, out.decode("utf-8", "replace").strip()


def available() -> bool:
    return shutil.which("git") is not None and (ROOT / ".git").exists()


async def check() -> dict | None:
    """Есть ли новая версия. Вернёт {'subjects': [...], 'extension': bool} или None."""
    if not available():
        return None
    code, out = await _git("fetch", "--quiet", "origin")
    if code:
        log.warning("git fetch не удался: %s", out)
        return None
    code, out = await _git("rev-list", "--count", "HEAD..@{u}")
    if code or not out.strip().isdigit() or int(out) == 0:
        return None
    _, subjects = await _git("log", "--format=%s", "HEAD..@{u}")
    _, files = await _git("diff", "--name-only", "HEAD", "@{u}")
    return {
        "subjects": [s for s in subjects.splitlines() if s][:5],
        "extension": any(f.startswith("extension/") for f in files.splitlines()),
    }
