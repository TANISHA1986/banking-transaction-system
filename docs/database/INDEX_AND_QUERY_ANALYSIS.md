# Index & Query Plan Analysis

This document catalogs all 28 indexes and unique constraints across the BankCore PostgreSQL schema (`001`–`006`, consolidated in `000_complete_schema.sql`) and documents verified `EXPLAIN ANALYZE` planner evidence on `banking_test_db`.

---

## 1. Complete Index Inventory

| Table | Index / Constraint Name | Definition | Type | Primary Query / Integrity Purpose |
|---|---|---|---|---|
| `customers` | `customers_pkey` | `(id)` | PK B-tree | Join target from `accounts` and `bank_users` |
| `customers` | `customers_email_key` | `(email)` | Unique B-tree | Exact customer email uniqueness |
| `customers` | `uk_customers_email_lower` | `(LOWER(email))` | Unique Functional | Case-insensitive uniqueness (`existsByEmailIgnoreCase`) |
| `customers` | `idx_customers_full_name` | `(full_name)` | B-tree | Admin search & sort by customer name |
| `accounts` | `accounts_pkey` | `(id)` | PK B-tree | Row-level pessimistic lock (`findByIdForUpdate`, `findByIdsForUpdate`) |
| `accounts` | `uk_accounts_account_number` | `(account_number)` | Unique B-tree | Unique `NG...` account numbers (`findByAccountNumber`) |
| `accounts` | `idx_accounts_customer_id` | `(customer_id)` | B-tree | Customer accounts lookup (`findByCustomerIdOrderByIdAsc`, Report 5) |
| `accounts` | `idx_accounts_status` | `(status)` | B-tree | Dashboard & account filtering (`ACTIVE`/`INACTIVE`/`FROZEN`) |
| `bank_transactions` | `bank_transactions_pkey` | `(id)` | PK B-tree | Ledger identity & FK target for audits/failures |
| `bank_transactions` | `uk_bank_transactions_transaction_id` | `(transaction_id)` | Unique B-tree | Two-tier idempotency lookup & database duplicate guard |
| `bank_transactions` | `idx_bank_transactions_source_account_id` | `(source_account_id)` | B-tree | Outgoing history & Reports 1, 4, 5 |
| `bank_transactions` | `idx_bank_transactions_dest_account_id` | `(destination_account_id)` | B-tree | Incoming history & Reports 1, 4, 5 |
| `bank_transactions` | `idx_bank_transactions_status` | `(status)` | B-tree | Status filtering (`SUCCESS`, `FAILED`, `REJECTED`) |
| `bank_transactions` | `idx_bank_transactions_created_at` | `(created_at)` | B-tree | Chronological history sorting & date-range queries |
| `bank_transactions` | `idx_bank_transactions_status_created_type` | `(status, created_at, transaction_type) INCLUDE (amount)` | Covering B-tree (`004`) | Report 3 daily aggregations (`SUM(amount)`) without heap visits |
| `transaction_audits` | `transaction_audits_pkey` | `(id)` | PK B-tree | Surrogate primary key |
| `transaction_audits` | `idx_transaction_audits_bank_tx_id` | `(bank_transaction_id)` | B-tree | Audit lookup & Report 5 `LATERAL` join |
| `transaction_audits` | `idx_transaction_audits_transaction_id` | `(transaction_id)` | B-tree | Timeline retrieval (`findByTransactionIdOrderByEventTimestampAsc`) |
| `transaction_audits` | `idx_transaction_audits_event_timestamp` | `(event_timestamp)` | B-tree | Audit ordering (`ORDER BY event_timestamp DESC`) |
| `failed_transactions` | `failed_transactions_pkey` | `(id)` | PK B-tree | Surrogate primary key |
| `failed_transactions` | `uk_failed_transactions_bank_tx` | `(bank_transaction_id)` | Unique B-tree | Enforces 1:0..1 failure record per ledger transaction |
| `failed_transactions` | `idx_failed_transactions_transaction_id` | `(transaction_id)` | B-tree | Direct lookup (`findByTransactionId`) |
| `failed_transactions` | `idx_failed_transactions_error_category` | `(error_category)` | B-tree | Forensics category filter |
| `failed_transactions` | `idx_failed_transactions_failed_at` | `(failed_at)` | B-tree | Chronological failure forensics (`MIN`/`MAX` in Report 2) |
| `failed_transactions` | `idx_failed_transactions_category_reason` | `(error_category, failure_reason)` | Composite B-tree (`004`) | Report 2 grouped failure counting |
| `bank_users` | `bank_users_pkey` | `(id)` | PK B-tree | Surrogate primary key |
| `bank_users` | `uk_bank_users_username` / `uk_bank_users_username_lower` | `(username)` / `(LOWER(username))` | Unique B-tree | Case-insensitive auth login (`findByUsernameIgnoreCase`) |
| `bank_users` | `uk_bank_users_email` / `uk_bank_users_email_lower` | `(email)` / `(LOWER(email))` | Unique B-tree | Duplicate email guard (`existsByEmailIgnoreCase`) |
| `bank_users` | `uk_bank_users_customer_id` | `(customer_id) WHERE customer_id IS NOT NULL` | Partial Unique (`006`) | Enforces 1:1 customer portal login while keeping `ADMIN`/`OPERATOR` rows nullable |
| `bank_users` | `idx_bank_users_role_enabled` | `(role, enabled)` | Composite B-tree | Admin user role/status filtering |

