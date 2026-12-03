#!/usr/bin/python3
import argparse
import contextlib
import getpass
import json
import shutil
import socket
import struct
import subprocess
import sys

adb = shutil.which("adb") or "/opt/homebrew/bin/adb"


@contextlib.contextmanager
def channel():
    if subprocess.check_output([adb, "-d", "shell", "getprop", "ro.product.model"], text=True).strip() != "rk3562_15_inch":
        raise RuntimeError("Connect the authorized Skylight over USB.")
    port = subprocess.check_output([adb, "-d", "forward", "tcp:0", "localabstract:household.skylight.board.setup"], text=True).strip()
    try:
        yield int(port)
    finally:
        subprocess.run([adb, "-d", "forward", "--remove", "tcp:" + port], stdout=subprocess.DEVNULL)


def send(port, action, **fields):
    data = json.dumps(dict(action=action, **fields)).encode()
    with socket.create_connection(("127.0.0.1", port), 5) as sock:
        sock.settimeout(110)
        sock.sendall(struct.pack(">I", len(data)) + data)
        with sock.makefile("rb") as reply:
            result = json.load(reply)
    if not result.get("ok"):
        raise RuntimeError(result.get("error", "The host could not complete the request."))
    return result


def connect_cta(port, feed):
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        raise RuntimeError("Open this setup tool in a local Terminal window.")
    state = send(port, "status")
    if not state["paired"]:
        raise RuntimeError("The Skylight must be on its paired home Wi-Fi.")
    name = "Bus Tracker" if feed == "bus" else "Train Tracker"
    source = "ctabustracker.com" if feed == "bus" else "transitchicago.com/developers"
    print("Connect the CTA", name, "API key to Lakeview Board (request one at " + source + ").")
    print("Saved", name, "key:", "yes" if state.get(feed + "Key") else "no")
    print("Paste the key and press Return. Nothing appears while you paste. Press Return alone to cancel.")
    key = getpass.getpass(name + " API key: ").strip()
    try:
        if not key:
            print("No change.")
            return
        print("Checking the key with CTA...")
        send(port, "cta", **{feed: key})
        print("Saved on the Skylight.", name, "arrivals now refresh every 30 seconds.")
    finally:
        del key


def run():
    parser = argparse.ArgumentParser(description="Lakeview Board USB setup")
    parser.add_argument("action", nargs="?", choices=["setup", "bus-key", "train-key", "pair", "status", "update", "remove"], default="setup")
    parser.add_argument("number", nargs="?", type=int)
    args = parser.parse_args()
    with channel() as port:
        if args.action in ("bus-key", "train-key"):
            connect_cta(port, args.action.split("-")[0])
            return
        if args.action != "setup":
            if args.action == "remove" and not args.number:
                parser.error("Provide the calendar number to remove.")
            result = send(port, args.action, number=args.number)
            print(json.dumps(result))
            return
        if not sys.stdin.isatty() or not sys.stdout.isatty():
            raise RuntimeError("Open this setup tool in a local Terminal window.")
        state = send(port, "status")
        if not state["paired"]:
            raise RuntimeError("The Skylight must be on its paired home Wi-Fi.")
        print("Connect iCloud calendars to Lakeview Board")
        print("In Mac Calendar, open sharing for a calendar you own, enable Public Calendar, and copy its link.")
        print("Anyone with the original Apple link can read that calendar. Enter links here over USB.")
        print("Paste one link at a time and press Return. Link entry is hidden. Press Return on an empty line to finish.")
        print("Connected calendars:", state["calendars"])
        while True:
            link = getpass.getpass("iCloud link: ").strip()
            if not link:
                break
            try:
                state = send(port, "add", url=link)
                print("Saved on the Skylight. Connected calendars:", state["calendars"])
            except RuntimeError as error:
                print(error)
            finally:
                del link
        print("Done. The dashboard checks for new events every minute.")


if __name__ == "__main__":
    try:
        run()
    except (OSError, subprocess.CalledProcessError, RuntimeError, ValueError) as error:
        sys.exit("Setup could not finish. " + str(error))
    except KeyboardInterrupt:
        sys.exit("Setup closed.")
