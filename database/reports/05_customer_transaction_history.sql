-- ============================================================================
-- Report 5: Complete Transaction History for a Customer
-- ============================================================================
-- Description:
--   Displays the chronological transaction history across all accounts owned
--   by a given customer, including source/destination account numbers,
--   transaction type, amount, status, failure reason, and audit duration.
--
-- Tables Used:
--   - customers (id, full_name, email)
--   - accounts (id, account_number, customer_id)
--   - bank_transactions (id, transaction_id, transaction_type, amount, status, created_at, ...)
--   - transaction_audits (bank_transaction_id, thread_name, duration_ms)
--
-- Sample Usage (psql with customer_id variable):
--   psql -U postgres -d banking_test_db -v customer_id=1 -f database/reports/05_customer_transaction_history.sql
--
-- Note:
--   If running in a SQL client without psql variables, replace :customer_id
--   with a literal integer such as 1.
-- ============================================================================

\if :{?customer_id}
\else
\set customer_id 1
\endif

WITH customer_accounts AS (
    SELECT id
    FROM accounts
    WHERE customer_id = :customer_id
),
matching_tx_ids AS (
    SELECT bt.id
    FROM bank_transactions bt
    INNER JOIN customer_accounts ca
        ON ca.id = bt.source_account_id
    UNION
    SELECT bt.id
    FROM bank_transactions bt
    INNER JOIN customer_accounts ca
        ON ca.id = bt.destination_account_id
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
INNER JOIN bank_transactions bt
    ON bt.id = mtx.id
INNER JOIN customers c
    ON c.id = :customer_id
LEFT JOIN accounts src
    ON src.id = bt.source_account_id
LEFT JOIN accounts dst
    ON dst.id = bt.destination_account_id
LEFT JOIN failed_transactions ft
    ON ft.bank_transaction_id = bt.id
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
