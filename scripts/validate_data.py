#!/usr/bin/env python3
"""Validate all standardized CSV files under data/ against Stoa Schemas.

Checks:
- Exact header & column order
- UTF-8 without BOM and Unix LF (\n) line endings only (no CRLF)
- Strict enum values, date format (YYYY-MM-DD), decimal parsing, sign rules
- Conditional required fields (spend_tier, ticker, quantity, market_value, etc.)
- Filename account_id consistency
"""

from __future__ import annotations

import csv
import glob
import os
import re
import sys
from decimal import Decimal, InvalidOperation

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ACCOUNT_RE = re.compile(r"^[a-z0-9]+(?:_[a-z0-9]+)*$")
TRIP_RE = re.compile(r"^\d{4}-\d{2}_[a-z0-9_]+$")
TICKER_RE = re.compile(r"^[A-Z0-9.\-]+$")
CURRENCY_RE = re.compile(r"^[A-Z]{3}$")

CASHFLOW_COLS = [
    "account_id",
    "statement_date",
    "date",
    "merchant",
    "amount",
    "tx_type",
    "category",
    "spend_tier",
    "trip_or_event",
    "status",
    "notes",
]

CASHFLOW_TX_TYPES = {
    "expense",
    "credit",
    "refund",
    "reimbursement",
    "income",
    "cc_payment",
    "investment_transfer",
    "transfer",
}

CASHFLOW_SPENDING_TYPES = {"expense", "credit", "refund", "reimbursement"}
CASHFLOW_NON_SPENDING_TYPES = {"income", "cc_payment", "investment_transfer", "transfer"}

CASHFLOW_SPENDING_CATEGORIES = {
    "housing",
    "utilities",
    "dining",
    "groceries",
    "transport",
    "shopping",
    "electronics",
    "subscriptions",
    "fitness_health",
    "entertainment",
    "travel",
    "insurance",
    "fees",
    "professional_services",
    "other_expense",
}

CASHFLOW_NON_SPENDING_CATEGORIES = {
    "income",
    "cc_payment",
    "investment_transfer",
    "transfer_unclassified",
}

CASHFLOW_CATEGORIES = CASHFLOW_SPENDING_CATEGORIES | CASHFLOW_NON_SPENDING_CATEGORIES
CASHFLOW_SPEND_TIERS = {"fixed", "variable", "outlier"}
CASHFLOW_STATUSES = {"confirmed", "needs_review"}

TRADES_COLS = [
    "account_id",
    "date",
    "ticker",
    "action",
    "quantity",
    "price",
    "total_amount",
    "currency",
    "notes",
]

TRADES_ACTIONS = {
    "buy",
    "sell",
    "dividend",
    "foreign_tax",
    "share_receive",
    "split",
    "deposit",
    "withdrawal",
    "interest",
    "fee",
    "other",
}

POSITIONS_COLS = [
    "account_id",
    "as_of_date",
    "asset_class",
    "ticker",
    "vesting_status",
    "quantity",
    "avg_cost",
    "market_value",
    "currency",
    "notes",
]

POSITIONS_ASSET_CLASSES = {"etf", "stock", "cash"}
POSITIONS_VESTING_STATUSES = {"vested", "unvested"}

BALANCES_COLS = [
    "account_id",
    "statement_date",
    "checking_balance",
    "savings_balance",
    "ending_balance",
    "currency",
    "notes",
]


def parse_decimal(val: str) -> Decimal | None:
    if val == "":
        return None
    if any(ch in val for ch in ("$", ",", "(", ")")):
        raise ValueError(f"forbidden formatting in decimal: {val!r}")
    try:
        return Decimal(val)
    except InvalidOperation as exc:
        raise ValueError(f"invalid decimal: {val!r}") from exc


def check_file_encoding_and_eol(path: str) -> list[str]:
    errs: list[str] = []
    raw = open(path, "rb").read()
    if raw.startswith(b"\xef\xbb\xbf"):
        errs.append("contains UTF-8 BOM")
    if b"\r\n" in raw or b"\r" in raw:
        errs.append("contains CR/CRLF line endings (must be LF \\n)")
    if raw and not raw.endswith(b"\n"):
        errs.append("missing trailing newline")
    try:
        raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        errs.append(f"invalid UTF-8: {exc}")
    return errs


