# High-Level Design (HLD)

## 1. Design Goals & Architectural Drivers

BankCore is engineered around five primary non-functional and functional drivers required for institutional banking transaction processing:

1. **Financial Accuracy & Conservation of Funds:** Zero lost updates under concurrent writes, strict non-negative balance invariants, and atomic multi-leg transfers.
2. **Deadlock-Free Serialization:** Predictable behavior under bidirectional contention (`A -> B` concurrently with `B -> A`).
3. **Exactly-Once Processing Semantics (Idempotency):** Retried client or network requests carrying the same `transactionId` must never apply double debits or credits.
4. **Complete Forensic Traceability:** Both successful transactions and rolled-back failed/rejected attempts must remain permanently queryable with execution duration and worker thread metadata.
5. **Defense-in-Depth Access Isolation:** Strict separation between `ADMIN`/`OPERATOR` staff operations and `CUSTOMER` self-service workspaces across both UI routes and backend REST endpoints.

---

## 2. Subsystems & Logical Decomposition

```mermaid
flowchart LR
    subgraph Subsystems ["BankCore Logical Subsystems"]
        direction TB
        S1["1. Identity & RBAC Subsystem<br/>(JWT, BCrypt, Token Versioning, Role Guards)"]
        S2["2. Customer & Account Registry<br/>(Profiles, NG-Sequence Accounts, Status Lifecycle)"]
        S3["3. Core Transaction Engine<br/>(Deposit, Withdrawal, Transfer, Pessimistic Locks)"]
        S4["4. Batch & Thread-Pool Subsystem<br/>(Bounded Queue, Worker Pool, Back-Pressure)"]
        S5["5. Audit & Failure Recording<br/>(REQUIRED vs REQUIRES_NEW Persistence)"]
        S6["6. Analytics, Reporting & Telemetry<br/>(5 SQL Reports, Dashboard KPIs, Hikari/Pool Metrics)"]
    end

    S1 --> S2
    S1 --> S3
    S2 --> S3
    S4 --> S3
    S3 --> S5
    S5 --> S6
```

### Subsystem Responsibilities

| Subsystem | Core Design Choices | Source Packages |
|---|---|---|
| **Identity & RBAC** | Stateless HS256 JWT + stateful DB `token_version` revocation check; server-side customer takeover protection on public signup | `config`, `security`, `AuthService`, `AdminUserService`, `CustomerPortalService` |
| **Customer & Account Registry** | Surrogate PKs for row locking (`id`) + PostgreSQL sequence (`account_number_seq`, formatted `NG%010d`); explicit lifecycle states (`ACTIVE`, `INACTIVE`, `FROZEN`) | `CustomerService`, `AccountService` |
| **Core Transaction Engine** | Pessimistic write locking (`SELECT ... FOR UPDATE`), ascending ID ordering for multi-row locks, `BigDecimal` fixed 2-decimal normalization | `TransactionService`, `AccountRepository` |
| **Batch & Concurrency** | Fixed-bounded `LinkedBlockingQueue` (`500`), sliding `inFlight` window (`min(queueCapacity/2, 100)`), 60-second per-task timeout, `TaskRejectedException` mapping to HTTP `503` / item `REJECTED` | `TransactionThreadPoolExecutor`, `BatchTransactionService` |
| **Audit & Failure Recording** | Decoupled Spring bean (`TransactionRecordingService`) so Spring AOP proxies honor `Propagation.REQUIRES_NEW` independently of outer transaction rollback | `TransactionRecordingService`, `GlobalExceptionHandler` |
| **Analytics & Telemetry** | Read-only native SQL aggregations across indexed columns, HikariCP MXBean + Executor live runtime introspection (`GET /api/system/metrics`) | `DashboardService`, `ReportService`, `TransactionQueryService`, `SystemMetricsService` |

---

## 3. Cross-Cutting Architecture Decisions

### 3.1 Security & Authorization Design
- **Stateless API with Server-Side Revocation:** Spring Security configures `SessionCreationPolicy.STATELESS` with CSRF disabled for bearer-token REST consumers, paired with `token_version` persistence in `bank_users` so `/api/auth/logout` invalidates active JWTs immediately without maintaining a separate Redis token blocklist.
- **Role Matrix:**
  - `ADMIN`: Full access (`/api/admin/**`, `/api/system/**`, `PATCH /api/accounts/*/status`, `/api/customers/**`, `/api/accounts/**`, `/api/transactions/**`, `/api/dashboard/**`, `/api/reports/**`).
  - `OPERATOR`: Operational banking access (`/api/customers/**`, `/api/accounts/**`, `/api/transactions/**`, `/api/dashboard/**`, `/api/reports/**`), denied (`403`) on `ADMIN`-only user/system/status endpoints.
  - `CUSTOMER`: Restricted strictly to `/api/customer/**`, with service-level `requireOwnedAccount()` verification against `BankUserDetails.customerId`, and denied (`403`) on all staff/operational routes.

### 3.2 Transaction Management & Failure Durability Design
- Mutating methods in `TransactionService` (`deposit`, `withdraw`, `transfer`) run inside `@Transactional(rollbackFor = Exception.class)` (Connection 1).
- Success entries execute under `Propagation.REQUIRED` inside Connection 1 so account balances, `bank_transactions`, and `transaction_audits` commit or fail atomically together.
- Domain failures (`ACCOUNT_NOT_FOUND`, `INACTIVE_ACCOUNT`, `INSUFFICIENT_BALANCE`) invoke `TransactionRecordingService.recordFailure(...)` under `Propagation.REQUIRES_NEW` (Connection 2), committing the `FAILED`/`REJECTED` ledger row, audit row, and `failed_transactions` entry before the domain exception forces Connection 1 to roll back.

### 3.3 High-Level Exception Handling Design
- Business failures inside `TransactionService` throw typed exceptions (`AccountNotFoundException`, `InactiveAccountException`, `InsufficientBalanceException`, `DuplicateTransactionException`, `InvalidTransactionException`).
- `GlobalExceptionHandler` converts every exception into a deterministic JSON `ApiErrorResponse(timestamp, status, error, message, path, validationErrors)` without leaking stack traces or sensitive secrets.
- In concurrent batch execution (`BatchTransactionService`), per-item `ExecutionException`s are caught per `Future`, logged, classified (`FAILED` vs `REJECTED`), and returned inside `BatchTransactionResult.results[]` without aborting sibling tasks.
