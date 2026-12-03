# Comprehensive Testing Report

## 1. Executive Summary & Verification Matrix

BankCore enforces quality through isolated layered testing across Java backend (`JUnit 5`, `MockMvc`, `Mockito`, `@SpringBootTest` against `banking_test_db`) and React frontend (`Vitest` + Testing Library).

| Test Tier | Execution Environment | Execution Date / Evidence Source | Classes / Files | Passed | Failed / Errors | Skipped | Status |
|---|---|---|---:|---:|---:|---:|---|
| **Backend Unit, WebMVC & Security Slices** | In-Memory JVM (No DB required) | **`2026-12-03 13:48–13:49`** *(Fresh `mvnw.cmd test` run)* | `27` classes | `179` | `0` | `0` | **PASSED** |
| **Frontend Vitest Suite** | Node + `jsdom` (Mocked API modules) | **`2026-12-03 13:51`** *(Fresh `npm.cmd run test` run)* | `10` files | `36` | `0` | `0` | **PASSED** |
| **PostgreSQL Integration & Concurrency** | `@ActiveProfiles("test")` (`banking_test_db`) | **`2026-12-02 14:38`** *(Surefire XML reports on disk)* | `8` classes | `49` | `0` | `0` | **PASSED (`2026-12-02`); NOT RE-RUN `2026-12-03`** *(1)* |
| **50k Benchmark (20 Workers)** | `@ActiveProfiles("test")` (`banking_test_db`) | **`2026-12-03 13:34–13:35`** *(Surefire XML on disk)* | `1` method (`StressBenchmark50kTest#benchmark50k_20Workers`) | `1` | `0` | `0` | **PASSED** |
| **50k Benchmarks (`1w`, `5w`, `10w`) & `TransactionBenchmarkTest`** | `@ActiveProfiles("test")` (`banking_test_db`) | Current shell session (`TEST_DB_PASSWORD` unset) | — | — | — | — | **NOT RUN** *(1)* |

*(1) Fresh re-execution of PostgreSQL-backed suites in this non-interactive shell session could not run because `TEST_DB_PASSWORD` is unset (`fe_sendauth: no password supplied`). Production database `banking_db` is never targeted.*

---

## 2. Coverage by Domain Requirement

| Test Scenario Category | Test Classes Providing Coverage |
|---|---|
| **Unit Tests (Services & Executor)** | `TransactionServiceTest` (14), `TransactionRecordingServiceTest` (7), `BatchTransactionServiceTest` (14), `TransactionThreadPoolExecutorTest` (15), `AccountServiceTest` (14), `CustomerServiceTest` (8), `AuthServiceAndAdminUserServiceTest` (6), `CustomerPortalServiceTest` (5), `TransactionQueryServiceTest` (5), `ReportServiceTest` (5), `CustomerExtensionsServiceTest` (4), `AccountExtensionsServiceTest` (2), `SystemMetricsServiceTest` (1) |
| **API / WebMVC Controller Tests** | `AccountControllerTest` (12), `BatchTransactionControllerTest` (12), `CustomerControllerTest` (8), `TransactionControllerTest` (8), `ReportControllerTest` (5), `TransactionQueryControllerTest` (5), `CustomerExtensionsControllerTest` (4), `AccountExtensionsControllerTest` (2), `DashboardControllerTest` (2), `SystemControllerTest` (1) |
| **Authentication, RBAC, CORS & Security Headers** | `SecurityAuthorizationWebMvcTest` (9), `JwtServiceTest` (4), `AdminBootstrapInitializerTest` (4), `CorsAndSecurityHeadersTest` (3), `AuthAndRbacIntegrationTest` (2), `authInfrastructure.test.jsx` (5), `authPortals.test.jsx` (4), `roleShellAndRoutes.test.jsx` (5) |
| **Customer Ownership Isolation** | `CustomerPortalServiceTest` (5), `SecurityAuthorizationWebMvcTest`, `AuthAndRbacIntegrationTest` (`customerSignupOwnershipAndCors_ShouldEnforceIsolationAgainstPostgresql`), `customerPortal.test.jsx` (8) |
| **Concurrency, Deadlock & Race Conditions** | `TransactionConcurrencyTest` (12 executions across 8 test methods including `@RepeatedTest(5)` race test) |
| **Idempotency & Duplicate Transaction IDs** | `TransactionServiceTest`, `TransactionRecordingServiceTest`, `TransactionControllerIntegrationTest`, `TransactionConcurrencyTest#concurrentDuplicateTransactionIds_ShouldAllowOnlyOne` |
| **Insufficient Balance, Invalid & Inactive Accounts** | `TransactionServiceTest`, `AccountServiceTest`, `TransactionControllerTest`, `TransactionControllerIntegrationTest`, `BatchTransactionIntegrationTest`, `TransactionConcurrencyTest`, `customerPortal.test.jsx` |

---

## 3. Detailed Sub-Reports

- [`UNIT_TEST_REPORT.md`](UNIT_TEST_REPORT.md) — Exact per-class breakdown of all `179` non-DB unit/WebMVC/security tests (`2026-12-03`) and `36` Vitest tests (`2026-12-03`).
- [`INTEGRATION_TEST_REPORT.md`](INTEGRATION_TEST_REPORT.md) — PostgreSQL integration suite covering REST persistence, auth/RBAC/signup isolation, dashboard/report SQL accuracy, and database constraints.
- [`CONCURRENCY_TEST_REPORT.md`](CONCURRENCY_TEST_REPORT.md) — Multi-threaded concurrency verification (`TransactionConcurrencyTest`: lost-update prevention, `@RepeatedTest(5)` overdraft race, bidirectional transfer deadlock prevention, duplicate key racing, and `REQUIRES_NEW` failure persistence).