def filename_account_id(path: str) -> str:
    return os.path.basename(path).split("__")[0]


def validate_cashflow(path: str) -> tuple[int, list[str]]:
    errs = check_file_encoding_and_eol(path)
    expected_acct = filename_account_id(path)
    with open(path, "r", encoding="utf-8", newline="") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header != CASHFLOW_COLS:
            errs.append(f"header mismatch: got {header}, expected {CASHFLOW_COLS}")
            return 0, errs
        row_count = 0
        for idx, row in enumerate(reader, start=2):
            row_count += 1
            if len(row) != len(CASHFLOW_COLS):
                errs.append(f"line {idx}: expected {len(CASHFLOW_COLS)} cols, got {len(row)}")
                continue
            r = dict(zip(CASHFLOW_COLS, row))
            if r["account_id"] != expected_acct or not ACCOUNT_RE.match(r["account_id"]):
                errs.append(f"line {idx}: invalid account_id={r['account_id']!r} (expected {expected_acct!r})")
            for df in ("statement_date", "date"):
                if not DATE_RE.match(r[df]):
                    errs.append(f"line {idx}: invalid {df}={r[df]!r}")
            if not r["merchant"].strip():
                errs.append(f"line {idx}: empty merchant")
            try:
                amt = parse_decimal(r["amount"])
                if amt is None or amt == 0:
                    errs.append(f"line {idx}: amount must be non-zero decimal, got {r['amount']!r}")
            except ValueError as e:
                errs.append(f"line {idx}: {e}")
                amt = None

            tx_type = r["tx_type"]
            cat = r["category"]
            tier = r["spend_tier"]
            trip = r["trip_or_event"]
            status = r["status"]

            if tx_type not in CASHFLOW_TX_TYPES:
                errs.append(f"line {idx}: invalid tx_type={tx_type!r}")
            if cat not in CASHFLOW_CATEGORIES:
                errs.append(f"line {idx}: invalid category={cat!r}")
            if status not in CASHFLOW_STATUSES:
                errs.append(f"line {idx}: invalid status={status!r}")

            if tx_type in CASHFLOW_SPENDING_TYPES:
                if tier not in CASHFLOW_SPEND_TIERS:
                    errs.append(f"line {idx}: spend_tier required for tx_type={tx_type}, got {tier!r}")
                if cat not in CASHFLOW_SPENDING_CATEGORIES:
                    errs.append(f"line {idx}: spending tx_type={tx_type} must use spending category, got {cat!r}")
            elif tx_type in CASHFLOW_NON_SPENDING_TYPES:
                if tier != "":
                    errs.append(f"line {idx}: spend_tier must be empty for tx_type={tx_type}, got {tier!r}")
                expected_cat = "transfer_unclassified" if tx_type == "transfer" else tx_type
                if cat != expected_cat:
                    errs.append(f"line {idx}: tx_type={tx_type} expects category={expected_cat!r}, got {cat!r}")

            if amt is not None:
                if tx_type in ("expense", "cc_payment") and amt >= 0:
                    errs.append(f"line {idx}: tx_type={tx_type} must have negative amount, got {amt}")
                if tx_type in ("credit", "refund", "reimbursement", "income") and amt <= 0:
                    errs.append(f"line {idx}: tx_type={tx_type} must have positive amount, got {amt}")

            if trip:
                if not TRIP_RE.match(trip):
                    errs.append(f"line {idx}: invalid trip_or_event={trip!r}")
                if tx_type in CASHFLOW_SPENDING_TYPES and tier != "outlier":
                    errs.append(f"line {idx}: non-empty trip_or_event requires spend_tier='outlier', got {tier!r}")

    return row_count, errs


