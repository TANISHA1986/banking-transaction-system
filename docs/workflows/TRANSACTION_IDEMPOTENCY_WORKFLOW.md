# Transaction Idempotency Verification Workflow

Documents BankCore's **two-tier idempotency mechanism** protecting deposits, withdrawals, transfers, and concurrent batch items against network retries and replay attacks.

---

## 1. Workflow Diagram

```mermaid
flowchart TD
    REQ["Client Submits Deposit / Withdraw / Transfer / Batch Item<br/>with optional transactionId"]
    CHECK_NULL{"transactionId == null?"}
    GEN["Generate TXN-UUID automatically"]
    TRIM{"Trim; blank or length > 64?"}
    TIER1{"Tier 1 Application Fast-Path:<br/>bankTransactionRepository.existsByTransactionId(txId)?"}
    LOCK_EXEC["Acquire Row Lock(s) & Mutate Account Balance(s)"]
    INSERT_TX["Tier 2 Database Authority:<br/>bankTransactionRepository.save(BankTransaction)"]
    UK{"uk_bank_transactions_transaction_id<br/>DataIntegrityViolationException?"}
    INSPECT["isDuplicateTransactionViolation(ex):<br/>Inspect getMostSpecificCause() for transaction_id"]
    THROW_DUP["Throw DuplicateTransactionException -> HTTP 409 Conflict<br/>(Outer TX rolls back; balance unmodified)"]
    COMMIT["Commit Transaction Once (201 Created)"]
    RETHROW["Rethrow Unrelated DB Error (500 / 409)"]

    REQ --> CHECK_NULL
    CHECK_NULL -->|Yes| GEN --> TIER1
    CHECK_NULL -->|No| TRIM
    TRIM -->|Invalid| E400["400 InvalidTransactionException"]
    TRIM -->|Valid| TIER1
    TIER1 -->|true: Already Exists| THROW_DUP
    TIER1 -->|false: Proceed| LOCK_EXEC --> INSERT_TX --> UK
    UK -->|No Violation| COMMIT
    UK -->|Violation| INSPECT
    INSPECT -->|Yes: transaction_id key| THROW_DUP
    INSPECT -->|No: Other constraint| RETHROW
```

---

## 2. Implementation Specification

- **Input:** Client-supplied `transactionId` (`@Size(max = 64)`) or omitted/`null` (auto-generated `"TXN-" + UUID.randomUUID()` by `TransactionService.resolveUniqueTransactionId`). Blank non-null strings (`"   "`) or length `> 64` are rejected immediately with `InvalidTransactionException`.
- **Tier 1 — Fast-Path Pre-Check (`TransactionService.resolveUniqueTransactionId`):**
  - Calls `bankTransactionRepository.existsByTransactionId(transactionId)` prior to acquiring row locks (`findByIdForUpdate`).
  - Logs `Duplicate transaction rejected result=REJECTED errorCategory=DUPLICATE_TRANSACTION` and throws `DuplicateTransactionException` (`409 Conflict`).
- **Tier 2 — Concurrent Race Authority (`TransactionRecordingService.saveBankTransaction`):**
  - When two threads pass `existsByTransactionId` simultaneously in concurrent traffic, PostgreSQL constraint `uk_bank_transactions_transaction_id UNIQUE (transaction_id)` permits strictly one `INSERT` and raises unique-key violation on the second.
  - `TransactionRecordingService.isDuplicateTransactionViolation(...)` walks `ex.getMostSpecificCause()` looking for `uk_bank_transactions_transaction_id` or `transaction_id`, converting genuine duplicate collisions into `DuplicateTransactionException` (`409 Conflict`) and rolling back any balance mutations made by the racing thread.
- **Database Interaction:**
  - Tier 1: Index probe on `uk_bank_transactions_transaction_id`.
  - Tier 2: Enforced by PostgreSQL B-tree unique index on commit/flush (`saveBankTransaction`).
- **Success Response:** First unique request executes once and returns HTTP `201 Created` (`SUCCESS`) or records original domain outcome.
- **Failure Responses:**
  - `400 Bad Request` on blank or `> 64`-char `transactionId`.
  - `409 Conflict` (`DuplicateTransactionException`) on repeat/concurrent duplicate submissions—original committed balance remains strictly unchanged (verified across 3 racing threads in `TransactionConcurrencyTest#concurrentDuplicateTransactionIds_ShouldAllowOnlyOne`).
