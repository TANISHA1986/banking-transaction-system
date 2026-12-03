# Low-Level Design (LLD)

## 1. Backend Package & Class Architecture

```text
com.newgen.banking
├── config/
│   ├── SecurityConfig              # SecurityFilterChain, BCrypt PasswordEncoder, AuthenticationManager
│   ├── WebConfig                   # CORS for http://localhost:5173 & http://127.0.0.1:5173
│   ├── SecurityHeadersFilter       # HTTP security headers (nosniff, X-Frame-Options, no-store)
│   ├── SecurityProperties          # Bound config properties (JWT & admin bootstrap)
│   └── AdminBootstrapInitializer   # Startup runner creating initial ADMIN from env vars
├── security/
│   ├── JwtService                  # HS256 token generation & validation (claims: uid, role, tv, customerId)
│   ├── JwtAuthenticationFilter     # OncePerRequestFilter checking signature, expiry, enabled, tokenVersion
│   ├── BankUserDetails             # UserDetails wrapper exposing userId, role, tokenVersion, customerId
│   ├── BankUserDetailsService      # Case-insensitive username loader
│   ├── SecurityAuthenticationEntryPoint # HTTP 401 ApiErrorResponse writer
│   ├── SecurityAccessDeniedHandler      # HTTP 403 ApiErrorResponse writer
│   └── SecurityErrorResponseWriter      # Shared JSON + CORS-preserved security response serializer
├── controller/                     # 11 @RestController classes
├── service/                        # 12 transactional & orchestration @Service classes
├── executor/                       # Bounded ThreadPoolExecutor + SmartLifecycle
├── repository/                     # 6 JpaRepository interfaces
├── entity/                         # 6 JPA @Entity classes + 4 enums
├── dto/                            # 25 immutable Java record payloads & projections
└── exception/                      # Domain exceptions + GlobalExceptionHandler
```

---

## 2. Core Class Interactions (Transfer Flow Class Diagram)

```mermaid
classDiagram
    class TransactionController {
        +deposit(DepositRequest) ResponseEntity~TransactionResponse~
        +withdraw(WithdrawalRequest) ResponseEntity~TransactionResponse~
        +transfer(TransferRequest) ResponseEntity~TransactionResponse~
        +batch(BatchTransactionRequest) ResponseEntity~BatchTransactionResult~
    }

    class BatchTransactionService {
        -TransactionService transactionService
        -TransactionThreadPoolExecutor executor
        +processBatch(BatchTransactionRequest) BatchTransactionResult
        -buildCallable(String, BatchTransactionItem) Callable~TransactionResponse~
        -resolveAndStore(...)
    }

    class TransactionThreadPoolExecutor {
        -ThreadPoolExecutor executor
        -AtomicLong rejectedTaskCount
        +start()
        +stop()
        +submit(Callable~T~) Future~T~
    }

    class TransactionService {
        -AccountRepository accountRepository
        -BankTransactionRepository bankTransactionRepository
        -TransactionRecordingService recorder
        +deposit(DepositRequest) TransactionResponse
        +withdraw(WithdrawalRequest) TransactionResponse
        +transfer(TransferRequest) TransactionResponse
        -resolveUniqueTransactionId(String) String
    }

    class TransactionRecordingService {
        -BankTransactionRepository bankTransactionRepository
        -TransactionAuditRepository transactionAuditRepository
        -FailedTransactionRepository failedTransactionRepository
        +recordSuccess(...) BankTransaction
        +recordFailure(...) BankTransaction
    }

    class AccountRepository {
        <<interface>>
        +findByIdForUpdate(Long) Optional~Account~
        +findByIdsForUpdate(List~Long~) List~Account~
        +getNextAccountNumberSequence() Long
    }

    TransactionController --> TransactionService
    TransactionController --> BatchTransactionService
    BatchTransactionService --> TransactionThreadPoolExecutor
    BatchTransactionService --> TransactionService
    TransactionService --> AccountRepository
    TransactionService --> TransactionRecordingService
```

---

## 3. Detailed Component Specifications

### 3.1 `TransactionService` (`com.newgen.banking.service`)
- **Validation & Normalization:**
  - `validatePositiveAccountId`: rejects `null` or `<= 0` with `InvalidTransactionException`.
  - `validateAndNormalizeAmount`: rejects `null`, `<= 0`, or scale `> 2` (`stripTrailingZeros().scale() > 2`), then normalizes to 2 decimal places (`RoundingMode.HALF_UP`).
  - `transfer`: additionally rejects `sourceAccountId.equals(destinationAccountId)` before acquiring locks.
- **Idempotency Resolution (`resolveUniqueTransactionId`):**
  - When `rawTransactionId == null`, generates `"TXN-" + UUID.randomUUID()`.
  - When provided, trims and rejects blank or `length > 64` (`InvalidTransactionException`).
  - Checks `bankTransactionRepository.existsByTransactionId(transactionId)` — throws `DuplicateTransactionException` (`409`) if present.
