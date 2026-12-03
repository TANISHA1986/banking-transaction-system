# System Architecture

## 1. Architectural Overview

BankCore implements a **multi-tier, concurrency-safe enterprise architecture** spanning a role-isolated React single-page application, a stateless JWT-secured Spring Boot REST backend, a bounded worker thread pool for parallel batch execution, and an ACID-compliant PostgreSQL 17 relational database.

Every layer enforces clear separation of concerns: HTTP transport and Bean Validation reside in controllers, security/ownership enforcement runs across Spring Security filters and service facades, balance consistency relies on PostgreSQL row-level pessimistic locking (`SELECT ... FOR UPDATE`), and durable failure/audit logging runs in independent transactions (`Propagation.REQUIRES_NEW`).

---

## 2. End-to-End System Architecture Diagram

```mermaid
flowchart TB
    subgraph ClientTier ["Client Tier (React 19 + Vite :5173)"]
        WELCOME["Welcome Gateway (/ )"]
        ADMIN_UI["Admin & Operations Console<br/>(/admin, /customers, /accounts, /transactions, /reports, /system-monitoring)"]
        CUST_UI["Customer Self-Service Portal<br/>(/customer/dashboard, /accounts, /payments, /transactions, /profile)"]
        AXIOS["Axios Client (client.js)<br/>Bearer Token Interceptor + 401 Handler"]
        SESSION["window.sessionStorage<br/>(JWT + Sanitized UserSummaryDto)"]
        WELCOME --> ADMIN_UI
        WELCOME --> CUST_UI
        ADMIN_UI --> AXIOS
        CUST_UI --> AXIOS
        AXIOS <--> SESSION
    end

    subgraph SecurityFilterChain ["Spring Security & HTTP Filter Chain (:8080)"]
        HDR_FLT["SecurityHeadersFilter<br/>(nosniff, DENY, no-referrer, no-store)"]
        CORS_CFG["WebConfig CORS Policy<br/>(http://localhost:5173, 401/403 headers)"]
        JWT_FLT["JwtAuthenticationFilter<br/>(HS256 Verify + Expiry + enabled + tokenVersion)"]
        ERR_HND["SecurityAuthenticationEntryPoint (401)<br/>SecurityAccessDeniedHandler (403)"]
        HDR_FLT --> CORS_CFG --> JWT_FLT
        JWT_FLT -.->|Unauthorized / Forbidden| ERR_HND
    end

    subgraph ControllerLayer ["REST Controller Layer (@Valid + @PreAuthorize)"]
        AUTH_C["AuthController (/api/auth/**)"]
        PORTAL_C["CustomerPortalController (/api/customer/**)"]
        ADMIN_C["AdminUserController (/api/admin/users)"]
        OPS_C["CustomerController / AccountController<br/>TransactionController / TransactionQueryController"]
        BI_C["DashboardController / ReportController<br/>SystemController / HealthController"]
        ADVICE["GlobalExceptionHandler (@RestControllerAdvice)"]
    end

    subgraph ServiceAndConcurrency ["Service Layer, Transaction Boundaries & Concurrency"]
        AUTH_S["AuthService + AdminUserService<br/>(BCrypt + Takeover Guard + tokenVersion)"]
        PORTAL_S["CustomerPortalService<br/>(Strict JWT customerId Ownership Guard)"]
        TXN_S["TransactionService<br/>(@Transactional, Pessimistic Locking, Sorted Lock IDs, Idempotency)"]
        REC_S["TransactionRecordingService<br/>(REQUIRED success / REQUIRES_NEW failure)"]
        BATCH_S["BatchTransactionService<br/>(Bounded In-Flight Queue + Timeout)"]
        POOL["TransactionThreadPoolExecutor<br/>(core=5, max=20, LinkedBlockingQueue=500)"]
        BI_S["AccountService / CustomerService / Query / Report / Dashboard / SystemMetrics"]

        BATCH_S --> POOL --> TXN_S
        TXN_S --> REC_S
        PORTAL_S --> TXN_S
        PORTAL_S --> BI_S
    end

    subgraph PersistenceAndObservability ["Persistence (JPA + HikariCP) & Logging"]
        REPOS["Spring Data JPA Repositories<br/>(findByIdForUpdate, findByIdsForUpdate, existsByTransactionId)"]
        HIKARI["HikariCP Connection Pool<br/>(maxPoolSize=30, minIdle=10)"]
        PG[("PostgreSQL 17<br/>customers | accounts | bank_transactions<br/>transaction_audits | failed_transactions | bank_users")]
        LOGS["SLF4J + Logback MDC<br/>(batchId, txId, op, acct)"]

        REPOS --> HIKARI --> PG
    end

    AXIOS -->|HTTPS/HTTP REST + Bearer JWT| HDR_FLT
    JWT_FLT --> AUTH_C
    JWT_FLT --> PORTAL_C
    JWT_FLT --> ADMIN_C
    JWT_FLT --> OPS_C
    JWT_FLT --> BI_C

    AUTH_C --> AUTH_S
    PORTAL_C --> PORTAL_S
    ADMIN_C --> AUTH_S
    OPS_C --> TXN_S
    OPS_C --> BATCH_S
    OPS_C --> BI_S
    BI_C --> BI_S

    AUTH_S --> REPOS
    TXN_S --> REPOS
    REC_S --> REPOS
    BI_S --> REPOS

    TXN_S -.-> LOGS
    REC_S -.-> LOGS
    BATCH_S -.-> LOGS
    ADVICE -.-> LOGS
```