def validate_trades(path: str) -> tuple[int, list[str]]:
    errs = check_file_encoding_and_eol(path)
    expected_acct = filename_account_id(path)
    with open(path, "r", encoding="utf-8", newline="") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header != TRADES_COLS:
            errs.append(f"header mismatch: got {header}, expected {TRADES_COLS}")
            return 0, errs
        row_count = 0
        for idx, row in enumerate(reader, start=2):
            row_count += 1
            if len(row) != len(TRADES_COLS):
                errs.append(f"line {idx}: expected {len(TRADES_COLS)} cols, got {len(row)}")
                continue
            r = dict(zip(TRADES_COLS, row))
            if r["account_id"] != expected_acct or not ACCOUNT_RE.match(r["account_id"]):
                errs.append(f"line {idx}: invalid account_id={r['account_id']!r}")
            if not DATE_RE.match(r["date"]):
                errs.append(f"line {idx}: invalid date={r['date']!r}")
            action = r["action"]
            if action not in TRADES_ACTIONS:
                errs.append(f"line {idx}: invalid action={action!r}")
            if r["ticker"] and not TICKER_RE.match(r["ticker"]):
                errs.append(f"line {idx}: invalid ticker={r['ticker']!r}")
            if action in ("buy", "sell", "dividend", "foreign_tax", "share_receive", "split") and not r["ticker"]:
                errs.append(f"line {idx}: ticker required for action={action}")
            if not CURRENCY_RE.match(r["currency"]):
                errs.append(f"line {idx}: invalid currency={r['currency']!r}")
            try:
                qty = parse_decimal(r["quantity"])
                price = parse_decimal(r["price"])
                total = parse_decimal(r["total_amount"])
            except ValueError as e:
                errs.append(f"line {idx}: {e}")
                continue
            if action in ("buy", "sell", "share_receive") and (qty is None or qty <= 0):
                errs.append(f"line {idx}: action={action} requires positive quantity")
            if action in ("buy", "sell") and (price is None or price <= 0):
                errs.append(f"line {idx}: action={action} requires positive price")
            if action in ("buy", "foreign_tax", "withdrawal", "fee") and (total is None or total >= 0):
                errs.append(f"line {idx}: action={action} requires negative total_amount, got {total}")
            if action in ("sell", "dividend", "deposit", "interest") and (total is None or total <= 0):
                errs.append(f"line {idx}: action={action} requires positive total_amount, got {total}")
    return row_count, errs


def validate_positions(path: str) -> tuple[int, list[str]]:
    errs = check_file_encoding_and_eol(path)
    expected_acct = filename_account_id(path)
    with open(path, "r", encoding="utf-8", newline="") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header != POSITIONS_COLS:
            errs.append(f"header mismatch: got {header}, expected {POSITIONS_COLS}")
            return 0, errs
        row_count = 0
        for idx, row in enumerate(reader, start=2):
            row_count += 1
            if len(row) != len(POSITIONS_COLS):
                errs.append(f"line {idx}: expected {len(POSITIONS_COLS)} cols, got {len(row)}")
                continue
            r = dict(zip(POSITIONS_COLS, row))
            if r["account_id"] != expected_acct or not ACCOUNT_RE.match(r["account_id"]):
                errs.append(f"line {idx}: invalid account_id={r['account_id']!r}")
            if not DATE_RE.match(r["as_of_date"]):
                errs.append(f"line {idx}: invalid as_of_date={r['as_of_date']!r}")
            ac = r["asset_class"]
            vs = r["vesting_status"]
            if ac not in POSITIONS_ASSET_CLASSES:
                errs.append(f"line {idx}: invalid asset_class={ac!r}")
            if vs not in POSITIONS_VESTING_STATUSES:
                errs.append(f"line {idx}: invalid vesting_status={vs!r}")
            if not CURRENCY_RE.match(r["currency"]):
                errs.append(f"line {idx}: invalid currency={r['currency']!r}")
            try:
                qty = parse_decimal(r["quantity"])
                avg_cost = parse_decimal(r["avg_cost"])
                mv = parse_decimal(r["market_value"])
            except ValueError as e:
                errs.append(f"line {idx}: {e}")
                continue
            if ac == "cash":
                if r["ticker"] != "":
                    errs.append(f"line {idx}: cash row must have empty ticker, got {r['ticker']!r}")
                if qty is not None:
                    errs.append(f"line {idx}: cash row must have empty quantity")
                if avg_cost is not None:
                    errs.append(f"line {idx}: cash row must have empty avg_cost")
                if mv is None or mv < 0:
                    errs.append(f"line {idx}: cash row requires non-negative market_value")
            else:
                if not r["ticker"] or not TICKER_RE.match(r["ticker"]) or "_" in r["ticker"]:
                    errs.append(f"line {idx}: non-cash row requires pure uppercase ticker, got {r['ticker']!r}")
                if qty is None or qty <= 0:
                    errs.append(f"line {idx}: non-cash row requires positive quantity")
                if avg_cost is not None and avg_cost <= 0:
                    errs.append(f"line {idx}: avg_cost must be positive when present")
                if mv is not None and mv < 0:
                    errs.append(f"line {idx}: market_value must be non-negative when present")
    return row_count, errs


