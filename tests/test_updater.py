import asyncio
import subprocess

from carscan import updater


def _run(*args, cwd):
    subprocess.run(args, cwd=cwd, check=True, capture_output=True)


def test_check_sees_new_commits(tmp_path, monkeypatch):
    remote, work, pc = tmp_path / "remote.git", tmp_path / "work", tmp_path / "pc"
    _run("git", "init", "--bare", "-b", "main", str(remote), cwd=tmp_path)
    _run("git", "clone", str(remote), str(work), cwd=tmp_path)
    for k, v in (("user.email", "t@t"), ("user.name", "t")):
        _run("git", "config", k, v, cwd=work)
    (work / "a.txt").write_text("1")
    _run("git", "add", ".", cwd=work); _run("git", "commit", "-m", "первая", cwd=work); _run("git", "push", "-u", "origin", "main", cwd=work)
    _run("git", "clone", str(remote), str(pc), cwd=tmp_path)
    monkeypatch.setattr(updater, "ROOT", pc)
    assert asyncio.run(updater.check()) is None
    (work / "extension").mkdir(); (work / "extension" / "x.js").write_text("1")
    _run("git", "add", ".", cwd=work); _run("git", "commit", "-m", "Новое в расширении", cwd=work); _run("git", "push", cwd=work)
    info = asyncio.run(updater.check())
    assert info == {"subjects": ["Новое в расширении"], "extension": True}
