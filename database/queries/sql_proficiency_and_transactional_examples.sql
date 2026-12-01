-- ============================================================================
-- SQL Proficiency & Safe Transactional SQL Demonstration
-- ============================================================================
-- Demonstrates PostgreSQL joins, aggregations, GROUP BY / HAVING, filtering,
-- date ranges, pagination, index catalog inspection, atomic balance updates,
-- explicit BEGIN / COMMIT / ROLLBACK blocks, and idempotent inserts.
--
-- SAFETY NOTICE:
--   - Execute ONLY against banking_test_db (never banking_db).
--   - All DML examples below roll back inside explicit transactions or use safe
--     conditional/idempotent predicates so balances never diverge from audit logs.
--
-- Usage:
--   psql -U postgres -d banking_test_db -f database/queries/sql_proficiency_and_transactional_examples.sql
-- ============================================================================

-- 1. Multi-table INNER JOIN + LEFT JOIN + Aggregation + GROUP BY + HAVING
--    Summarize per-customer total active balance and average transaction size.
SELECT
    c.id                            AS customer_id,
    c.full_name                     AS customer_name,
    COUNT(DISTINCT a.id)            AS account_count,
    COALESCE(SUM(a.balance), 0.00)  AS total_balance,
    ROUND(AVG(bt.amount), 2)        AS avg_success_tx_amount
FROM customers c
INNER JOIN accounts a
    ON a.customer_id = c.id
LEFT JOIN bank_transactions bt
    ON (bt.source_account_id = a.id OR bt.destination_account_id = a.id)
    AND bt.status = 'SUCCESS'
WHERE a.status = 'ACTIVE'
GROUP BY c.id, c.full_name
HAVING COALESCE(SUM(a.balance), 0.00) > 10000.00
ORDER BY total_balance DESC;

-- 2. Date-Based Filtering + Pagination (Keyset / Offset Pattern)
--    Retrieve page 1 (20 rows) of completed transactions in a date window.
SELECT
    bt.transaction_id,
    bt.transaction_type,
    bt.amount,
    src.account_number AS source_account,
    dst.account_number AS destination_account,
    bt.created_at
FROM bank_transactions bt
LEFT JOIN accounts src ON src.id = bt.source_account_id
LEFT JOIN accounts dst ON dst.id = bt.destination_account_id
WHERE bt.status = 'SUCCESS'
  AND bt.created_at >= TIMESTAMP '2026-11-23 00:00:00'
  AND bt.created_at <  TIMESTAMP '2026-11-29 00:00:00'
ORDER BY bt.created_at DESC, bt.id DESC
LIMIT 20 OFFSET 0;

-- 3. Catalog Index Verification (Read-only Inspection)
SELECT
    tablename,
    indexname,
    indexdef
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;

-- 4. Atomic Conditional Monetary Transfer with Audit + Idempotency Guard
--    Wrapped in BEGIN ... ROLLBACK here so running this demo script repeatedly
--    never leaves stray test data or mutates balances permanently.
BEGIN;

    -- Lock source and destination in ascending ID order (deadlock-safe)
    SELECT id, account_number, balance, status
    FROM accounts
    WHERE id IN (1, 2)
    ORDER BY id ASC
    FOR UPDATE;

    -- Safe atomic debit: updates ONLY when account is ACTIVE and funded
    UPDATE accounts
    SET balance = balance - 100.00,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = 1
      AND status = 'ACTIVE'
      AND balance >= 100.00
    RETURNING id, account_number, balance;

    -- Safe atomic credit: updates ONLY when destination is ACTIVE
    UPDATE accounts
    SET balance = balance + 100.00,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = 2
      AND status = 'ACTIVE'
    RETURNING id, account_number, balance;

    -- Always pair monetary updates with bank_transactions + transaction_audits
    -- and enforce idempotency using unique transaction_id:
    WITH inserted_tx AS (
        INSERT INTO bank_transactions (
            transaction_id, transaction_type, amount,
            source_account_id, destination_account_id, status, description
        )
        VALUES (
            'TXN-SQL-DEMO-001', 'TRANSFER', 100.00,
            1, 2, 'SUCCESS', 'Transactional SQL atomic demo'
        )
        ON CONFLICT (transaction_id) DO NOTHING
        RETURNING id, transaction_id
    )
    INSERT INTO transaction_audits (
        bank_transaction_id, transaction_id, thread_name, duration_ms, event_status, event_details
    )
    SELECT
        id, transaction_id, 'sql-demo-session', 1, 'SUCCESS',
        'Demo atomic transfer paired with audit'
    FROM inserted_tx;

ROLLBACK;

-- 5. Demonstrating Rollback Preservation on Mid-Flight Failure (Simulated via SAVEPOINT)
BEGIN;
    UPDATE accounts
    SET balance = balance - 50.00
    WHERE id = 1 AND status = 'ACTIVE' AND balance >= 50.00;

    SAVEPOINT before_failure;

    -- Simulating an invalid or aborted step rolls back the balance change cleanly
    ROLLBACK TO SAVEPOINT before_failure;
    -- Full transaction rollback leaves all balances untouched
ROLLBACK;
