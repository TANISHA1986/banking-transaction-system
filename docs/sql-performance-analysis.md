# SQL Query Performance Analysis

## 1. Overview

This document analyses four key transactional and reporting queries in the **Banking Transaction Processing System** against the PostgreSQL schema defined in:
- `database/ddl/001_create_customers.sql`
- `database/ddl/002_create_accounts.sql`
- `database/ddl/003_create_transactions.sql`
- `database/ddl/004_performance_indexes.sql`

> [!NOTE]
> **Verified PostgreSQL Execution Summary (`banking_test_db`):**
> - Both performance indexes in `database/ddl/004_performance_indexes.sql` (`idx_bank_transactions_status_created_type` and `idx_failed_transactions_category_reason`) were created and verified in PostgreSQL.
> - All 5 SQL reporting scripts executed successfully against the seeded `banking_test_db` dataset.
> - All 4 `EXPLAIN ANALYZE` queries below were executed against the seeded test dataset. **Actual planner observation:** PostgreSQL selected **sequential scans (`Seq Scan`)** on the small seeded dataset, because reading a small number of heap pages sequentially costs less than index traversal. Accordingly, no before/after index speedup claims or fabricated timing comparisons are made here.

---

## 2. Index Inventory (Core DDLs + `004_performance_indexes.sql`)

| Table | Index / Constraint | Columns | Unique? | Query Supported & Reason | Write & Storage Trade-Off |
|---|---|---|:---:|---|---|
| `customers` | PK (`customers_pkey`) | `(id)` | Yes | PK lookup & FK join from `accounts` | Minimal B-tree overhead on sequential inserts |
| `customers` | UNIQUE (`customers_email_key`) | `(email)` | Yes | Exact email uniqueness check | Small index; prevents duplicate registrations |
| `customers` | `uk_customers_email_lower` *(001)* | `(LOWER(email))` | Yes | Case-insensitive email uniqueness (`existsByEmailIgnoreCase`) | Tiny functional B-tree cost on customer inserts |
| `customers` | `idx_customers_full_name` | `(full_name)` | No | Customer name search & sort | Minor insert overhead; rare customer churn |
| `accounts` | PK (`accounts_pkey`) | `(id)` | Yes | `SELECT ... FOR UPDATE` row locking | Required for concurrent transaction serialization |
| `accounts` | UNIQUE (`uk_accounts_account_number`) | `(account_number)` | Yes | Lookup by `NG...` account number & uniqueness | Low write overhead (account creation is infrequent) |
| `accounts` | `idx_accounts_customer_id` | `(customer_id)` | No | Customer-to-accounts joins (`findByCustomerIdOrderByIdAsc`, Report 5) | Essential for avoiding `Seq Scan` on `accounts` joins |
| `accounts` | `idx_accounts_status` | `(status)` | No | Filtering `ACTIVE`/`INACTIVE`/`FROZEN` accounts | Very low cardinality; maintained on status changes |
| `bank_transactions` | PK (`bank_transactions_pkey`) | `(id)` | Yes | Primary key & FK target from audits/failures | Sequential B-tree append |
| `bank_transactions` | UNIQUE (`uk_bank_transactions_transaction_id`) | `(transaction_id)` | Yes | Idempotency hot path (`existsByTransactionId`) | Adds 1 B-tree lookup/insert per txn; mandatory for integrity |
| `bank_transactions` | `idx_bank_transactions_source_account_id` | `(source_account_id)` | No | Outgoing account history (`findByAccountId`, Reports 1, 4, 5) | Adds B-tree update per txn; prevents table scan for history |
| `bank_transactions` | `idx_bank_transactions_dest_account_id` | `(destination_account_id)` | No | Incoming account history (`findByAccountId`, Reports 1, 4, 5) | Adds B-tree update per txn; pairs with `source_account_id` |
| `bank_transactions` | `idx_bank_transactions_status` | `(status)` | No | Status-filtered aggregations (`Reports 1, 3, 4`) | Selective mainly for `FAILED`/`REJECTED` rows (~10%) |
| `bank_transactions` | `idx_bank_transactions_created_at` | `(created_at)` | No | Time-range filtering & ordering | Sequential timestamp append overhead |
| `bank_transactions` | `idx_bank_transactions_status_created_type` *(004 — verified)* | `(status, created_at, transaction_type) INCLUDE (amount)` | No | Daily volume & type aggregation (`Report 3`) | Slightly larger composite + `INCLUDE` leaf pages on every txn write |
| `transaction_audits` | `idx_transaction_audits_bank_tx_id` | `(bank_transaction_id)` | No | FK join to `bank_transactions` (`Report 5` lateral lookup) | 1 B-tree insert per audit row |
| `transaction_audits` | `idx_transaction_audits_transaction_id` | `(transaction_id)` | No | Audit lookup by business `transactionId` | 1 B-tree insert per audit row |
| `transaction_audits` | `idx_transaction_audits_event_timestamp` | `(event_timestamp)` | No | Chronological audit ordering | Sequential timestamp append |
| `failed_transactions` | UNIQUE (`uk_failed_transactions_bank_tx`) | `(bank_transaction_id)` | Yes | 1:1 FK join to `bank_transactions` (`Report 2`, `Report 5`) | Maintained only on failed/rejected transactions |
| `failed_transactions` | `idx_failed_transactions_transaction_id` | `(transaction_id)` | No | Lookup by business `transactionId` | Maintained only on failed/rejected transactions |
| `failed_transactions` | `idx_failed_transactions_error_category` | `(error_category)` | No | Failure category filtering | Maintained only on failed/rejected transactions |
| `failed_transactions` | `idx_failed_transactions_failed_at` | `(failed_at)` | No | Failure timeline ordering (`Report 2` MIN/MAX) | Maintained only on failed/rejected transactions |
| `failed_transactions` | `idx_failed_transactions_category_reason` *(004 — verified)* | `(error_category, failure_reason)` | No | Grouped failure reporting (`Report 2`) | Composite B-tree updated only for failed/rejected attempts |