---

## 3. Layer-by-Layer Explanation

### 3.1 Presentation Layer (`frontend/src/`)
- **Entry & Portals:** Unauthenticated users land on `WelcomePage` (`/`), which separates **Admin Login** (`/admin/login`, no signup UI) and **Customer Login / Signup** (`/customer/login`, `/customer/signup`).
- **Role-Guarded Workspace:** `ProtectedRoute` restricts `/admin`, `/customers`, `/accounts`, `/transactions`, `/reports`, `/system-monitoring`, etc. to `ADMIN` / `OPERATOR`, and restricts `/customer/**` to `CUSTOMER`. `Sidebar` and `Topbar` adapt links and search targets (`/customer/transactions` vs `/transactions`) to `user.role`.
- **API & Token Integration:** `apiClient` attaches `Authorization: Bearer <token>` from `window.sessionStorage` (`authSession.js`) to protected requests and notifies registered 401 listeners once per active token expiry to prevent redirect loops.

### 3.2 Security & Filter Chain Layer (`config/` & `security/`)
- **`SecurityHeadersFilter`:** Injects `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, and `Cache-Control: no-store` on `/api/**`.
- **`WebConfig` CORS Policy:** Exposes both MVC CORS mappings and `CorsConfigurationSource` (`Customizer.withDefaults()` inside `SecurityConfig`) for `http://localhost:5173` and `http://127.0.0.1:5173`, ensuring browsers receive `Access-Control-Allow-Origin` even on `401`/`403` security rejections.
- **`JwtAuthenticationFilter`:** Validates HS256 signatures via `JwtService`, loads `BankUserDetails`, verifies `userDetails.isEnabled()`, and compares JWT claim `tv` against persisted `bank_users.token_version` so server-side logouts immediately invalidate active tokens.

### 3.3 Controller & Exception Layer (`controller/` & `exception/`)
- **Controllers:** Split cleanly into public/auth (`AuthController`, `HealthController`), customer self-service (`CustomerPortalController` annotated `@PreAuthorize("hasRole('CUSTOMER')")`), admin-only (`AdminUserController`, `SystemController`, `PATCH /api/accounts/{id}/status`), and admin/operator (`CustomerController`, `AccountController`, `TransactionController`, `TransactionQueryController`, `DashboardController`, `ReportController`).
- **`GlobalExceptionHandler`:** Translates Bean Validation errors (`400`), `InvalidTransactionException` (`400`), `ResourceNotFoundException` (`404`), `DuplicateResourceException` / `DuplicateTransactionException` / `InactiveAccountException` (`409`), `InsufficientBalanceException` (`422` via `HttpStatus.UNPROCESSABLE_CONTENT`), `TaskRejectedException` (`503`), and `AccessDeniedException` (`403`) into uniform `ApiErrorResponse` JSON payloads.

### 3.4 Business Logic, Concurrency & Transaction Layer (`service/` & `executor/`)
- **`TransactionService`:** Owns `@Transactional(rollbackFor = Exception.class)` boundaries for `deposit`, `withdraw`, and `transfer`. Resolves/checks idempotency first, acquires row locks via `SELECT ... FOR UPDATE` (ascending ID order for transfers), validates `ACTIVE` status and balance, mutates entities, and delegates audit/transaction persistence to `TransactionRecordingService`.
- **`TransactionRecordingService`:** Separates `recordSuccess` (`Propagation.REQUIRED`, commits atomically with balance updates) from `recordFailure` (`Propagation.REQUIRES_NEW`, commits `bank_transactions`, `transaction_audits`, and `failed_transactions` on an independent HikariCP connection before outer rollback).
- **`BatchTransactionService` & `TransactionThreadPoolExecutor`:** Processes batches concurrently across named worker threads (`txn-worker-1..N`) backed by a bounded `LinkedBlockingQueue` (`capacity = 500`), saturating via `TaskRejectedException` and propagating worker `MDC` keys safely with `finally` cleanup.

### 3.5 Persistence & PostgreSQL Layer (`repository/` & `database/ddl/`)
- **JPA Repositories & Native Analytics:** Transactional hot paths use JPA pessimistic locking (`AccountRepository`) and Hibernate specifications (`TransactionQueryService`), while `DashboardService` and `ReportService` run optimized native PostgreSQL queries aligned with `database/reports/01..05.sql`.
- **Database Constraints:** PostgreSQL enforces non-negative balances (`balance >= 0`), positive transaction amounts (`amount > 0`), unique `transaction_id`, unique case-insensitive user/customer emails, and strict role-to-customer linkage (`role <> 'CUSTOMER' OR customer_id IS NOT NULL`).
