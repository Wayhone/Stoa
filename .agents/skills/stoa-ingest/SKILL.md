---
name: stoa-ingest
description: >-
  Batch-convert unconverted raw bank, credit card, and brokerage statements under
  raw/ into Stoa schema-compliant CSVs under data/, verify totals, and run
  scripts/validate_data.py. Use whenever the user asks to sync, ingest, import,
  or convert new monthly statements in raw/.
---

# Stoa Batch Statement Ingestion (`stoa-ingest`)

Automate converting newly dropped raw statements in `raw/` into standardized,
validated CSV files under `data/` without manual prompt copy-pasting or manual
file renaming.

## Privacy & Git Guardrails
- `raw/`, `data/`, `notes/`, and `exports/` are strictly local and git-ignored.
- Never write personal financial amounts, merchant details, or counterparty names
  into tracked files (`docs/`, `schemas/`, `scripts/`, `app/`, `.agents/`, `PROGRESS.md`).

---

## Workflow

### 1. Discover Unconverted Raw Statements
1. Read `docs/DATA_CONVENTIONS.md` and `schemas/README.md` to confirm account IDs,
   naming rules, and CSV constraints.
2. Scan all subdirectories under `raw/<account_id>/` and compare against existing
   files in `data/cashflow/`, `data/balances/`, `data/investments/trades/`, and
   `data/investments/positions/`.
3. Identify every **unconverted** statement (month/date span not yet covered in
   `data/`). Do **not** overwrite already-converted months unless the user
   explicitly asks to re-process them.
4. Briefly list the unconverted files found so the user can see what is about to
   be processed.

### 2. Read Schemas & Recent Account Conventions
1. Read the target schema and prompt rules:
   - Banking / Credit Cards: `schemas/cashflow.md` & `schemas/prompts/cashflow_prompt.md`
   - Bank Ending Balances (for deposit accounts such as `chase_checking_savings`): `schemas/balances.md` & `schemas/prompts/balances_prompt.md`
   - Brokerage Activity: `schemas/trades.md` & `schemas/prompts/trades_prompt.md`
   - Positions Snapshot: `schemas/positions.md` & `schemas/prompts/positions_prompt.md`
2. Optionally inspect the last 20–30 lines of the most recent existing CSV for
   each `account_id` to stay consistent on recurring merchants, `spend_tier`,
   and `needs_review` conventions.

### 3. Parse Each Unconverted File & Write Standard CSV
1. For PDF statements, read **every page** (use `read_file` with `DocumentOptions`
   `ContentLayers: ["page_text", "page_image"]` or start with `page_text` and
   verify tables/pages with `page_image` if any alignment looks ambiguous).
2. Convert strictly according to the schema:
   - Exact header & column order; UTF-8 without BOM; Unix `\n` (LF) line endings;
     RFC 4180 CSV quoting.
   - Strict lowercase `snake_case` enums only.
   - Single signed `amount` (outflow `< 0`, inflow `> 0`; never `0`).
   - **Credit card statements**: omit internal payment lines (`Payment Thank You` /
     `Autopay`) since `chase_checking_savings` records `cc_payment`.
   - **Arrival-month offsetting**: `credit`, `refund`, and `reimbursement` must
     use the **same `category` and `spend_tier`** as the expense they offset.
   - **Outliers & trips**: any row with `trip_or_event` non-empty must have
     `spend_tier = outlier`; annual fees and semi-annual/annual insurance are
     `outlier`.
   - **Installments** (e.g., Apple Card Monthly Installment): `category = electronics`,
     `spend_tier = variable`; never double-count upfront principal alongside
     monthly installment charges.
   - **Unconfirmed transfers**: large/recurring unknown Zelle or cross-border
     transfers (e.g., Wise/Remitly) use `tx_type = transfer`,
     `category = transfer_unclassified`, `spend_tier = ""`, `status = needs_review`.
   - **Zero-activity statement**: write a header-only CSV so Stoa marks the month
     as `EMPTY_CONFIRMED`.
3. Write each output using the append-only naming convention from
   `docs/DATA_CONVENTIONS.md`:
   - Cashflow single month: `data/cashflow/<account_id>__cashflow__<YYYY-MM>.csv`
   - Bank balance snapshot (when converting a bank Checking/Savings statement): `data/balances/<account_id>__balances__<YYYY-MM>.csv`
   - Trades interval: `data/investments/trades/<account_id>__trades__<YYYY-MM-DD>_to_<YYYY-MM-DD>.csv`
   - Positions snapshot: `data/investments/positions/<account_id>__positions__<YYYY-MM-DD>.csv`

### 4. Reconcile & Validate (Mandatory)
1. **PDF Summary Reconciliation**: For every converted credit card or checking
   statement, compare the sum of converted rows (purchases + fees, credits/refunds,
   deposits/withdrawals) against the statement's printed summary totals to ensure
   zero missed pages, dropped rows, or sign flips.
2. **Schema Validation**: Run:
   ```bash
   python3 scripts/validate_data.py
   ```
   Fix any reported errors before finishing—do not stop until `validate_data.py`
   passes with **0 errors**.

### 5. Package Mobile Snapshot (Mandatory)
1. Immediately after `validate_data.py` passes with **0 errors**, you **must**
   automatically package a fresh single-file mobile snapshot (`exports/stoa_snapshot.json`)
   so the offline PWA on iPhone/iPad stays in sync with the newly ingested statements
   (this also auto-copies `stoa_snapshot.json` to `STOA_ICLOUD_DIR` when configured
   in `.env.local`):
   ```bash
   cd app && npm run snapshot
   ```
   *(Pass `npm run snapshot -- --refresh-quotes` when the user also wants fresh market
   closing prices fetched before packaging.)*
2. Verify the command exits with `0` and capture the printed `generatedAt` timestamp,
   snapshot size, and iCloud Drive sync target path (if `STOA_ICLOUD_DIR` is configured).

### 6. Report Summary
Output a concise table covering:
- New CSV files written (`account_id`, statement month, row count)
- Reconciliation check result (matched PDF summary vs any discrepancy)
- Count & net total of any new `needs_review` rows
- Any remaining `MISSING` statement months
- Mobile snapshot `generatedAt` timestamp, file size (`exports/stoa_snapshot.json`), and iCloud Drive sync status
