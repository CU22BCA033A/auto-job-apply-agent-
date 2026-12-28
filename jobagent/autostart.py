"""Starts the agent when you sign in to your computer."""
import os
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


def _file() -> Path:
    if sys.platform == "win32":
        return Path(os.environ["APPDATA"]) / "Microsoft/Windows/Start Menu/Programs/Startup/JobAgent.vbs"
    if sys.platform == "darwin":
        return Path.home() / "Library/LaunchAgents/local.jobagent.plist"
    return Path.home() / ".config/autostart/jobagent.desktop"


def on() -> Path:
    path, python = _file(), Path(sys.executable)
    path.parent.mkdir(parents=True, exist_ok=True)
    if sys.platform == "win32":
        quiet = python.with_name("pythonw.exe")  # no console window
        text = (f'Set sh = CreateObject("WScript.Shell")\r\nsh.CurrentDirectory = "{REPO}"\r\n'
                f'sh.Run """{quiet}"" -m jobagent --quiet", 0, False\r\n')
        path.write_text(text, encoding="utf-16")
    elif sys.platform == "darwin":
        import plistlib
        path.write_bytes(plistlib.dumps({
            "Label": "local.jobagent", "ProgramArguments": [str(python), "-m", "jobagent", "--quiet"],
            "WorkingDirectory": str(REPO), "RunAtLoad": True}))
    else:
        path.write_text(f'[Desktop Entry]\nType=Application\nName=Job Agent\nPath={REPO}\n'
                        f'Exec="{python}" -m jobagent --quiet\n', encoding="utf-8")
    return path


def off() -> Path:
    path = _file()
    if sys.platform == "darwin" and path.exists():
        subprocess.run(["launchctl", "unload", str(path)], check=False)
    path.unlink(missing_ok=True)
    return path
