# Analytical SQL Reports

BankCore delivers five parameterized analytical SQL reports both as standalone PostgreSQL scripts under [`database/reports/`](../../database/reports/) and as live REST endpoints via [`ReportController`](../../backend/src/main/java/com/newgen/banking/controller/ReportController.java) / [`ReportService`](../../backend/src/main/java/com/newgen/banking/service/ReportService.java).

> **Execution Evidence Note:** All five scripts executed cleanly against the seeded `banking_test_db` dataset during Phase 3 verification (`docs/sql-performance-analysis.md`: 7 accounts present, Account 1 has 12 `SUCCESS` transactions, 0 negative balances). Live re-execution in this session was not run because `TEST_DB_PASSWORD` is unset in the shell.

---

## Report 1: Top 10 Accounts by Transaction Volume

- **SQL File:** [`01_top_10_accounts_by_volume.sql`](../../database/reports/01_top_10_accounts_by_volume.sql)
- **REST Endpoint:** `GET /api/reports/top-accounts?limit=10` (`ADMIN` / `OPERATOR`)

```sql
SELECT
    a.id                            AS account_id,
    a.account_number                AS account_number,
    a.account_type                  AS account_type,
    a.status                        AS account_status,
    c.full_name                     AS customer_name,
    a.balance                       AS current_balance,
    COUNT(bt.id)                    AS total_transactions,
    COALESCE(SUM(bt.amount), 0.00)  AS total_monetary_volume
FROM accounts a
INNER JOIN customers c
    ON c.id = a.customer_id
INNER JOIN bank_transactions bt
    ON bt.source_account_id = a.id
    OR bt.destination_account_id = a.id
WHERE bt.status = 'SUCCESS'
GROUP BY
    a.id, a.account_number, a.account_type, a.status, c.full_name, a.balance
ORDER BY
    total_transactions DESC,
    total_monetary_volume DESC
LIMIT 10;
```

- **Key Implementation Detail:** Joins both incoming (`destination_account_id`) and outgoing (`source_account_id`) successful transactions and filters strictly on `bt.status = 'SUCCESS'`.

---

## Report 2: Failed Transactions Grouped by Reason

- **SQL File:** [`02_failed_transactions_by_reason.sql`](../../database/reports/02_failed_transactions_by_reason.sql)
- **REST Endpoint:** `GET /api/reports/failed-by-reason` (`ADMIN` / `OPERATOR`)

```sql
SELECT
    ft.error_category                                                   AS error_category,
    ft.failure_reason                                                   AS failure_reason,
    bt.status                                                           AS transaction_status,
    COUNT(ft.id)                                                        AS failure_count,
    COALESCE(SUM(bt.amount), 0.00)                                      AS attempted_amount,
    ROUND(
        COUNT(ft.id) * 100.0 / NULLIF(SUM(COUNT(ft.id)) OVER (), 0),
        2
    )                                                                   AS percentage_of_failures,
    MIN(ft.failed_at)                                                   AS first_occurred_at,
    MAX(ft.failed_at)                                                   AS last_occurred_at
FROM failed_transactions ft
INNER JOIN bank_transactions bt
    ON bt.id = ft.bank_transaction_id
WHERE bt.status IN ('FAILED', 'REJECTED')
GROUP BY
    ft.error_category, ft.failure_reason, bt.status
ORDER BY
    failure_count DESC,
    last_occurred_at DESC;
```

- **Key Implementation Detail:** Uses a SQL window function (`SUM(COUNT(ft.id)) OVER ()` guarded by `NULLIF(..., 0)`) to compute exact failure percentage share without divide-by-zero risks or subqueries, supported by `idx_failed_transactions_category_reason`.

---

## Report 3: Daily Transaction Amount Grouped by Transaction Type

- **SQL File:** [`03_daily_transaction_amount_by_type.sql`](../../database/reports/03_daily_transaction_amount_by_type.sql)
- **REST Endpoint:** `GET /api/reports/daily-volume?fromDate=...&toDate=...` (`ADMIN` / `OPERATOR`)

```sql
SELECT
    DATE(bt.created_at)             AS transaction_date,
    bt.transaction_type             AS transaction_type,
    COUNT(bt.id)                    AS transaction_count,
    SUM(bt.amount)                  AS total_amount,
    ROUND(AVG(bt.amount), 2)        AS average_amount,
    MIN(bt.amount)                  AS min_amount,
    MAX(bt.amount)                  AS max_amount
FROM bank_transactions bt
WHERE bt.status = 'SUCCESS'
GROUP BY
    DATE(bt.created_at), bt.transaction_type
ORDER BY
    transaction_date DESC,
    bt.transaction_type ASC;
```

