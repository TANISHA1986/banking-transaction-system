# Database Entity-Relationship (ER) Diagram

## 1. Overview

The database schema for the **BankCore Banking Transaction Processing System** is implemented in PostgreSQL (`database/ddl/000_complete_schema.sql` and modular migrations `001`–`007`) and validated 1:1 against JPA entities (`spring.jpa.hibernate.ddl-auto=validate`). It enforces ACID consistency, pessimistic row locking, idempotency, RBAC ownership isolation, and full auditability across **7 persistent tables** and PostgreSQL sequence `account_number_seq`.

---

## 2. Entity-Relationship Diagram

The diagram below uses a compact **top-to-bottom (`TB`)** layout arranged along the core customer-to-transaction lifecycle to avoid horizontal stretching and minimize crossing relationship lines.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#F8FAFC', 'primaryBorderColor': '#1E3A5F', 'primaryTextColor': '#0F172A', 'lineColor': '#334155', 'secondaryColor': '#EFF6FF', 'tertiaryColor': '#FFFFFF', 'fontSize': '13px'}, 'er': {'layoutDirection': 'TB', 'minEntityWidth': 115, 'minEntityHeight': 70, 'entityPadding': 12}}}%%
erDiagram
    CUSTOMERS |o--o| BANK_USERS : "portal login"
    CUSTOMERS ||--o{ ACCOUNT_OPENING_REQUESTS : "submits"
    BANK_USERS |o--o{ ACCOUNT_OPENING_REQUESTS : "reviews"

    CUSTOMERS ||--o{ ACCOUNTS : "owns"
    ACCOUNT_OPENING_REQUESTS |o--o| ACCOUNTS : "creates"

    ACCOUNTS |o--o{ BANK_TRANSACTIONS : "debits (source)"
    ACCOUNTS |o--o{ BANK_TRANSACTIONS : "credits (dest)"

    BANK_TRANSACTIONS ||--o{ TRANSACTION_AUDITS : "logs events"
    BANK_TRANSACTIONS ||--o| FAILED_TRANSACTIONS : "failure detail"

    CUSTOMERS {
        BIGINT id PK "IDENTITY"
        VARCHAR full_name "NOT NULL"
        VARCHAR email UK "UNIQUE, LOWER UK"
        VARCHAR phone "NULLABLE"
        TIMESTAMP created_at "NOT NULL"
    }

    BANK_USERS {
        BIGINT id PK "IDENTITY"
        BIGINT customer_id FK "NULLABLE, UNIQUE"
        VARCHAR username UK "UNIQUE, LOWER UK"
        VARCHAR email UK "UNIQUE, LOWER UK"
        VARCHAR full_name "NOT NULL"
        VARCHAR password_hash "BCrypt"
        VARCHAR role "ADMIN|OPERATOR|CUSTOMER"
        BOOLEAN enabled "DEFAULT TRUE"
        BIGINT token_version "DEFAULT 1 (>= 1)"
        TIMESTAMP created_at "NOT NULL"
        TIMESTAMP updated_at "NOT NULL"
    }

    ACCOUNT_OPENING_REQUESTS {
        BIGINT id PK "IDENTITY"
        VARCHAR request_id UK "NOT NULL"
        BIGINT customer_id FK "NOT NULL"
        BIGINT reviewed_by FK "NULLABLE"
        BIGINT created_account_id FK "NULLABLE, UNIQUE"
        VARCHAR account_type "SAVINGS|CURRENT"
        NUMERIC initial_balance ">= 0"
        VARCHAR status "PENDING|APPROVED|REJECTED"
        VARCHAR rejection_reason "NULLABLE"
        VARCHAR notification_status "N/A|PENDING|SENT|FAILED"
        TIMESTAMP requested_at "NOT NULL"
        TIMESTAMP reviewed_at "NULLABLE"
    }

    ACCOUNTS {
        BIGINT id PK "IDENTITY"
        VARCHAR account_number UK "NG + seq"
        BIGINT customer_id FK "NOT NULL"
        VARCHAR account_type "SAVINGS|CURRENT"
        NUMERIC balance ">= 0, DEFAULT 0"
        VARCHAR status "ACTIVE|INACTIVE|FROZEN"
        TIMESTAMP created_at "NOT NULL"
        TIMESTAMP updated_at "NOT NULL"
    }

    BANK_TRANSACTIONS {
        BIGINT id PK "IDENTITY"
        VARCHAR transaction_id UK "Idempotency Key"
        BIGINT source_account_id FK "NULL on DEPOSIT"
        BIGINT destination_account_id FK "NULL on WITHDRAWAL"
        VARCHAR transaction_type "DEPOSIT|WITHDRAWAL|TRANSFER"
        NUMERIC amount "> 0"
        VARCHAR status "SUCCESS|FAILED|REJECTED"
        VARCHAR description "NULLABLE"
        VARCHAR failure_reason "NULLABLE"
        TIMESTAMP created_at "NOT NULL"
    }

    TRANSACTION_AUDITS {
        BIGINT id PK "IDENTITY"
        BIGINT bank_transaction_id FK "NOT NULL, CASCADE"
        VARCHAR transaction_id "NOT NULL"
        VARCHAR thread_name "NOT NULL"
        BIGINT duration_ms ">= 0"
        VARCHAR event_status "SUCCESS|FAILED|REJECTED"
        VARCHAR event_details "NULLABLE"
        TIMESTAMP event_timestamp "NOT NULL"
    }

    FAILED_TRANSACTIONS {
        BIGINT id PK "IDENTITY"
        BIGINT bank_transaction_id FK "UNIQUE, CASCADE"
        VARCHAR transaction_id "NOT NULL"
        VARCHAR error_category "NOT NULL"
        VARCHAR failure_reason "NOT NULL"
        TIMESTAMP failed_at "NOT NULL"
    }
```

---

## 3. Core Relationship Summary

| Cluster | Relationship | Cardinality | Database Enforcement |
|---|---|---|---|
| **Identity & Portal Auth** | `customers` ↔ `bank_users` | `0..1 : 0..1` | `fk_bank_users_customer` + partial `uk_bank_users_customer_id` (`WHERE customer_id IS NOT NULL`). `CUSTOMER` logins must link to a customer (`chk_bank_users_customer_link`); `ADMIN`/`OPERATOR` staff keep `customer_id = NULL`. |
| **Account Onboarding** | `customers` → `account_opening_requests` | `1 : 0..N` | `fk_aor_customer` (`ON DELETE RESTRICT`) + partial `uk_aor_customer_type_pending` preventing duplicate `PENDING` requests per `(customer_id, account_type)`. |
| **Admin Review** | `bank_users` → `account_opening_requests` | `0..1 : 0..N` | `fk_aor_reviewed_by` references the reviewing `ADMIN` user (`NULL` while `PENDING`). |
| **Approved Account Link** | `account_opening_requests` ↔ `accounts` | `0..1 : 0..1` | `fk_aor_created_account` + `uk_account_opening_requests_created_account` (`UNIQUE`), ensuring one request creates at most one bank account upon `APPROVED`. |
| **Account Ownership** | `customers` → `accounts` | `1 : 0..N` | `fk_accounts_customer` (`ON DELETE RESTRICT`). Account numbers come from PostgreSQL `account_number_seq` (`START WITH 1000000001`). |
| **Ledger Entries** | `accounts` → `bank_transactions` | `0..1 : 0..N` (x2) | `fk_bank_transactions_source_account` and `fk_bank_transactions_dest_account` (`ON DELETE RESTRICT`), with `chk_bank_transactions_distinct_accounts` and `chk_bank_transactions_success_accounts`. |
| **Execution Telemetry** | `bank_transactions` → `transaction_audits` | `1 : 0..N` | `fk_transaction_audits_tx` (`ON DELETE CASCADE`), capturing thread name and execution duration (`ms`). |
| **Failure Registry** | `bank_transactions` → `failed_transactions` | `1 : 0..1` | `fk_failed_transactions_tx` + `uk_failed_transactions_bank_tx` (`ON DELETE CASCADE`), recording categorized failure metrics. |

---

## 4. Table Catalog & Constraint Specifications

### 4.1 `customers`
*DDL Source: `database/ddl/001_create_customers.sql`*

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| `id` | `BIGINT` | `PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY` | Surrogate primary key. |
| `full_name` | `VARCHAR(100)` | `NOT NULL` | Customer legal full name. |
| `email` | `VARCHAR(150)` | `NOT NULL, UNIQUE` | Unique customer email address. |
| `phone` | `VARCHAR(15)` | `NULL` | Optional contact telephone number. |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | System creation timestamp. |

**Indexes:**
- `customers_pkey` on `(id)`
- `customers_email_key` on `(email)` (Unique)
- `uk_customers_email_lower` on `(LOWER(email))` (Unique, case-insensitive)
- `idx_customers_full_name` on `(full_name)`

---

### 4.2 `bank_users`
*DDL Source: `database/ddl/005_create_users.sql`, `database/ddl/006_add_customer_portal_role.sql`*

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| `id` | `BIGINT` | `PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY` | User surrogate primary key. |
| `username` | `VARCHAR(64)` | `NOT NULL, UNIQUE (uk_bank_users_username)` | Unique login handle. |
| `full_name` | `VARCHAR(100)` | `NOT NULL` | Display name for portal topbar and audit attribution. |
| `email` | `VARCHAR(150)` | `NOT NULL, UNIQUE (uk_bank_users_email)` | Unique login/contact email. |
| `password_hash` | `VARCHAR(100)` | `NOT NULL` | BCrypt-hashed credential (never stored in plaintext). |
| `role` | `VARCHAR(20)` | `NOT NULL, CHECK (role IN ('ADMIN', 'OPERATOR', 'CUSTOMER'))` | RBAC authority tier. |
| `customer_id` | `BIGINT` | `NULL, FK -> customers(id) ON DELETE RESTRICT` | Required for `CUSTOMER` role (`chk_bank_users_customer_link`); `NULL` for staff. |
| `enabled` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Account active flag. |
| `token_version` | `BIGINT` | `NOT NULL DEFAULT 1, CHECK (token_version >= 1)` | Incremented on logout/password change to revoke prior JWTs. |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Creation timestamp. |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last update timestamp. |

**Indexes:**
- `bank_users_pkey` on `(id)`
- `uk_bank_users_username` / `uk_bank_users_username_lower` on `(LOWER(username))` (Unique)
- `uk_bank_users_email` / `uk_bank_users_email_lower` on `(LOWER(email))` (Unique)
- `uk_bank_users_customer_id` on `(customer_id) WHERE customer_id IS NOT NULL` (Unique partial)
- `idx_bank_users_role_enabled` on `(role, enabled)`

---

### 4.3 `account_opening_requests`
*DDL Source: `database/ddl/007_create_account_opening_requests.sql`*

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| `id` | `BIGINT` | `PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY` | Request surrogate primary key. |
| `request_id` | `VARCHAR(64)` | `NOT NULL, UNIQUE (uk_account_opening_requests_request_id)` | Public unique request reference (e.g. `REQ-...`). |
| `customer_id` | `BIGINT` | `NOT NULL, FK -> customers(id) ON DELETE RESTRICT` | Requesting customer. |
| `account_type` | `VARCHAR(20)` | `NOT NULL, CHECK (account_type IN ('SAVINGS', 'CURRENT'))` | Requested account classification. |
| `initial_balance` | `NUMERIC(19, 2)` | `NOT NULL DEFAULT 0.00, CHECK (initial_balance >= 0)` | Requested opening balance credited upon approval. |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'PENDING', CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'))` | Approval workflow status. |
| `rejection_reason` | `VARCHAR(500)` | `NULL` | Admin justification stored when `REJECTED`. |
| `requested_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Submission timestamp. |
| `reviewed_at` | `TIMESTAMP` | `NULL` | Approval or rejection timestamp. |
| `reviewed_by` | `BIGINT` | `NULL, FK -> bank_users(id) ON DELETE RESTRICT` | Reviewing administrator user ID. |
| `created_account_id` | `BIGINT` | `NULL, UNIQUE (uk_account_opening_requests_created_account), FK -> accounts(id) ON DELETE RESTRICT` | Newly provisioned account on `APPROVED`. |
| `notification_status` | `VARCHAR(30)` | `NOT NULL DEFAULT 'NOT_APPLICABLE', CHECK (IN ('NOT_APPLICABLE', 'PENDING', 'SENT', 'FAILED'))` | Email delivery status for customer notification. |
| `notification_error` | `VARCHAR(500)` | `NULL` | Safe summary if SMTP delivery fails. |
| `notification_sent_at` | `TIMESTAMP` | `NULL` | Timestamp of successful email delivery. |

**Indexes:**
- `account_opening_requests_pkey` on `(id)`
- `uk_account_opening_requests_request_id` on `(request_id)` (Unique)
- `uk_account_opening_requests_created_account` on `(created_account_id)` (Unique)
- `uk_aor_customer_type_pending` on `(customer_id, account_type) WHERE status = 'PENDING'` (Unique partial)
- `idx_aor_customer_id` on `(customer_id, requested_at DESC)`
- `idx_aor_status_requested_at` on `(status, requested_at DESC)`

---

### 4.4 `accounts`
*DDL Source: `database/ddl/002_create_accounts.sql`*

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| `id` | `BIGINT` | `PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY` | Account surrogate identifier (used for row locking). |
| `account_number` | `VARCHAR(20)` | `NOT NULL, UNIQUE (uk_accounts_account_number)` | Business account number (`NG` + `account_number_seq`). |
| `customer_id` | `BIGINT` | `NOT NULL, FK -> customers(id) ON DELETE RESTRICT` | Foreign key referencing account owner. |
| `account_type` | `VARCHAR(20)` | `NOT NULL, CHECK (account_type IN ('SAVINGS', 'CURRENT'))` | Supported account classification. |
| `balance` | `NUMERIC(19, 2)` | `NOT NULL DEFAULT 0.00, CHECK (balance >= 0)` | High-precision monetary balance (never negative). |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'ACTIVE', CHECK (status IN ('ACTIVE', 'INACTIVE', 'FROZEN'))` | Current lifecycle state. |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Account opening timestamp. |
| `updated_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last balance mutation timestamp. |

**Indexes:**
- `accounts_pkey` on `(id)`
- `uk_accounts_account_number` on `(account_number)` (Unique)
- `idx_accounts_customer_id` on `(customer_id)`
- `idx_accounts_status` on `(status)`

---

### 4.5 `bank_transactions`
*DDL Source: `database/ddl/003_create_transactions.sql`*

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| `id` | `BIGINT` | `PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY` | Transaction internal record ID. |
| `transaction_id` | `VARCHAR(64)` | `NOT NULL, UNIQUE (uk_bank_transactions_transaction_id)` | Client/system idempotency key. |
| `transaction_type` | `VARCHAR(20)` | `NOT NULL, CHECK (transaction_type IN ('DEPOSIT', 'WITHDRAWAL', 'TRANSFER'))` | Financial operation type. |
| `amount` | `NUMERIC(19, 2)` | `NOT NULL, CHECK (amount > 0)` | Strictly positive transaction value. |
| `source_account_id` | `BIGINT` | `NULL, FK -> accounts(id) ON DELETE RESTRICT` | Debited account (`NULL` for `DEPOSIT`). |
| `destination_account_id` | `BIGINT` | `NULL, FK -> accounts(id) ON DELETE RESTRICT` | Credited account (`NULL` for `WITHDRAWAL`). |
| `status` | `VARCHAR(20)` | `NOT NULL, CHECK (status IN ('SUCCESS', 'FAILED', 'REJECTED'))` | Outcome status. |
| `description` | `VARCHAR(255)` | `NULL` | Transaction narrative or description. |
| `failure_reason` | `VARCHAR(500)` | `NULL` | Detailed reason if failed or rejected. |
| `created_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Submission timestamp. |

**Integrity Checks:**
- `chk_bank_transactions_distinct_accounts`: `source_account_id IS NULL OR destination_account_id IS NULL OR source_account_id <> destination_account_id`. Prevents transferring funds from an account to itself.
- `chk_bank_transactions_success_accounts`: enforces valid account presence/nullability per `transaction_type` when `status = 'SUCCESS'`, while allowing missing-account `FAILED`/`REJECTED` audit records.

**Indexes:**
- `bank_transactions_pkey` on `(id)`
- `uk_bank_transactions_transaction_id` on `(transaction_id)` (Unique)
- `idx_bank_transactions_source_account_id` on `(source_account_id)`
- `idx_bank_transactions_dest_account_id` on `(destination_account_id)`
- `idx_bank_transactions_status` on `(status)`
- `idx_bank_transactions_created_at` on `(created_at)`
- `idx_bank_transactions_status_created_type` on `(status, created_at, transaction_type) INCLUDE (amount)` (from `004_performance_indexes.sql`)

---

### 4.6 `transaction_audits`
*DDL Source: `database/ddl/003_create_transactions.sql`*

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| `id` | `BIGINT` | `PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY` | Audit log surrogate key. |
| `bank_transaction_id` | `BIGINT` | `NOT NULL, FK -> bank_transactions(id) ON DELETE CASCADE` | Parent transaction reference. |
| `transaction_id` | `VARCHAR(64)` | `NOT NULL` | Redundant business identifier for fast audit indexing. |
| `event_timestamp` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Exact time audit log was written. |
| `thread_name` | `VARCHAR(100)` | `NOT NULL` | Worker thread name (e.g. `txn-worker-1`). |
| `duration_ms` | `BIGINT` | `NOT NULL DEFAULT 0, CHECK (duration_ms >= 0)` | Processing execution duration in milliseconds. |
| `event_status` | `VARCHAR(20)` | `NOT NULL, CHECK (event_status IN ('SUCCESS', 'FAILED', 'REJECTED'))` | Execution status. |
| `event_details` | `VARCHAR(500)` | `NULL` | Narrative execution summary. |

**Indexes:**
- `transaction_audits_pkey` on `(id)`
- `idx_transaction_audits_bank_tx_id` on `(bank_transaction_id)`
- `idx_transaction_audits_transaction_id` on `(transaction_id)`
- `idx_transaction_audits_event_timestamp` on `(event_timestamp)`

---

### 4.7 `failed_transactions`
*DDL Source: `database/ddl/003_create_transactions.sql`*

| Column | Data Type | Constraints | Description |
|---|---|---|---|
| `id` | `BIGINT` | `PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY` | Primary key. |
| `bank_transaction_id` | `BIGINT` | `NOT NULL, UNIQUE (uk_failed_transactions_bank_tx), FK -> bank_transactions(id) ON DELETE CASCADE` | 1:1 link to failed `bank_transactions` record. |
| `transaction_id` | `VARCHAR(64)` | `NOT NULL` | Business transaction ID. |
| `error_category` | `VARCHAR(100)` | `NOT NULL` | Categorized error code (`INSUFFICIENT_BALANCE`, `INACTIVE_ACCOUNT`, `ACCOUNT_NOT_FOUND`, etc.). |
| `failure_reason` | `VARCHAR(500)` | `NOT NULL` | Human-readable explanation. |
| `failed_at` | `TIMESTAMP` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Failure occurrence timestamp. |

**Indexes:**
- `failed_transactions_pkey` on `(id)`
- `uk_failed_transactions_bank_tx` on `(bank_transaction_id)` (Unique)
- `idx_failed_transactions_transaction_id` on `(transaction_id)`
- `idx_failed_transactions_error_category` on `(error_category)`
- `idx_failed_transactions_failed_at` on `(failed_at)`
- `idx_failed_transactions_category_reason` on `(error_category, failure_reason)` (from `004_performance_indexes.sql`)