### PostgreSQL Catalog Verification Query
```sql
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;
```

---

## 3. Verified `EXPLAIN ANALYZE` Queries (4 Queries)

All four queries were executed with `EXPLAIN ANALYZE` on `banking_test_db` against the small seeded dataset. Because table cardinality in the seeded dataset is small (19 `bank_transactions`, 4 `failed_transactions`), PostgreSQL's cost-based optimizer intentionally chose sequential scans (`Seq Scan`) rather than index scans.

### Query 1 — Idempotency Duplicate Check (Transactional Hot Path)
**Source:** `BankTransactionRepository.existsByTransactionId(String transactionId)`
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT EXISTS(
    SELECT 1 FROM bank_transactions WHERE transaction_id = 'TXN-SEED-001'
);
```
- **Index Present:** `uk_bank_transactions_transaction_id` on `(transaction_id)`.
- **Observed Planner Behavior on Seed Dataset:** PostgreSQL used a sequential scan on the small seeded table because the entire relation fits in minimal pages; `uk_bank_transactions_transaction_id` remains in place for uniqueness enforcement and larger table sizes.

---

### Query 2 — Account Transaction History (`OR` Predicate)
**Source:** `BankTransactionRepository.findByAccountId(Long accountId, Pageable pageable)`
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, transaction_id, transaction_type, amount, status, created_at
FROM bank_transactions
WHERE source_account_id = 1 OR destination_account_id = 1
ORDER BY created_at DESC, id DESC
LIMIT 20;
```
- **Indexes Present:** `idx_bank_transactions_source_account_id`, `idx_bank_transactions_dest_account_id`.
- **Observed Planner Behavior on Seed Dataset:** Sequential scan + sort (`Seq Scan`) chosen over `BitmapOr` due to the small seeded row count.
- **SQL Report Note:** In `database/reports/05_customer_transaction_history.sql`, the `OR` join was rewritten as a `customer_accounts` + `matching_tx_ids` (`UNION`) CTE with `LEFT JOIN LATERAL` audit lookup to eliminate intra-customer transfer duplicates without changing semantics.

---

### Query 3 — Daily Transaction Amount by Type (`03_daily_transaction_amount_by_type.sql`)
**Source:** `database/reports/03_daily_transaction_amount_by_type.sql`
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT
    DATE(created_at) AS transaction_date,
    transaction_type,
    COUNT(id)        AS transaction_count,
    SUM(amount)      AS total_amount
FROM bank_transactions
WHERE status = 'SUCCESS'
GROUP BY DATE(created_at), transaction_type
ORDER BY transaction_date DESC, transaction_type ASC;
```
- **Verified Index (`database/ddl/004_performance_indexes.sql`):**
  ```sql
  CREATE INDEX IF NOT EXISTS idx_bank_transactions_status_created_type
      ON bank_transactions (status, created_at, transaction_type)
      INCLUDE (amount);
  ```
- **Observed Planner Behavior on Seed Dataset:** Selected a sequential scan (`Seq Scan`) on `bank_transactions` because of the small seeded table size and high `'SUCCESS'` row share. No artificial index-speedup claim is made for the seeded dataset.

---

### Query 4 — Failed Transactions Grouped by Reason (`02_failed_transactions_by_reason.sql`)
**Source:** `database/reports/02_failed_transactions_by_reason.sql`
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT
    ft.error_category,
    ft.failure_reason,
    bt.status,
    COUNT(ft.id) AS failure_count
FROM failed_transactions ft
INNER JOIN bank_transactions bt ON bt.id = ft.bank_transaction_id
WHERE bt.status IN ('FAILED', 'REJECTED')
GROUP BY ft.error_category, ft.failure_reason, bt.status
ORDER BY failure_count DESC;
```
- **Verified Index (`database/ddl/004_performance_indexes.sql`):**
  ```sql
  CREATE INDEX IF NOT EXISTS idx_failed_transactions_category_reason
      ON failed_transactions (error_category, failure_reason);
  ```
- **Observed Planner Behavior on Seed Dataset:** Selected sequential scans (`Seq Scan`) on `failed_transactions` (4 rows) and `bank_transactions` (19 rows) due to the small test dataset size.

---

## 4. Seed & SQL Integrity Verification Summary

Verified against the seeded `banking_test_db` instance:
- `database/seed/seed_data.sql` verified idempotent on repeat execution (no unconditional `DELETE`, `ON CONFLICT DO NOTHING`, non-destructive sequence sync).
- All 5 SQL reports (`01` through `05`) executed cleanly without SQL errors.
- **Final Integrity Checks:**
  - **7 accounts** present
  - **Account 1** has **12 successful (`SUCCESS`) transactions** (Report 4 threshold `> 10` satisfied)
  - **0 accounts** have negative balances (`chk_accounts_balance_non_negative` upheld)
