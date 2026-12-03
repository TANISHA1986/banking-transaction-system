# Deposit Workflow

Documents **deposit execution** for both staff (`POST /api/transactions/deposit`) and authenticated customers (`POST /api/customer/transactions/deposit`).

---

## 1. Workflow Diagram

```mermaid
flowchart TD
    REQ["POST DepositRequest<br/>(transactionId?, accountId, amount, description?)"]
    OWNER{"Customer Portal?<br/>CustomerPortalService.requireOwnedAccount(accountId, customerId)"}
    VAL["TransactionService.deposit:<br/>Validate accountId > 0, amount > 0, scale <= 2,<br/>resolveUniqueTransactionId (Idempotency)"]
    LOCK["AccountRepository.findByIdForUpdate(accountId)<br/>SELECT ... FROM accounts WHERE id = :id FOR UPDATE"]
    FOUND{"Account found?"}
    ACTIVE{"account.status == ACTIVE?"}
    ADD["destination.balance = destination.balance + amount<br/>accountRepository.save(destination)"]
    REC_OK["recorder.recordSuccess (Propagation.REQUIRED)<br/>INSERT bank_transactions (SUCCESS) + transaction_audits"]
    COMMIT["Commit Outer @Transactional -> 201 Created"]
    REC_NF["recorder.recordFailure (REQUIRES_NEW)<br/>Status=REJECTED, Category=ACCOUNT_NOT_FOUND -> Throw 404"]
    REC_INACT["recorder.recordFailure (REQUIRES_NEW)<br/>Status=REJECTED, Category=INACTIVE_ACCOUNT -> Throw 409"]
    ROLLBACK["Outer Transaction Rollback (Lock Released)"]

    REQ --> OWNER
    OWNER -->|Not Owner| E403["403 Forbidden"]
    OWNER -->|Owned or Staff| VAL --> LOCK --> FOUND
    FOUND -->|No| REC_NF --> ROLLBACK
    FOUND -->|Yes| ACTIVE
    ACTIVE -->|INACTIVE or FROZEN| REC_INACT --> ROLLBACK
    ACTIVE -->|ACTIVE| ADD --> REC_OK --> COMMIT
```

---

## 2. Implementation Specification

- **Input (`DepositRequest`):**
  - `transactionId` (optional, max 64 chars; UUID `"TXN-" + UUID` generated if `null`)
  - `accountId` (`@NotNull`, `@Positive`)
  - `amount` (`@NotNull`, `@DecimalMin("0.01")`, `@Digits(integer=17, fraction=2)`)
  - `description` (optional, max 255 chars)
- **Validation:**
  - Customer self-service route (`POST /api/customer/transactions/deposit`) first asserts `accountId` is owned by authenticated JWT `customerId` via `CustomerPortalService.requireOwnedAccount(...)`.
  - `TransactionService.deposit` checks positive `accountId`, normalized `BigDecimal` scale `<= 2`, and idempotency key uniqueness (`existsByTransactionId`).
- **Processing & Database Interaction:**
  - Runs inside `@Transactional(rollbackFor = Exception.class)`.
  - Acquires `SELECT ... FOR UPDATE` pessimistic write lock via `findByIdForUpdate(accountId)`.
  - Rejects missing accounts (`ACCOUNT_NOT_FOUND`) or `INACTIVE`/`FROZEN` accounts (`INACTIVE_ACCOUNT`), recording `REJECTED` ledger + audit + failure rows via `Propagation.REQUIRES_NEW`.
  - On `ACTIVE` account, credits `destination.balance` (`NUMERIC(19,2)`), persists `Account`, and calls `recorder.recordSuccess(...)` (`Propagation.REQUIRED`) before committing atomically.
- **Success Response:** HTTP `201 Created` returning `TransactionResponse` (`status = SUCCESS`, updated `transactionId`, `destinationAccountNumber`, timestamp).
- **Failure Responses:**
  - `400 Bad Request` (validation or invalid ID/amount/blank `transactionId`).
  - `403 Forbidden` (customer attempting deposit into another customer's or non-owned account).
  - `404 Not Found` (`AccountNotFoundException` on admin route).
  - `409 Conflict` (`DuplicateTransactionException` or `InactiveAccountException`).
