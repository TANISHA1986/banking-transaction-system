# Entity-Relationship (ER) Diagram

## 1. Overview

This ER diagram documents the **exact implemented PostgreSQL schema** across `database/ddl/000_complete_schema.sql` and modular DDL scripts `001`–`006`, matched 1:1 against the JPA entities under `com.newgen.banking.entity` (`hibernate.ddl-auto=validate` in `application-test.properties`).

All six persistent tables (`customers`, `accounts`, `bank_transactions`, `transaction_audits`, `failed_transactions`, `bank_users`) and PostgreSQL sequence `account_number_seq` are included below without invented columns or relationships.

---

## 2. Complete Mermaid ER Diagram

```mermaid
erDiagram
    CUSTOMERS ||--o{ ACCOUNTS : "1 : N owns"
    CUSTOMERS ||--o| BANK_USERS : "1 : 0..1 portal identity"
    ACCOUNTS ||--o{ BANK_TRANSACTIONS : "1 : N source_account_id"
    ACCOUNTS ||--o{ BANK_TRANSACTIONS : "1 : N destination_account_id"
    BANK_TRANSACTIONS ||--o{ TRANSACTION_AUDITS : "1 : N audit events"
    BANK_TRANSACTIONS ||--o| FAILED_TRANSACTIONS : "1 : 0..1 failure detail"

    CUSTOMERS {
        BIGINT id PK "IDENTITY"
        VARCHAR_100 full_name "NOT NULL"
        VARCHAR_150 email UK "NOT NULL UNIQUE + LOWER(email) UK"
        VARCHAR_15 phone "NULLABLE"
        TIMESTAMP created_at "NOT NULL DEFAULT CURRENT_TIMESTAMP"
    }

    BANK_USERS {
        BIGINT id PK "IDENTITY"
        VARCHAR_64 username UK "NOT NULL UNIQUE + LOWER(username) UK"
        VARCHAR_100 full_name "NOT NULL"
        VARCHAR_150 email UK "NOT NULL UNIQUE + LOWER(email) UK"
        VARCHAR_100 password_hash "NOT NULL (BCrypt)"
        VARCHAR_20 role "CHECK (ADMIN, OPERATOR, CUSTOMER)"
        BIGINT customer_id FK "NULLABLE UNIQUE WHERE NOT NULL -> customers(id)"
        BOOLEAN enabled "NOT NULL DEFAULT TRUE"
        BIGINT token_version "NOT NULL DEFAULT 1 CHECK (>= 1)"
        TIMESTAMP created_at "NOT NULL DEFAULT CURRENT_TIMESTAMP"
        TIMESTAMP updated_at "NOT NULL DEFAULT CURRENT_TIMESTAMP"
    }

    ACCOUNTS {
        BIGINT id PK "IDENTITY"
        VARCHAR_20 account_number UK "NOT NULL UNIQUE (NG + account_number_seq)"
        BIGINT customer_id FK "NOT NULL -> customers(id) RESTRICT"
        VARCHAR_20 account_type "CHECK (SAVINGS, CURRENT)"
        NUMERIC_19_2 balance "NOT NULL DEFAULT 0.00 CHECK (>= 0)"
        VARCHAR_20 status "CHECK (ACTIVE, INACTIVE, FROZEN)"
        TIMESTAMP created_at "NOT NULL DEFAULT CURRENT_TIMESTAMP"
        TIMESTAMP updated_at "NOT NULL DEFAULT CURRENT_TIMESTAMP"
    }

    BANK_TRANSACTIONS {
        BIGINT id PK "IDENTITY"
        VARCHAR_64 transaction_id UK "NOT NULL UNIQUE (Idempotency Key)"
        VARCHAR_20 transaction_type "CHECK (DEPOSIT, WITHDRAWAL, TRANSFER)"
        NUMERIC_19_2 amount "NOT NULL CHECK (> 0)"
        BIGINT source_account_id FK "NULLABLE -> accounts(id) RESTRICT"
        BIGINT destination_account_id FK "NULLABLE -> accounts(id) RESTRICT"
        VARCHAR_20 status "CHECK (SUCCESS, FAILED, REJECTED)"
        VARCHAR_255 description "NULLABLE"
        VARCHAR_500 failure_reason "NULLABLE"
        TIMESTAMP created_at "NOT NULL DEFAULT CURRENT_TIMESTAMP"
    }

    TRANSACTION_AUDITS {
        BIGINT id PK "IDENTITY"
        BIGINT bank_transaction_id FK "NOT NULL -> bank_transactions(id) CASCADE"
        VARCHAR_64 transaction_id "NOT NULL"
        TIMESTAMP event_timestamp "NOT NULL DEFAULT CURRENT_TIMESTAMP"
        VARCHAR_100 thread_name "NOT NULL"
        BIGINT duration_ms "NOT NULL DEFAULT 0 CHECK (>= 0)"
        VARCHAR_20 event_status "CHECK (SUCCESS, FAILED, REJECTED)"
        VARCHAR_500 event_details "NULLABLE"
    }

    FAILED_TRANSACTIONS {
        BIGINT id PK "IDENTITY"
        BIGINT bank_transaction_id FK "NOT NULL UNIQUE -> bank_transactions(id) CASCADE"
        VARCHAR_64 transaction_id "NOT NULL"
        VARCHAR_100 error_category "NOT NULL"
        VARCHAR_500 failure_reason "NOT NULL"
        TIMESTAMP failed_at "NOT NULL DEFAULT CURRENT_TIMESTAMP"
    }
```