- **Locking Queries (`AccountRepository`):**
  - `deposit` & `withdraw`: call `accountRepository.findByIdForUpdate(accountId)`.
  - `transfer`: constructs `List.of(Math.min(src, dst), Math.max(src, dst))` and calls `findByIdsForUpdate(orderedIds)` (`SELECT a FROM Account a WHERE a.id IN :ids ORDER BY a.id ASC` with `@Lock(LockModeType.PESSIMISTIC_WRITE)`).
  - *PostgreSQL Constraint Note:* `@EntityGraph` joins are deliberately omitted from `FOR UPDATE` queries because PostgreSQL rejects `FOR UPDATE` on the nullable side of an outer join.

### 3.2 `TransactionRecordingService` (`com.newgen.banking.service`)
- **`recordSuccess(...)` (`Propagation.REQUIRED`):** Saves `BankTransaction` (`status=SUCCESS`) and `TransactionAudit` (`durationMs = (System.nanoTime() - startNanos) / 1_000_000L`, `threadName = Thread.currentThread().getName()`). Catches `DataIntegrityViolationException` and inspects `getMostSpecificCause()` for `uk_bank_transactions_transaction_id` / `transaction_id` to convert race-condition duplicate inserts into `DuplicateTransactionException`.
- **`recordFailure(...)` (`Propagation.REQUIRES_NEW`):** Saves `BankTransaction` (`FAILED` or `REJECTED`), `TransactionAudit`, and `FailedTransaction` (`errorCategory`, `failureReason`, `failedAt`) in an independent transaction so outer rollback does not erase failure evidence.

### 3.3 `TransactionThreadPoolExecutor` (`com.newgen.banking.executor`)
- Properties (`application.properties`): `corePoolSize=5`, `maxPoolSize=20`, `queueCapacity=500`, `keepAliveSeconds=60`, `shutdownTimeoutSeconds=30`, `threadNamePrefix="txn-worker-"`.
- Validation (`TransactionExecutorProperties.validate()`): verifies `corePoolSize >= 1`, `maxPoolSize >= corePoolSize`, `queueCapacity >= 1`, `keepAliveSeconds >= 0`, `shutdownTimeoutSeconds >= 1`, non-blank `threadNamePrefix`.
- Thread factory: non-daemon threads (`txn-worker-1..N`) with uncaught exception logging.
- Rejection handler: increments `AtomicLong rejectedTaskCount` and throws `TaskRejectedException` (HTTP `503` for standalone rejection, or item `REJECTED` inside batch processing).

### 3.4 `BatchTransactionService` (`com.newgen.banking.service`)
- Computes `maxInFlight = Math.max(1, Math.min(queueCapacity / 2, 100))` to bound active queued `Future` references while still exercising real queue back-pressure when pool + queue saturate.
- Propagates `MDC` (`batchId`, `txId`, `op`, `acct`) into each worker `Callable` and removes them unconditionally in `finally`.
- Resolves each `Future` with `TASK_TIMEOUT_SECONDS = 60L`, cancelling timed-out tasks (`future.cancel(true)`).
- Classifies item exceptions: `InactiveAccountException`, `AccountNotFoundException`, `DuplicateTransactionException`, `InvalidTransactionException` map to `TransactionStatus.REJECTED`; other runtime/business exceptions (e.g., `InsufficientBalanceException`, timeout) map to `TransactionStatus.FAILED`.

### 3.5 `CustomerPortalService` (`com.newgen.banking.service`)
- Rejects missing or non-positive `customerId` from `BankUserDetails` (`AccessDeniedException`).
- `requireOwnedAccount(accountId, customerId)` loads `accountRepository.findWithCustomerById(accountId)` and checks `ownedCustomerId.equals(account.getCustomer().getId())` before delegating to `AccountService` or `TransactionService`.
- `getOwnTransactions(...)` verifies ownership if an optional `accountId` filter is supplied, and passes `ownedCustomerId` to `TransactionQueryService.searchTransactions(...)`.
- `getOwnTransactionDetails(...)` loads `BankTransaction` with source and destination customers and enforces `ownsSource || ownsDestination`.

### 3.6 `GlobalExceptionHandler` Status Code Mapping

| Exception Class | HTTP Status | Error Semantics |
|---|---|---|
| `MethodArgumentNotValidException` | `400 Bad Request` | Bean validation (`validationErrors` map) |
| `InvalidTransactionException`, `IllegalArgumentException`, Type Mismatch, Malformed JSON, Missing Param | `400 Bad Request` | Client input error |
| `AuthenticationException` | `401 Unauthorized` | Invalid login / missing or revoked JWT |
| `AccessDeniedException` | `403 Forbidden` | Insufficient role or foreign customer resource |
| `ResourceNotFoundException` (`CustomerNotFound`, `AccountNotFound`, `TransactionNotFound`, `NoResourceFound`) | `404 Not Found` | Missing entity or route |
| `HttpRequestMethodNotSupportedException` | `405 Method Not Allowed` | Unsupported HTTP verb |
| `DuplicateResourceException`, `DuplicateTransactionException`, `InactiveAccountException`, `DataIntegrityViolationException` | `409 Conflict` | Duplicate email/username/txId or `INACTIVE`/`FROZEN` account |
| `InsufficientBalanceException` | `422 Unprocessable Content` | Overdraft protection triggered |
| `TaskRejectedException` | `503 Service Unavailable` | Bounded thread pool + queue saturated |
| Fallback `Exception` | `500 Internal Server Error` | Unhandled server error (masked message) |
