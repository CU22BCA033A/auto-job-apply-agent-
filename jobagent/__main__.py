"""python -m jobagent [run | search | autostart | autostart-off]"""
import argparse
import logging
import logging.handlers
import socket
import threading
import webbrowser

from . import autostart, config, db


def main():
    parser = argparse.ArgumentParser(prog="jobagent")
    parser.add_argument("command", nargs="?", default="run",
                        choices=["run", "search", "autostart", "autostart-off"])
    parser.add_argument("--quiet", action="store_true", help="don't open the dashboard")
    args = parser.parse_args()
    log_file = logging.handlers.RotatingFileHandler(config.folder() / "agent.log", maxBytes=1_000_000,
                                                    backupCount=1, encoding="utf-8")
    logging.basicConfig(level=logging.INFO, handlers=[log_file],
                        format="%(asctime)s %(name)s %(levelname)s %(message)s")
    if args.command == "autostart":
        return print("The agent now starts with your computer:", autostart.on())
    if args.command == "autostart-off":
        return print("Removed:", autostart.off())

    from . import service
    db.init()
    if args.command == "search":
        last = service.Searcher().search()
        print(f"Looked at {last['seen']} jobs. {last['new']} new ones wait for you.")
        for row in last["report"]:
            print(f"  {row['source']}: {row['found']}" + (f" ({row['error']})" if row["error"] else ""))
        return

    address = f"http://127.0.0.1:{config.PORT}"
    with socket.socket() as probe:
        if probe.connect_ex(("127.0.0.1", config.PORT)) == 0:  # It is running already.
            return None if args.quiet else webbrowser.open(address)
    from .app import create_app
    searcher = service.Searcher(ask=True)
    app = create_app(searcher)
    searcher.start()
    service.Applier().start()
    if not args.quiet:
        threading.Timer(1.5, webbrowser.open, [address]).start()
    app.run("127.0.0.1", config.PORT, threaded=True)


if __name__ == "__main__":
    main()