---

## 3. Plain-Language Explanation of Entities & Relationships

1. **`customers` (Customer Master Profile):** Stores the legal name, unique email address (with both exact unique constraint and case-insensitive `uk_customers_email_lower` index), and optional phone number for every banking customer.
2. **`bank_users` (Authentication & RBAC Principal, `005` + `006`):** Stores login credentials (`username`, BCrypt `password_hash`), role (`ADMIN`, `OPERATOR`, or `CUSTOMER`), account status (`enabled`), and revocation counter (`token_version`).
   - **Customer 1:1 Ownership Link:** `bank_users.customer_id` references `customers(id)` (`ON DELETE RESTRICT`). A partial unique index (`uk_bank_users_customer_id WHERE customer_id IS NOT NULL`) guarantees at most one portal login per customer, while `chk_bank_users_customer_link` (`role <> 'CUSTOMER' OR customer_id IS NOT NULL`) guarantees every `CUSTOMER` login is bound to a real customer profile (`ADMIN`/`OPERATOR` logins keep `customer_id = NULL`).
3. **`accounts` (Monetary Accounts, `002`):** Each customer can own zero or more accounts (`1:N` via `fk_accounts_customer`). Account numbers are generated sequentially via PostgreSQL `account_number_seq` (`START WITH 1000000001`, formatted `NG000...`). Database `CHECK` constraints forbid negative balances (`balance >= 0`) and constrain types (`SAVINGS`/`CURRENT`) and statuses (`ACTIVE`/`INACTIVE`/`FROZEN`).
4. **`bank_transactions` (Immutable Ledger Record, `003`):** Named `bank_transactions` to avoid PostgreSQL's reserved `transaction` keyword. Stores every attempted `DEPOSIT`, `WITHDRAWAL`, and `TRANSFER` keyed uniquely by `transaction_id` (`uk_bank_transactions_transaction_id`) for idempotency.
   - Connects to `accounts` twice (`source_account_id` and `destination_account_id`), enforcing `ON DELETE RESTRICT`, non-self-transfers (`chk_bank_transactions_distinct_accounts`), and valid endpoint nullability for `SUCCESS` rows (`chk_bank_transactions_success_accounts`: deposits have null source & non-null destination; withdrawals have non-null source & null destination; transfers require both).
5. **`transaction_audits` (Execution Telemetry Log, `003`):** Has a `1:N` relationship (`fk_transaction_audits_tx` with `ON DELETE CASCADE`) to `bank_transactions`. Records the executing thread name (`txn-worker-*` or HTTP worker), execution latency (`duration_ms >= 0`), outcome status, and descriptive audit details for both successful and failed attempts.
6. **`failed_transactions` (Categorized Failure Register, `003`):** Has a strict `1:0..1` relationship (`uk_failed_transactions_bank_tx` + `ON DELETE CASCADE`) with `bank_transactions`. Populated only for `FAILED` or `REJECTED` transactions (`INSUFFICIENT_BALANCE`, `INACTIVE_ACCOUNT`, `ACCOUNT_NOT_FOUND`), storing the normalized `error_category` and `failure_reason`.
