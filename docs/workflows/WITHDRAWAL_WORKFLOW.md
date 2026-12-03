# Withdrawal Workflow & Insufficient Balance Handling

Documents **withdrawal execution** (`POST /api/transactions/withdraw` and `POST /api/customer/transactions/withdraw`) with pessimistic row locking and negative-balance prevention.

---

## 1. Workflow Diagram

```mermaid
flowchart TD
    REQ["POST WithdrawalRequest<br/>(transactionId?, accountId, amount, description?)"]
    OWNER{"Customer Portal?<br/>Verify account belongs to JWT customerId"}
    VAL["Validate accountId > 0, amount > 0 (<= 2 decimals)<br/>Check Idempotency (existsByTransactionId)"]
    LOCK["SELECT ... FROM accounts WHERE id = :id FOR UPDATE<br/>(LockModeType.PESSIMISTIC_WRITE)"]
    EXISTS{"Account exists & ACTIVE?"}
    BAL{"source.balance >= amount?"}
    DEBIT["source.balance = source.balance - amount<br/>accountRepository.save(source)"]
    REC_OK["recorder.recordSuccess (Propagation.REQUIRED)<br/>INSERT bank_transactions (SUCCESS) + transaction_audits"]
    COMMIT["Commit Outer @Transactional -> 201 Created"]
    REC_FAIL["recorder.recordFailure (Propagation.REQUIRES_NEW)<br/>Commit bank_transactions (FAILED), audit, failed_transactions (INSUFFICIENT_BALANCE)"]
    ROLLBACK["Rollback Outer Transaction (Balance unmodified, Lock released)"]
    E422["422 Unprocessable Content: InsufficientBalanceException"]
    REC_REJ["recorder.recordFailure (REQUIRES_NEW, status=REJECTED) + Outer Rollback"]

    REQ --> OWNER
    OWNER -->|Not Owner| E403["403 Forbidden"]
    OWNER -->|OK| VAL --> LOCK --> EXISTS
    EXISTS -->|Missing / INACTIVE / FROZEN| REC_REJ
    EXISTS -->|ACTIVE| BAL
    BAL -->|Yes| DEBIT --> REC_OK --> COMMIT
    BAL -->|No| REC_FAIL --> ROLLBACK --> E422
```

---

## 2. Implementation Specification

- **Input (`WithdrawalRequest`):** `transactionId` (optional, max 64 chars), `accountId` (`@NotNull`, `@Positive`), `amount` (`@NotNull`, `>= 0.01`, max 2 decimals), `description` (optional, max 255 chars).
- **Validation:**
  - Customer route checks ownership (`requireOwnedAccount`).
  - `TransactionService.withdraw` validates positive ID, decimal scale `<= 2`, and idempotency key uniqueness.
- **Processing & Database Interaction:**
  - Acquires `SELECT ... FOR UPDATE` row lock before reading `source.getBalance()`, ensuring concurrent withdrawals serialize in PostgreSQL (`READ COMMITTED` + X-lock prevents phantom balance reads).
  - If `source.getStatus() != ACTIVE` $\rightarrow$ records `REJECTED` (`INACTIVE_ACCOUNT`) via `REQUIRES_NEW`, rolls back outer TX, throws `InactiveAccountException` (`409`).
  - If `source.getBalance().compareTo(amount) < 0` $\rightarrow$ calls `recorder.recordFailure(..., TransactionStatus.FAILED, "INSUFFICIENT_BALANCE", ...)` inside `REQUIRES_NEW`, rolls back outer TX (balance stays untouched), throws `InsufficientBalanceException`.
  - Database-level backup invariant `chk_accounts_balance_non_negative CHECK (balance >= 0)` also prevents negative storage.
  - Otherwise deducts `amount`, saves `source`, and commits `SUCCESS` ledger + audit atomically.
- **Success Response:** HTTP `201 Created` `TransactionResponse` (`status = SUCCESS`, `sourceAccountNumber`).
- **Failure Responses:**
  - `400 Bad Request` (`VALIDATION_ERROR` / `INVALID_TRANSACTION`).
  - `403 Forbidden` (customer withdrawing from unowned account).
  - `404 Not Found` (`ACCOUNT_NOT_FOUND`).
  - `409 Conflict` (`DUPLICATE_TRANSACTION` or `INACTIVE_ACCOUNT`).
  - `422 Unprocessable Content` (`InsufficientBalanceException` — surfaced clearly on frontend `PaymentOperationWorkbench`).
