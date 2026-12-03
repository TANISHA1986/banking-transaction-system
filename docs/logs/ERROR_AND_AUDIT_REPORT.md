# Error Handling & Audit Persistence Report

## 1. Two-Tier Error & Audit Architecture

BankCore separates **transient HTTP exception translation** from **durable ledger audit persistence**:

1. **HTTP / Validation / Security Exceptions (`GlobalExceptionHandler`, `SecurityAuthenticationEntryPoint`, `SecurityAccessDeniedHandler`):** Return standardized `ApiErrorResponse` JSON objects (`timestamp`, `status`, `error`, `message`, `path`, `validationErrors`) with CORS headers preserved on `401` and `403`.
2. **Domain Transaction Audit & Failure Recording (`TransactionRecordingService`):** Persists permanent records in `bank_transactions`, `transaction_audits`, and `failed_transactions` regardless of whether a balance-mutating outer transaction rolls back.

---

## 2. Error Category Taxonomy & Handling

| Error Category | Java Exception | HTTP Status | Persisted `bank_transactions` Status | Persisted in `failed_transactions`? | Outer Balance Transaction |
|---|---|---:|:---:|:---:|---|
| `INSUFFICIENT_BALANCE` | `InsufficientBalanceException` | `422` | `FAILED` | Yes | Rolled back (balance unchanged) |
| `INACTIVE_ACCOUNT` | `InactiveAccountException` | `409` | `REJECTED` | Yes | Rolled back (balance unchanged) |
| `ACCOUNT_NOT_FOUND` | `AccountNotFoundException` | `404` | `REJECTED` | Yes | Rolled back (`null` missing FK handled safely) |
| `DUPLICATE_TRANSACTION` | `DuplicateTransactionException` | `409` | Existing row untouched | No duplicate row inserted | Aborted pre-lock or via `UNIQUE` catch |
| `INVALID_TRANSACTION` / `VALIDATION_ERROR` | `InvalidTransactionException`, `MethodArgumentNotValidException` | `400` | Rejected prior to DB mutation | No | Never started |
| `THREAD_POOL_SATURATED` | `TaskRejectedException` | `503` (or batch `REJECTED`) | Rejected prior to worker run | Reported in `BatchTransactionResult` | Never submitted to worker |
| `UNAUTHORIZED` | `AuthenticationException` / invalid JWT | `401` | N/A | No | Rejected in filter/controller |
| `FORBIDDEN` | `AccessDeniedException` (RBAC / ownership check) | `403` | N/A | No | Rejected before service mutation |

---

## 3. Why `Propagation.REQUIRES_NEW` Is Essential for Audits

```mermaid
flowchart TD
    OUTER["TransactionService (Connection 1)<br/>Lock row -> Validate balance -> Fails"]
    INNER["TransactionRecordingService.recordFailure()<br/>Propagation.REQUIRES_NEW (Connection 2)"]
    PERSIST["Commit to PostgreSQL:<br/>1. bank_transactions (FAILED / REJECTED)<br/>2. transaction_audits (thread, durationMs)<br/>3. failed_transactions (errorCategory, reason)"]
    ROLLBACK["Outer Connection 1 Rolls Back<br/>Releases row lock; balance untouched"]
    RESP["GlobalExceptionHandler emits HTTP 422 / 409 / 404"]

    OUTER --> INNER --> PERSIST --> ROLLBACK --> RESP
```

- If failure persistence used the caller's `@Transactional` boundary (`REQUIRED`), throwing `InsufficientBalanceException` would roll back the failure rows alongside the outer balance transaction, leaving operators blind to attempted overdrafts or frozen-account attacks.
- Using a dedicated bean (`TransactionRecordingService`) ensures Spring AOP opens an independent `REQUIRES_NEW` transaction on Connection 2 so audit records remain intact for `FailedTransactionsPage` and SQL Report 2 (`02_failed_transactions_by_reason.sql`).
