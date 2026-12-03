# BankCore — Project Overview

## 1. Executive Summary

**BankCore** is an Enterprise Banking and Transaction Processing System engineered for strict ACID compliance, deterministic concurrency control, role-isolated customer self-service, and administrative ledger observability.

Built on **Java 23** (configured target Java 17 bytecode in `pom.xml`), **Spring Boot 4.2.0**, **PostgreSQL 17**, and **React 19 + Vite 8 + Tailwind CSS v4**, the system executes deposits, withdrawals, atomic transfers, and multi-threaded batch workloads with pessimistic row locking, two-tier idempotency, durable `REQUIRES_NEW` failure auditing, and stateless HS256 JWT authentication.

---

## 2. Core System Capabilities

| Domain | Implemented Capabilities | Key Source Components |
|---|---|---|
| **Authentication & RBAC** | Stateless HS256 JWT tokens, BCrypt password hashing, server-side `token_version` revocation on logout, role isolation across `ADMIN`, `OPERATOR`, and `CUSTOMER`, takeover-safe public customer signup (`409` on existing customer email) | `SecurityConfig`, `JwtAuthenticationFilter`, `JwtService`, `AuthService`, `AuthController`, `AdminBootstrapInitializer` |
| **Customer Self-Service Portal** | Authenticated customer profile management, own `SAVINGS`/`CURRENT` account opening, own deposits/withdrawals/transfers, paginated history, and official transaction receipts strictly bound to `BankUserDetails.customerId` | `CustomerPortalController`, `CustomerPortalService`, `CustomerDashboardPage`, `CustomerAccountsPage`, `CustomerPaymentsPage`, `CustomerTransactionsPage`, `CustomerProfilePage` |
| **Admin & Operations Console** | Centralized KPI dashboard, customer/account administration, manual and batch transactions, failure forensics, 5 SQL analytical reports with CSV export, and real-time thread-pool / HikariCP telemetry | `AdminUserController`, `CustomerController`, `AccountController`, `DashboardController`, `ReportController`, `SystemController`, `AdminDashboardPage` |
| **Concurrency & Locking** | Database-level `SELECT ... FOR UPDATE` pessimistic write locks; ascending account ID lock ordering (`min(id)`, `max(id)`) in transfers to prevent circular-wait deadlocks | `AccountRepository`, `TransactionService` |
| **Transaction Boundaries & Audits** | Outer `@Transactional(rollbackFor = Exception.class)` paired with `TransactionRecordingService`: `Propagation.REQUIRED` for atomic success + audit commit; `Propagation.REQUIRES_NEW` for durable failure/audit commit before outer rollback | `TransactionService`, `TransactionRecordingService` |
| **Idempotency** | Two-tier duplicate guard: pre-check via `existsByTransactionId()` + PostgreSQL `UNIQUE (transaction_id)` (`uk_bank_transactions_transaction_id`) translated cleanly to HTTP `409 Conflict` | `TransactionService`, `TransactionRecordingService`, `BankTransaction` |
| **Batch Processing** | Bounded `TransactionThreadPoolExecutor` (`core=5`, `max=20`, `queue=500`, named `txn-worker-N`, `SmartLifecycle`) with bounded in-flight queueing (`TaskRejectedException` on saturation) | `BatchTransactionService`, `TransactionThreadPoolExecutor`, `TransactionExecutorProperties` |
| **Observability & Logging** | SLF4J + Logback MDC (`batchId`, `txId`, `op`, `acct`), standardized JSON error responses (`ApiErrorResponse`), HikariCP + Executor live metrics | `logback-spring.xml`, `GlobalExceptionHandler`, `SystemMetricsService` |

---

## 3. Technology Stack

| Layer | Technology | Version / Configuration Evidence |
|---|---|---|
| **Frontend SPA** | React, Vite, React Router DOM, React Hook Form, Axios, Recharts, Tailwind CSS | `frontend/package.json` (`react` ^19.3.1, `vite` ^8.4.0, `axios` ^1.21.1, `recharts` ^3.11.3) |
| **Frontend QA Tooling** | Vitest, Testing Library, Oxlint | `vitest` ^5.1.2, `@testing-library/react` ^16.3.3, `oxlint` ^1.94.0 |
| **Backend Runtime** | Spring Boot WebMVC, Data JPA, Validation, Security, Actuator | `backend/pom.xml` (`spring-boot-starter-parent` 4.2.0, `java.version` 17; executed on OpenJDK 23.0.2) |
| **JWT Library** | JJWT (`jjwt-api`, `jjwt-impl`, `jjwt-jackson`) | `0.12.6` (HS256 signed tokens) |
| **Database & Pool** | PostgreSQL 17, HikariCP | `postgresql` driver, HikariCP (`maximum-pool-size=30`, `minimum-idle=10`) |
| **Testing** | JUnit 5, Spring Boot Test, MockMvc, Mockito, Maven Surefire 3.6.1 | Dedicated `test` profile pointing strictly to `banking_test_db` |

---

## 4. Repository Structure Overview

