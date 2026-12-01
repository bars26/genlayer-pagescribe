"""Shared helpers for the direct-mode tests."""

import hashlib
import json
import re
import sys
import zlib

CONTRACT_PATH = "contracts/page_scribe.py"
GEN = 10**18
PAY, STAKE, FIX = GEN // 10, GEN // 10, GEN // 100
NOW = "2026-12-02T12:00:00Z"
URL = "https://scans.example.org/page-1.png"
MIRROR = "https://mirror.example.net/copy.png"

TEXT = """Revd Sir The sincere disposition I feel to give every possible assistance to her Majestys service and the
full confidence I have in your honor will not suffer me to remain a moment in suspence about supplying you with the
Money you have occasion for I therefore enclose a Draught for the sum of £250 payable ten Days after sight and shall
be very easy about taking a proper acknowledgement when I can have the pleasure of seeing you"""
OLD = "for the sum of £250 payable ten Days"
NEW = "for the sum of £280 payable ten Days"
BOX = "[100, 100, 800, 120]"


def chunk(kind, data):
    return len(data).to_bytes(4, "big") + kind + data + zlib.crc32(kind + data).to_bytes(4, "big")


def png(w=1000, h=1200, raw=None, tail=b"\x08\0\0\0\0", data=None, shade=200):
    raw = (b"\0" + bytes([shade]) * w) * h if raw is None else raw
    head = w.to_bytes(4, "big") + h.to_bytes(4, "big") + tail
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(raw) if data is None else data)
            + chunk(b"IEND", b""))


SCAN = png()
SHA = hashlib.sha256(SCAN).hexdigest()


def to_hex(addr):
    if hasattr(addr, "as_hex"):
        return addr.as_hex
    from genlayer.py.types import Address
    return Address(addr).as_hex


def number_of(body=SCAN):
    """The check number the contract draws on pictures of this scan."""
    return str(100_000 + int(hashlib.sha256(body).hexdigest()[:12], 16) % 900_000)


def serve(vm, reading, url=URL, body=SCAN, status=200, number=None):
    """Serve `body` at `url` and make every model answer with the check number (or `number`) and `reading`."""
    vm.clear_mocks()
    vm.mock_web("^" + re.escape(url) + "$", {"method": "GET", "response": {"status": status, "headers": {}, "body": body}})
    vm.mock_llm(r"(?s).*", f"{number_of(body) if number is None else number}\n{reading}")


def at(vm, ts):
    vm.warp(ts)
    raw = getattr(sys.modules.get("genlayer.gl"), "message_raw", None)
    if isinstance(raw, dict):
        raw["datetime"] = ts


class World:
    """A deployed contract with a client (alice), a transcriber (bob) and a challenger (charlie), each with credit.
    After every call it checks that credits plus holds equal the GEN paid in."""

    def __init__(self, vm, deploy, alice, bob, charlie):
        self.vm, self.client, self.scribe, self.rival = vm, alice, bob, charlie
        self.paid_in = self.paid_out = 0
        at(vm, NOW)
        vm.sender = alice
        self.c = deploy(CONTRACT_PATH)
        for who in (alice, bob, charlie):
            self.deposit(who, GEN)

    def deposit(self, who, amount):
        self.vm.sender, self.vm.value = who, amount
        self.c.deposit()
        self.vm.value = 0
        self.paid_in += amount

    def call(self, who, name, *args):
        self.vm.sender = who
        out = getattr(self.c, name)(*args)
        self.books()
        return out

    def fails(self, who, name, *args, why):
        self.vm.sender = who
        before = self.c.totals()
        with self.vm.expect_revert(why):
            getattr(self.c, name)(*args)
        assert self.c.totals() == before

    def books(self):
        t = json.loads(self.c.totals())
        assert int(t["held"]) + int(t["owed"]) + int(t["withdrawn"]) == self.paid_in
        credits = sum(self.credit(w) for w in (self.client, self.scribe, self.rival))
        assert credits <= int(t["owed"])
        return t

    def credit(self, who):
        return int(self.c.credit_of(to_hex(who)))

    def page(self, page_id="page_0"):
        return json.loads(self.c.get_page(page_id))

    def last(self, page_id="page_0"):
        return json.loads(self.c.list_disputes(page_id, 0, 1))["disputes"][0]

    def job(self, **terms):
        args = dict(title="Dimsdale letters", pay=PAY, stake=STAKE, fix=FIX, work_minutes=180, dispute_minutes=180, contest_minutes=120)
        args.update(terms)
        return self.call(self.client, "create_job", *args.values())

    def with_page(self, **terms):
        self.job(**terms)
        self.call(self.client, "add_page", "job_0", URL, SHA, "p. 1")
        return self

    def taken(self, text=TEXT, **terms):
        self.with_page(**terms)
        self.call(self.scribe, "take", "page_0")
        if text:
            self.call(self.scribe, "submit", "page_0", text)
        return self

    def held(self, text=TEXT, **terms):
        self.taken(text, **terms)
        serve(self.vm, text.replace("[?]", ""))
        assert json.loads(self.call(self.scribe, "check", "page_0", ""))["verdict"] == "PASS"
        return self

    def dispute(self, reading, who=None, box=BOX, old=OLD, new=NEW, mirror="", page="page_0"):
        serve(self.vm, reading, url=mirror or URL)
        return json.loads(self.call(who or self.rival, "dispute", page, box, old, new, mirror))
