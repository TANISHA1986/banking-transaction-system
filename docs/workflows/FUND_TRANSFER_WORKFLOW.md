# Fund Transfer Workflow (Deadlock-Safe)

Documents **atomic account-to-account transfers** (`POST /api/transactions/transfer` and `POST /api/customer/transactions/transfer`) using ascending primary-key lock ordering to eliminate deadlocks.

---

## 1. Workflow Diagram

```mermaid
flowchart TD
    REQ["POST TransferRequest<br/>(transactionId?, sourceAccountId, destinationAccountId, amount, description?)"]
    SELF{"sourceAccountId == destinationAccountId?"}
    OWNER{"Customer Portal?<br/>Verify sourceAccountId belongs to JWT customerId"}
    VAL["Validate IDs > 0, amount > 0 (<= 2 decimals), Idempotency check"]
    SORT["Compute orderedIds = [min(srcId, dstId), max(srcId, dstId)]"]
    LOCK2["AccountRepository.findByIdsForUpdate(orderedIds)<br/>SELECT a FROM accounts WHERE id IN (:ids) ORDER BY id ASC FOR UPDATE"]
    FOUND{"Both source & destination exist?"}
    ACTIVE{"Both accounts ACTIVE?"}
    BAL{"source.balance >= amount?"}
    MUTATE["source -= amount; destination += amount<br/>Save both accounts"]
    REC_OK["recorder.recordSuccess (Propagation.REQUIRED)<br/>INSERT bank_transactions (TRANSFER, SUCCESS) + transaction_audits"]
    COMMIT["Commit Outer @Transactional Atomically -> 201 Created"]
    REC_FAIL["recorder.recordFailure (REQUIRES_NEW)<br/>Commit FAILED/REJECTED + Audit + FailedTransaction -> Rollback Outer"]

    REQ --> SELF
    SELF -->|Equal| E400["400 InvalidTransactionException"]
    SELF -->|Distinct| OWNER
    OWNER -->|Not Owner| E403["403 Forbidden"]
    OWNER -->|OK| VAL --> SORT --> LOCK2 --> FOUND
    FOUND -->|Missing| REC_FAIL
    FOUND -->|Found Both| ACTIVE
    ACTIVE -->|Either Non-ACTIVE| REC_FAIL
    ACTIVE -->|Both ACTIVE| BAL
    BAL -->|Insufficient| REC_FAIL
    BAL -->|Sufficient| MUTATE --> REC_OK --> COMMIT
```

---

## 2. Implementation Specification

- **Input (`TransferRequest`):**
  - `transactionId` (optional, max 64 chars)
  - `sourceAccountId` (`@NotNull`, `@Positive`)
  - `destinationAccountId` (`@NotNull`, `@Positive`)
  - `amount` (`@NotNull`, `>= 0.01`, max 2 decimals)
  - `description` (optional, max 255 chars)
- **Validation:**
  - Rejects `sourceAccountId.equals(destinationAccountId)` before touching the database (`InvalidTransactionException` $\rightarrow$ `400`).
  - Customer portal (`CustomerPortalService.transferFromOwnAccount`) enforces ownership on `sourceAccountId` while allowing atomic transfers to valid active destination accounts.
- **Processing & Deadlock Prevention:**
  - Always acquires PostgreSQL `FOR UPDATE` row locks in **ascending `id` order** (`Math.min(src, dst)` then `Math.max(src, dst)` via `ORDER BY a.id ASC`). Concurrent opposite transfers (`10 -> 20` and `20 -> 10`) always lock `10` first, eliminating circular-wait deadlocks mathematically.
  - Verifies both accounts exist (`ACCOUNT_NOT_FOUND` $\rightarrow$ `404`), both are `ACTIVE` (`INACTIVE_ACCOUNT` $\rightarrow$ `409`), and `source.balance >= amount` (`INSUFFICIENT_BALANCE` $\rightarrow$ `422`).
  - Debits source and credits destination in memory and saves both within one outer `@Transactional` boundary (`Conservation of Money`: $\Delta S + \Delta D = 0$).
- **Database Interaction:**
  - Single sorted `SELECT ... FOR UPDATE` acquiring 2 row locks $\rightarrow$ 2 `UPDATE accounts` + `INSERT bank_transactions` (`chk_bank_transactions_distinct_accounts` + `chk_bank_transactions_success_accounts`) + `INSERT transaction_audits`.
- **Success Response:** HTTP `201 Created` returning `TransactionResponse` with `sourceAccountNumber`, `destinationAccountNumber`, and `status = SUCCESS`.
- **Failure Responses:**
  - `400` (`InvalidTransactionException` / self-transfer / DTO validation), `403` (non-owned source on customer portal), `404` (source or destination missing), `409` (`INACTIVE`/`FROZEN` source or destination, or duplicate `transactionId`), `422` (`InsufficientBalanceException`). Both balances remain completely unmodified on failure.
