# PostgreSQL Integration Test Report

## 1. Test Profile & Isolation Guarantees

Integration tests annotate `@SpringBootTest` + `@ActiveProfiles("test")`, binding strictly to `jdbc:postgresql://localhost:5432/banking_test_db` (`application-test.properties`), initializing DDL scripts `001`–`006` cleanly, validating Hibernate schema (`ddl-auto=validate`), and cleaning dependent tables in strict child-to-parent foreign-key order without touching `banking_db`.

> **Execution Evidence Status:** Verified in Surefire XML reports on disk recorded on **`2026-12-03 14:48–14:54`** (**`11` integration/repository/concurrency classes = `59` tests passed in full run, `0` failed, `0` skipped**, including `TransactionControllerIntegrationTest` (`8` methods in the full run; subsequently re-verified solo on **`2026-12-03 15:08:20`** for `duplicateTransactionId_ShouldReturn409AndNotChangeBalanceTwice`), `AccountRepositoryIntegrationTest` (`4`), `DatabaseConstraintsIntegrationTest` (`5`), `BankingSystemApplicationTests` (`1`), and `TransactionConcurrencyTest` (`12`)).

---

## 2. Verified Integration Class Summary (`2026-12-03 14:48–15:08`)

| Test Class | Tests | Passed | Failed / Errors | Time | Verified Integration Scope |
|---|---:|---:|---:|---:|---|
| `BatchTransactionIntegrationTest` | 10 | 10 | 0 | 1.444s | End-to-end `/api/transactions/batch` execution on PostgreSQL, mixed success/failed/rejected outcomes, `batchId` persistence |
| `TransactionControllerIntegrationTest` | 8 *(1 solo at 15:08)* | 8 *(1)* | 0 | 13.976s *(15:08)* | Deposit, withdrawal, transfer HTTP `201`/`400`/`404`/`409`/`422`, transfer overdraft balance rollback + persistent `FAILED` rows, duplicate `409` idempotency (`IT-DUP-001`) |
| `AccountControllerIntegrationTest` | 6 | 6 | 0 | 3.417s | Customer/account DB persistence, `NG...` sequence assignment, status updates (`ACTIVE`/`INACTIVE`/`FROZEN`) |
| `CustomerControllerIntegrationTest` | 6 | 6 | 0 | 0.382s | Customer creation/lookup/update and PostgreSQL unique email enforcement |
| `DatabaseConstraintsIntegrationTest` | 5 | 5 | 0 | 0.331s | PostgreSQL `CHECK` (`balance >= 0`, `amount > 0`) and `UNIQUE` schema constraints |
| `AccountRepositoryIntegrationTest` | 4 | 4 | 0 | 0.160s | JPA sequence nextval, lookup, and `PESSIMISTIC_WRITE` queries on PostgreSQL |
| `TransactionQueryAndExtensionsIntegrationTest` | 3 | 3 | 0 | 0.900s | Paged transaction filters, failure reason search, execution audit join retrieval |
| `AuthAndRbacIntegrationTest` | 2 | 2 | 0 | 4.283s | Real PostgreSQL `fullAuthRbacAndLogoutFlow` (`ADMIN`/`OPERATOR`/`CUSTOMER` + logout `token_version` revocation) and `customerSignupOwnershipAndCors` (account takeover prevention, `403` foreign ownership, `CORS` on `401`/`403`) |
| `DashboardAndReportIntegrationTest` | 2 | 2 | 0 | 0.378s | Executive dashboard KPI aggregations & 5 SQL reports against real PostgreSQL rows |
| `BankingSystemApplicationTests` | 1 | 1 | 0 | 13.641s | Full Spring Boot context & Hibernate `ddl-auto=validate` boot on `banking_test_db` |
| `TransactionConcurrencyTest` | 12 | 12 | 0 | 0.818s | Multi-threaded PostgreSQL contention tests (detailed in [`CONCURRENCY_TEST_REPORT.md`](CONCURRENCY_TEST_REPORT.md)) |

---

## 3. Foreign-Key Safe Cleanup Order

In `AuthAndRbacIntegrationTest` and sibling non-`@Transactional` integration suites, cleanup deletes records in strict child-to-parent FK order before every test so `REQUIRES_NEW` audit/failure transactions operate on committed fixtures without triggering `SQLState 23503` FK violations:

1. `transaction_audits` (references `bank_transactions`)
2. `failed_transactions` (references `bank_transactions`)
3. `bank_transactions` (references `accounts`)
4. `accounts` (references `customers`)
5. `bank_users` (references `customers` via `fk_bank_users_customer ON DELETE RESTRICT`)
6. `customers` (parent root entity)