def validate_balances(path: str) -> tuple[int, list[str]]:
    errs = check_file_encoding_and_eol(path)
    expected_acct = filename_account_id(path)
    with open(path, "r", encoding="utf-8", newline="") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header != BALANCES_COLS:
            errs.append(f"header mismatch: got {header}, expected {BALANCES_COLS}")
            return 0, errs
        row_count = 0
        for idx, row in enumerate(reader, start=2):
            row_count += 1
            if len(row) != len(BALANCES_COLS):
                errs.append(f"line {idx}: expected {len(BALANCES_COLS)} cols, got {len(row)}")
                continue
            r = dict(zip(BALANCES_COLS, row))
            if r["account_id"] != expected_acct or not ACCOUNT_RE.match(r["account_id"]):
                errs.append(f"line {idx}: invalid account_id={r['account_id']!r} (expected {expected_acct!r})")
            if not DATE_RE.match(r["statement_date"]):
                errs.append(f"line {idx}: invalid statement_date={r['statement_date']!r}")
            if not CURRENCY_RE.match(r["currency"]):
                errs.append(f"line {idx}: invalid currency={r['currency']!r}")
            try:
                chk = parse_decimal(r["checking_balance"])
                sav = parse_decimal(r["savings_balance"])
                end_bal = parse_decimal(r["ending_balance"])
            except ValueError as e:
                errs.append(f"line {idx}: {e}")
                continue
            if chk is not None and chk < 0:
                errs.append(f"line {idx}: checking_balance must be non-negative, got {chk}")
            if sav is not None and sav < 0:
                errs.append(f"line {idx}: savings_balance must be non-negative, got {sav}")
            if end_bal is None or end_bal < 0:
                errs.append(f"line {idx}: ending_balance required and non-negative, got {end_bal!r}")
            elif chk is not None or sav is not None:
                expected_sum = (chk or Decimal("0")) + (sav or Decimal("0"))
                if expected_sum != end_bal:
                    errs.append(
                        f"line {idx}: checking_balance + savings_balance ({expected_sum}) != ending_balance ({end_bal})"
                    )
    return row_count, errs


def main() -> int:
    root = sys.argv[1] if len(sys.argv) > 1 else "data"
    checks = [
        ("cashflow", sorted(glob.glob(os.path.join(root, "cashflow", "*.csv"))), validate_cashflow),
        ("balances", sorted(glob.glob(os.path.join(root, "balances", "*.csv"))), validate_balances),
        ("trades", sorted(glob.glob(os.path.join(root, "investments", "trades", "*.csv"))), validate_trades),
        ("positions", sorted(glob.glob(os.path.join(root, "investments", "positions", "*.csv"))), validate_positions),
    ]

    total_files = 0
    total_rows = 0
    total_errors = 0

    for domain, files, validator in checks:
        print(f"=== Validating {domain} ({len(files)} files) ===")
        for path in files:
            total_files += 1
            rows, errs = validator(path)
            total_rows += rows
            status = "PASS" if not errs else f"FAIL ({len(errs)} errors)"
            print(f"  [{status}] {path} | rows={rows}")
            for err in errs[:15]:
                print(f"      - {err}")
            if len(errs) > 15:
                print(f"      - ... and {len(errs) - 15} more errors")
            total_errors += len(errs)

    print(f"\nSummary: files={total_files}, total_rows={total_rows}, errors={total_errors}")
    return 0 if total_errors == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
