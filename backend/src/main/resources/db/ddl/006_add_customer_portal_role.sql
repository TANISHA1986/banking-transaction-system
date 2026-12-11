-- ============================================================================
-- 006: Add CUSTOMER Role & Customer Ownership Link (Safe Additive Migration)
-- ============================================================================
-- Runs strictly after 005_create_users.sql and is idempotent for both fresh
-- database initialization and repeated test/upgrade runs:
-- - Preserves all existing ADMIN and OPERATOR rows untouched
-- - Widens role check to ('ADMIN', 'OPERATOR', 'CUSTOMER')
-- - Adds nullable customer_id column + FK -> customers(id) ON DELETE RESTRICT
-- - Enforces 1:1 customer portal linkage for CUSTOMER users
-- ============================================================================

ALTER TABLE bank_users
    DROP CONSTRAINT IF EXISTS chk_bank_users_role;

ALTER TABLE bank_users
    ADD CONSTRAINT chk_bank_users_role
        CHECK (role IN ('ADMIN', 'OPERATOR', 'CUSTOMER'));

ALTER TABLE bank_users
    ADD COLUMN IF NOT EXISTS customer_id BIGINT;

ALTER TABLE bank_users
    DROP CONSTRAINT IF EXISTS fk_bank_users_customer;

ALTER TABLE bank_users
    ADD CONSTRAINT fk_bank_users_customer
        FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE RESTRICT;

ALTER TABLE bank_users
    DROP CONSTRAINT IF EXISTS chk_bank_users_customer_link;

ALTER TABLE bank_users
    ADD CONSTRAINT chk_bank_users_customer_link
        CHECK (role <> 'CUSTOMER' OR customer_id IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS uk_bank_users_customer_id
    ON bank_users (customer_id)
    WHERE customer_id IS NOT NULL;