---

## 2. Verified `EXPLAIN ANALYZE` Evidence (`banking_test_db`)

Four transactional and analytical queries were previously executed with `EXPLAIN (ANALYZE, BUFFERS)` against the seeded `banking_test_db` dataset (summarized in [`docs/sql-performance-analysis.md`](../sql-performance-analysis.md)). Live re-execution via `psql` in this documentation session was **NOT RUN** because `TEST_DB_PASSWORD` is unset in the shell.

### Actual Planner Behavior on Seeded Dataset

- **Dataset Size During Captured `EXPLAIN` Runs:** `19` rows in `bank_transactions`, `7` rows in `accounts`, `4` rows in `failed_transactions`.
- **Observed Planner Decisions:** For all 4 tested queries:
  1. `SELECT EXISTS(SELECT 1 FROM bank_transactions WHERE transaction_id = 'TXN-SEED-001')`
  2. `SELECT ... FROM bank_transactions WHERE source_account_id = 1 OR destination_account_id = 1 ORDER BY created_at DESC, id DESC LIMIT 20`
  3. Report 3 (`03_daily_transaction_amount_by_type.sql`)
  4. Report 2 (`02_failed_transactions_by_reason.sql`)
  PostgreSQL's cost-based optimizer intentionally chose **`Seq Scan`** over B-tree index traversal because all rows reside in minimal heap pages, where reading the heap sequentially is cheaper than random index + heap I/O.
- **No Fabricated Timings or Speedup Claims:** Because exact microsecond outputs from those earlier runs were not persisted verbatim, no fabricated `Execution Time` numbers or artificial before/after index speedup percentages are invented here. As table volume scales into tens of thousands of rows (such as 50,000+ benchmark rows), the B-tree indexes in `001`–`004` (`uk_bank_transactions_transaction_id`, `idx_bank_transactions_status_created_type`, `idx_failed_transactions_category_reason`, and separate `UNION` source/destination indexes in Report 5) avoid full-table sequential scans.

---

## 3. Write vs Read Index Trade-Offs

- Every row written to `bank_transactions` updates the PK plus `6` secondary/unique indexes (`transaction_id`, `source_account_id`, `destination_account_id`, `status`, `created_at`, and `idx_bank_transactions_status_created_type`).
- `failed_transactions` pays composite index maintenance (`idx_failed_transactions_category_reason`) strictly on `FAILED`/`REJECTED` rows (~10% of the 50k benchmark mix), keeping successful hot paths unaffected.
- Functional unique indexes (`LOWER(email)`, `LOWER(username)`) ensure case-insensitive uniqueness inside PostgreSQL regardless of query collation or client casing.
