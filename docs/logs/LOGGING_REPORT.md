# Logging Architecture & Strategy Report

## 1. Logging Stack & Configuration

BankCore uses **SLF4J** (`org.slf4j.Logger`) backed by **Logback** configured in [`backend/src/main/resources/logback-spring.xml`](../../backend/src/main/resources/logback-spring.xml).

### Configured Console & Rolling File Appenders (`logback-spring.xml`)
```xml
<property name="LOG_DIR" value="${LOG_PATH:-logs}"/>
<property name="LOG_PATTERN"
          value="%d{yyyy-MM-dd HH:mm:ss.SSS} %-5level [%thread] %logger{36} [batchId=%X{batchId:-NONE} txId=%X{txId:-NONE} op=%X{op:-NONE} acct=%X{acct:-NONE}] - %msg%n"/>
```
- **`CONSOLE`:** Real-time terminal output (`System.out`).
- **`FILE` (`RollingFileAppender` + `SizeAndTimeBasedRollingPolicy`):** Writes `${LOG_DIR}/bankcore-app.log`, rolls into `${LOG_DIR}/archive/bankcore-app.%d{yyyy-MM-dd}.%i.log.gz` with `maxFileSize = 10MB`, `maxHistory = 30` days, and `totalSizeCap = 1GB`.

### Logger Levels (`logback-spring.xml`)
| Logger / Package | Configured Level | Rationale |
|---|---|---|
| `com.newgen.banking` | `INFO` | Captures auth events, entity creation, batch lifecycle, transaction lifecycle (`started`, `completed`, `failed`, `rolled back`), account requests/approvals, and security rejections |
| `com.zaxxer.hikari` | `INFO` | Tracks HikariCP pool initialization and connection warnings without query noise |
| `org.hibernate.SQL` | `WARN` | Suppresses verbose SQL dumps in standard `INFO` logs (`spring.jpa.show-sql=false`) |
| `org.springframework.security` | `WARN` | Keeps filter-chain noise low while logging authorization/authentication failures in `GlobalExceptionHandler` / `AuthService` |
| `root` | `INFO` | Emits to both `CONSOLE` and rolling `FILE` appenders |

---

## 2. Structured Log Fields & MDC Correlation

Every log line emits standardized correlation tokens without duplicating keys in message bodies:

| Field | Source | Example Values | Purpose |
|---|---|---|---|
| **Timestamp** | `%d{yyyy-MM-dd HH:mm:ss.SSS}` | `2026-12-03 13:35:41.711` | Millisecond-precision event ordering |
| **Log Level** | `%-5level` | `INFO`, `WARN`, `ERROR`, `DEBUG` | Separates normal operations from business failures (`WARN`) and pool timeouts (`ERROR`) |
| **Thread Name** | `[%thread]` | `main`, `http-nio-8080-exec-*`, `txn-worker-1`, `bench50k-20w-15` | Traces worker concurrency and HTTP request dispatch |
| **`batchId` (MDC)** | `BatchTransactionService` | `BATCH-01`, `B50K-20W-C199`, `NONE` | Links all parallel worker logs back to a single batch request |
| **`txId` (MDC)** | `BatchTransactionService` / `TransactionService` | `TXN-...`, `B50K-6fb01fa6-14`, `PENDING`, `NONE` | Correlates a request from lock acquisition to commit/failure |
| **`op` (MDC)** | `TransactionService` / `BatchTransactionService` | `DEPOSIT`, `WITHDRAWAL`, `TRANSFER`, `NONE` | Identifies transaction operation type |
| **`acct` (MDC)** | `TransactionService` / `BatchTransactionService` | `101`, `101->102`, `NONE` | Correlates account IDs without exposing customer PII |
| **Message Fields** | Structured key-value tokens | `result=SUCCESS durationMs=12 errorCategory=INSUFFICIENT_BALANCE` | Machine-parsable telemetry for monitoring & triage |

### Thread-Safe MDC Cleanup Guarantee
- `BatchTransactionService.processBatch(...)` saves and restores `previousBatchId` in a `finally` block; each worker `Callable` clears `batchId`, `txId`, `op`, and `acct` via `MDC.remove(...)` in its own `finally` block.
- `TransactionService` (`deposit`, `withdraw`, `transfer`) saves prior `txId`, `op`, `acct` values and restores/removes them in `finally` so pooled threads (`txn-worker-*`, `http-nio-*`) never leak correlation context between unrelated requests.

---

## 3. Sensitive Data & Security Hygiene in Logs

Verified across all services, filters, and exception handlers:
- **Never Logged:** Raw passwords, BCrypt hashes, JWT bearer strings, `JWT_SECRET`, `DB_PASSWORD`, or `TEST_DB_PASSWORD`.
- **Exception Masking:** `GlobalExceptionHandler` logs only request URI + high-level error category for `401`/`403`/`409` (`InsufficientBalanceException`, `DuplicateResourceException`) and emits a generic `"An unexpected internal error occurred"` HTTP response on unhandled exceptions while logging stack traces strictly server-side.
- **Auth & Ownership Auditing:** `AuthService` logs `op=AUTH_LOGIN`, `op=AUTH_CUSTOMER_SIGNUP` (including `EXISTING_CUSTOMER_TAKEOVER_GUARD` rejections), and `op=AUTH_LOGOUT`; `AdminUserService` logs `op=ADMIN_CREATE_USER` and `op=ADMIN_UPDATE_USER_STATUS`; `AdminBootstrapInitializer` logs `op=BOOTSTRAP_ADMIN`.

---

## 4. Operational Value

- **Debugging:** Millisecond timestamps + `[%thread]` + `txId` + `errorCategory` pinpoint which worker encountered an overdraft, duplicate key, or inactive account.
- **Monitoring:** `Batch completed durationMs=... submitted=... accepted=... poolRejected=... successful=... failed=... tps=...` provides per-batch throughput and pool rejection telemetry directly in logs.
- **Auditing & Traceability:** Application log lines correlate 1:1 with persisted PostgreSQL rows in `bank_transactions`, `transaction_audits`, and `failed_transactions` via shared `transaction_id`, `thread_name`, and `duration_ms`.