- **Key Implementation Detail:** Supported by covering index `idx_bank_transactions_status_created_type` on `(status, created_at, transaction_type) INCLUDE (amount)` to enable index-only aggregation on large ledgers.

---

## Report 4: Accounts with More Than N Transactions

- **SQL File:** [`04_accounts_with_more_than_n_transactions.sql`](../../database/reports/04_accounts_with_more_than_n_transactions.sql)
- **REST Endpoint:** `GET /api/reports/high-activity-accounts?minTxCount=10` (`ADMIN` / `OPERATOR`)

```sql
SELECT
    a.id                            AS account_id,
    a.account_number                AS account_number,
    a.account_type                  AS account_type,
    c.full_name                     AS customer_name,
    c.email                         AS customer_email,
    a.balance                       AS current_balance,
    COUNT(bt.id)                    AS transaction_count,
    COALESCE(SUM(bt.amount), 0.00)  AS total_amount_transacted
FROM accounts a
INNER JOIN customers c
    ON c.id = a.customer_id
INNER JOIN bank_transactions bt
    ON bt.source_account_id = a.id
    OR bt.destination_account_id = a.id
WHERE bt.status = 'SUCCESS'
GROUP BY
    a.id, a.account_number, a.account_type, c.full_name, c.email, a.balance
HAVING COUNT(bt.id) > :min_tx_count
ORDER BY
    transaction_count DESC,
    total_amount_transacted DESC;
```

- **Key Implementation Detail:** Uses `psql` variable `:min_tx_count` (defaulting to `10`) and filters aggregated account activity strictly via `HAVING COUNT(bt.id) > :min_tx_count`.

---

## Report 5: Complete Transaction History for a Customer

- **SQL File:** [`05_customer_transaction_history.sql`](../../database/reports/05_customer_transaction_history.sql)
- **REST Endpoint:** `GET /api/reports/customer-history/{customerId}` (`ADMIN` / `OPERATOR`)

```sql
WITH customer_accounts AS (
    SELECT id FROM accounts WHERE customer_id = :customer_id
),
matching_tx_ids AS (
    SELECT bt.id
    FROM bank_transactions bt
    INNER JOIN customer_accounts ca ON ca.id = bt.source_account_id
    UNION
    SELECT bt.id
    FROM bank_transactions bt
    INNER JOIN customer_accounts ca ON ca.id = bt.destination_account_id
)
SELECT
    c.id                    AS customer_id,
    c.full_name             AS customer_name,
    bt.transaction_id       AS transaction_id,
    bt.transaction_type     AS transaction_type,
    bt.amount               AS amount,
    bt.status               AS status,
    src.account_number      AS source_account_number,
    dst.account_number      AS destination_account_number,
    bt.description          AS description,
    ft.error_category       AS failure_category,
    bt.failure_reason       AS failure_reason,
    ta.thread_name          AS processed_by_thread,
    ta.duration_ms          AS processing_duration_ms,
    bt.created_at           AS transaction_timestamp
FROM matching_tx_ids mtx
INNER JOIN bank_transactions bt ON bt.id = mtx.id
INNER JOIN customers c ON c.id = :customer_id
LEFT JOIN accounts src ON src.id = bt.source_account_id
LEFT JOIN accounts dst ON dst.id = bt.destination_account_id
LEFT JOIN failed_transactions ft ON ft.bank_transaction_id = bt.id
LEFT JOIN LATERAL (
    SELECT a.thread_name, a.duration_ms
    FROM transaction_audits a
    WHERE a.bank_transaction_id = bt.id
    ORDER BY a.event_timestamp DESC, a.id DESC
    LIMIT 1
) ta ON TRUE
ORDER BY
    bt.created_at DESC,
    bt.transaction_id ASC;
```

- **Key Implementation Detail:** Decomposes incoming/outgoing `OR` predicates into two indexable `UNION` branches (`matching_tx_ids` CTE) to avoid duplicate rows on intra-customer transfers, and uses `LEFT JOIN LATERAL` for single latest-audit lookup per transaction without `N+1` multiplication.
