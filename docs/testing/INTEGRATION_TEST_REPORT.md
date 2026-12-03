# PostgreSQL Integration Test Report

## 1. Test Profile & Isolation Guarantees

Integration tests annotate `@SpringBootTest` + `@ActiveProfiles("test")`, binding strictly to `jdbc:postgresql://localhost:5432/banking_test_db` (`application-test.properties`), initializing DDL scripts `001`–`006` cleanly, validating Hibernate schema (`ddl-auto=validate`), and cleaning dependent tables in strict child-to-parent foreign-key order without touching `banking_db`.

> **Execution Evidence Status:** Latest Surefire XML reports on disk were recorded on **`2026-12-02 14:38:24 – 14:38:38`** (`49` total executions across `8` classes, `0` failures, `0` errors, `0` skipped). Live re-execution on `2026-12-03` is **`NOT RUN`** in the current shell session because `TEST_DB_PASSWORD` is unset. Additional repository/context classes (`AccountRepositoryIntegrationTest`, `DatabaseConstraintsIntegrationTest`, `BankingSystemApplicationTests`) were likewise not run without `TEST_DB_PASSWORD`.

---

## 2. Verified Integration Class Summary (Surefire XMLs from `2026-12-02`)

| Test Class | Tests | Passed | Failed / Errors | Time | Verified Integration Scope |
|---|---:|---:|---:|---:|---|
| `BatchTransactionIntegrationTest` | 10 | 10 | 0 | 1.978s | End-to-end `/api/transactions/batch` execution on PostgreSQL, mixed success/failed/rejected outcomes, `batchId` persistence |
| `TransactionControllerIntegrationTest` | 8 | 8 | 0 | 1.147s | Deposit, withdrawal, transfer HTTP `201`/`400`/`404`/`409`/`422`, transfer overdraft balance rollback + persistent `FAILED` rows |
| `AccountControllerIntegrationTest` | 6 | 6 | 0 | 18.032s | Customer/account DB persistence, `NG...` sequence assignment, status updates (`ACTIVE`/`INACTIVE`/`FROZEN`) |
| `CustomerControllerIntegrationTest` | 6 | 6 | 0 | 0.455s | Customer creation/lookup/update and PostgreSQL unique email enforcement |
| `TransactionQueryAndExtensionsIntegrationTest` | 3 | 3 | 0 | 0.483s | Paged transaction filters, failure reason search, execution audit join retrieval |
| `AuthAndRbacIntegrationTest` | 2 | 2 | 0 | 5.210s | Real PostgreSQL `fullAuthRbacAndLogoutFlow` (`ADMIN`/`OPERATOR`/`CUSTOMER` + logout `token_version` revocation) and `customerSignupOwnershipAndCors` (account takeover prevention, `403` foreign ownership, `CORS` on `401`/`403`) |
| `DashboardAndReportIntegrationTest` | 2 | 2 | 0 | 0.578s | Executive dashboard KPI aggregations & 5 SQL reports against real PostgreSQL rows |
| `TransactionConcurrencyTest` | 12 | 12 | 0 | 3.808s | Multi-threaded PostgreSQL contention tests (detailed in [`CONCURRENCY_TEST_REPORT.md`](CONCURRENCY_TEST_REPORT.md)) |

---

## 3. Foreign-Key Safe Cleanup Order

In `AuthAndRbacIntegrationTest` and sibling non-`@Transactional` integration suites, cleanup deletes records in strict child-to-parent FK order before every test so `REQUIRES_NEW` audit/failure transactions operate on committed fixtures without triggering `SQLState 23503` FK violations:

1. `transaction_audits` (references `bank_transactions`)
2. `failed_transactions` (references `bank_transactions`)
3. `bank_transactions` (references `accounts`)
4. `accounts` (references `customers`)
5. `bank_users` (references `customers` via `fk_bank_users_customer ON DELETE RESTRICT`)
6. `customers` (parent root entity)