```text
banking-transaction-system/
├── backend/
│   ├── pom.xml
│   ├── src/main/java/com/newgen/banking/
│   │   ├── config/          # SecurityConfig, WebConfig (CORS), SecurityHeadersFilter, AdminBootstrapInitializer
│   │   ├── controller/      # 11 REST controllers (Auth, CustomerPortal, AdminUser, Customer, Account, Transaction, Query, Dashboard, Report, System, Health)
│   │   ├── dto/             # Java records for validation & API projections
│   │   ├── entity/          # 6 JPA entities + status/type/role enums
│   │   ├── exception/       # Domain exceptions + GlobalExceptionHandler
│   │   ├── executor/        # Bounded TransactionThreadPoolExecutor & properties
│   │   ├── repository/      # Spring Data JPA repositories & pessimistic locks
│   │   ├── security/        # JwtService, JwtAuthenticationFilter, BankUserDetailsService, 401/403 handlers
│   │   └── service/         # Auth, CustomerPortal, Account, Customer, Transaction, Recording, Batch, Query, Report, Dashboard, SystemMetrics
│   ├── src/main/resources/
│   │   ├── application.properties
│   │   └── logback-spring.xml
│   └── src/test/            # 36 test classes (Unit, WebMVC, Security, Postgres Integration, Concurrency, 50k Benchmark)
├── database/
│   ├── ddl/                 # Consolidated 000_complete_schema.sql + modular 001..006 migrations
│   ├── reports/             # 5 analytical SQL report scripts (01..05)
│   ├── queries/             # SQL proficiency & transactional verification scripts
│   └── seed/                # Idempotent seed_data.sql
├── frontend/
│   └── src/                 # Role-aware React SPA (Welcome, Admin Portal, Customer Portal, API clients, 10 Vitest files)
├── docs/                    # Complete project documentation package
└── README.md
```

---

## 5. Security & Environment Isolation Summary

- **Credential Hygiene:** `DB_PASSWORD`, `TEST_DB_PASSWORD`, `JWT_SECRET`, `BANKCORE_ADMIN_USERNAME`, and `BANKCORE_ADMIN_PASSWORD` are supplied exclusively via environment variables (`application.properties`, `application-test.properties`). Non-test startup fails fast unless `JWT_SECRET` is at least 32 bytes.
- **Database Isolation:** Development uses `banking_db` (`spring.jpa.hibernate.ddl-auto=none`), while automated integration, concurrency, and stress tests run strictly under `@ActiveProfiles("test")` against `banking_test_db` (`spring.jpa.hibernate.ddl-auto=validate`).
- **Frontend Session Posture:** JWT tokens and sanitized `UserSummaryDto` state reside in tab-scoped `window.sessionStorage` (passwords are never stored). Because browser Web Storage is readable by same-origin JavaScript if an XSS flaw existed, `authSession.js` documents `HttpOnly; Secure; SameSite=Strict` cookies as the recommended internet-facing production hardening step.

---

## 6. Documentation Map

- **Architecture & Design:** [`SYSTEM_ARCHITECTURE.md`](architecture/SYSTEM_ARCHITECTURE.md) | [`HIGH_LEVEL_DESIGN.md`](architecture/HIGH_LEVEL_DESIGN.md) | [`LOW_LEVEL_DESIGN.md`](architecture/LOW_LEVEL_DESIGN.md) | [`ER_DIAGRAM.md`](architecture/ER_DIAGRAM.md) | [`WORKFLOW_DIAGRAM.md`](architecture/WORKFLOW_DIAGRAM.md)
- **Database & SQL:** [`DATABASE_DESIGN.md`](database/DATABASE_DESIGN.md) | [`DATABASE_SCHEMA.md`](database/DATABASE_SCHEMA.md) | [`SQL_REPORTS.md`](database/SQL_REPORTS.md) | [`INDEX_AND_QUERY_ANALYSIS.md`](database/INDEX_AND_QUERY_ANALYSIS.md)
- **Performance:** [`PERFORMANCE_BENCHMARK_REPORT.md`](performance/PERFORMANCE_BENCHMARK_REPORT.md) | [`THREAD_SCALING_ANALYSIS.md`](performance/THREAD_SCALING_ANALYSIS.md) | [`BOTTLENECK_ANALYSIS.md`](performance/BOTTLENECK_ANALYSIS.md)
- **Logging & Audits:** [`LOGGING_REPORT.md`](logs/LOGGING_REPORT.md) | [`SAMPLE_APPLICATION_LOGS.md`](logs/SAMPLE_APPLICATION_LOGS.md) | [`ERROR_AND_AUDIT_REPORT.md`](logs/ERROR_AND_AUDIT_REPORT.md)
- **Testing:** [`TESTING_REPORT.md`](testing/TESTING_REPORT.md) | [`UNIT_TEST_REPORT.md`](testing/UNIT_TEST_REPORT.md) | [`INTEGRATION_TEST_REPORT.md`](testing/INTEGRATION_TEST_REPORT.md) | [`CONCURRENCY_TEST_REPORT.md`](testing/CONCURRENCY_TEST_REPORT.md)
- **Workflows:** [`workflows/`](workflows/DEPOSIT_WORKFLOW.md) (Registration, Authentication, Deposit, Withdrawal, Transfer, Idempotency)
