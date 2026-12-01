# Comprehensive Testing Strategy

## 1. Overview

Testing in a financial transaction system must prove not only that individual methods work in isolation, but that the entire system preserves ACID guarantees, prevents lost updates, eliminates deadlocks, and sustains high throughput under concurrent load.

Our test suite is organized into distinct, layered testing tiers:
1. Unit Tests (Service & Executor layers)
2. WebMVC Controller Slice Tests
3. PostgreSQL Integration Tests
4. Multi-Threaded Concurrency Tests
5. Progressive Performance Benchmarks (200 transactions)
6. Unified 50,000-Transaction Stress Benchmark (1, 5, 10, 20 workers)

---

## 2. Test Architecture & Database Isolation

```mermaid
flowchart TD
    subgraph TestSuites ["Test Execution Suites"]
        UNIT["Unit Tests<br/>(Mockito / POJO)"]
        MOCKMVC["WebMVC Slice Tests<br/>(@WebMvcTest / MockMvc)"]
        INTEG["Integration Tests<br/>(@SpringBootTest)"]
        CONCURR["Concurrency Tests<br/>(Multi-Threaded Real DB)"]
        BENCH["Benchmark Tests<br/>(Progressive 200 & Unified 50k Stress)"]
    end

    subgraph Targets ["Execution Targets"]
        MEMORY["In-Memory JVM (No Database)"]
        TEST_DB[("banking_test_db<br/>(Isolated PostgreSQL)")]
        PROD_DB[("banking_db<br/>(Production - NEVER TOUCHED)")]
    end

    UNIT --> MEMORY
    MOCKMVC --> MEMORY
    INTEG --> TEST_DB
    CONCURR --> TEST_DB
    BENCH --> TEST_DB
```

### 2.1 Complete Database Isolation
- **Production Database (`banking_db`):** Defined in `application.properties`. Never touched by automated tests.
- **Test Database (`banking_test_db`):** Configured in `application-test.properties` under `@ActiveProfiles("test")`. Schema DDLs (`001`, `002`, `003`) execute via Spring SQL initialization.
- **Deterministic Clean-up:** Integration tests use `@BeforeEach` and `@AfterEach` lifecycle hooks calling `deleteAllInBatch()` in foreign-key order (`transaction_audits` $\to$ `failed_transactions` $\to$ `bank_transactions` $\to$ `accounts` $\to$ `customers`), guaranteeing a clean slate before and after every test run.

---

## 3. Test Suites & Coverage Breakdown

### 3.1 Unit & WebMVC Slice Tests (112 Tests — 100% Passing)
Verified in clean Maven runs with zero external database dependencies:

| Test Class | Focus Area | Test Count | Status |
|---|---|:---:|:---:|
| `CustomerServiceTest` | Customer registration, duplicate email validation, pagination, DTO mapping | 8 | PASSED |
| `AccountServiceTest` | Account creation, sequence generation, status updates (`ACTIVE`/`INACTIVE`/`FROZEN`), balance checks | 14 | PASSED |
| `TransactionServiceTest` | Deposit, withdrawal, transfer business rules, ascending lock ordering, `InvalidTransactionException`, duplicate detection | 14 | PASSED |
| `TransactionRecordingServiceTest` | Atomic success recording, `REQUIRES_NEW` failure recording, `getMostSpecificCause()` duplicate handling | 7 | PASSED |
| `BatchTransactionServiceTest` | Concurrent batch execution, `TimeoutException`, cancellation, domain `REJECTED` vs `FAILED` vs `poolRejected[]`, MDC cleanup, real bounded pool saturation | 14 | PASSED |
| `TransactionThreadPoolExecutorTest` | Config validation (`maxPoolSize >= corePoolSize`, `keepAliveSeconds >= 0`, non-blank prefix), idempotent start, queue saturation, rejection policy, shutdown | 15 | PASSED |
| `CustomerControllerTest` | REST endpoint validation, HTTP 201/400/404/409 response contracts | 8 | PASSED |
| `AccountControllerTest` | REST endpoint validation, `PATCH /api/accounts/{id}/status`, 405 method-not-allowed, HTTP 200/201/400/404 response contracts | 12 | PASSED |
| `TransactionControllerTest` | Core transaction endpoints, `InvalidTransactionException` (400), 201/400/404/409/422/503 contracts | 8 | PASSED |
| `BatchTransactionControllerTest` | Batch `@Valid` item validation, cross-field rules, JSON contracts, payload size constraints | 12 | PASSED |

---

### 3.2 Multi-Threaded Concurrency & PostgreSQL Integration Tests
Historical Phase 3 execution against isolated `banking_test_db` (`TEST_DB_PASSWORD`) passed **42 tests with 0 failures**. Following subsequent test additions (`AccountControllerIntegrationTest` status update persistence, `TransactionControllerIntegrationTest` transfer rollback persistence, and 3 additional concurrency scenarios in `TransactionConcurrencyTest`), the expanded PostgreSQL suite awaits re-execution with `TEST_DB_PASSWORD`. `TransactionConcurrencyTest.java` now includes 8 multi-threaded tests (with strict `future.get()` propagation so worker exceptions never fail silently):

1. **`concurrentDeposits_ShouldAllSucceedAndBalanceIsAccurate`:** Concurrent deposits into one account verify zero lost updates and exact final balance.
2. **`concurrentWithdrawals_ShouldNeverProduceNegativeBalance`:** Concurrent withdrawals verify exact permitted deductions and non-negative final balance.
3. **`mandatoryRaceCondition_ExactlyOneWithdrawalShouldSucceed` (`@RepeatedTest(5)`):** Account has ₹10,000; simultaneous ₹7,000 and ₹5,000 withdrawals verify exactly one succeeds and balance remains non-negative.
4. **`concurrentDuplicateTransactionIds_ShouldAllowOnlyOne`:** Concurrent submissions with the same `transactionId` verify at most one succeeds and duplicates throw `DuplicateTransactionException`.
5. **`oppositeDirectionTransfers_ShouldCompleteWithoutDeadlock`:** Simultaneous opposite-direction transfers ($A \to B$ and $B \to A$) verify sorted ID locking eliminates deadlocks and total money is conserved.
6. **`independentAccountPairs_ShouldTransferInParallelWithoutCrossContention`:** Concurrent transfers across disjoint account pairs verify parallel execution without cross-pair interference.
7. **`highContentionMixedOperations_ShouldConserveTotalBalanceWithoutNegativeBalances`:** 12 concurrent mixed deposits/withdrawals/transfers verify conservation of funds and zero negative balances.
8. **`concurrentFailedTransfers_ShouldRollbackBalancesAndPersistFailureRecords`:** Concurrent insufficient-balance transfers verify zero balance mutation alongside committed `FAILED` and audit records.

---

### 3.3 Performance & Stress Benchmarks (Measured on `banking_test_db`)
- **Progressive Benchmarks (`TransactionBenchmarkTest.java`):**
  - Runs mixed batches (50, 200, 500, 1000) and progressive 200-transfer runs across 1, 5, 10, and 20 workers with throughput (TPS), duration in milliseconds, and HikariCP metrics.
- **Unified 50,000-Transaction Stress Benchmark (`StressBenchmark50kTest.java` + `Benchmark50kHarness.java`):**
  - Executes the identical 50,000-transaction deterministic workload (40% deposit, 25% withdrawal, 25% transfer, 5% insufficient-balance failure, 1.5% `INACTIVE` account, 1.5% `FROZEN` account, 2% non-existent account) across **1, 5, 10, and 20 workers** in 200 controlled chunks of 250 (`queueCapacity = 500`).
  - Samples `HikariPoolMXBean` live every 25 ms during execution, calculates `completedTps` and `successfulTps`, prints a comparative summary table (`@AfterAll`), and enforces exact per-account balances, monetary conservation, and `bank_transactions` / `transaction_audits` / `failed_transactions` row counts.
  - **Verified Phase 3 Measured Results (50,000 submitted per tier):**

| Workers | Submitted | Successful | Expected Business Failures | Pool Rejections | Completed TPS |
|:---:|---:|---:|---:|---:|---:|
| **1** | 50,000 | 45,000 | 5,000 | 0 | **369.61** |
| **5** | 50,000 | 45,000 | 5,000 | 0 | **752.66** |
| **10** | 50,000 | 45,000 | 5,000 | 0 | **819.09** |
| **20** | 50,000 | 45,000 | 5,000 | 0 | **800.82** |

---

### 3.4 Seed Data, SQL Reports & Final Database Integrity (`banking_test_db`)
- **Seed Idempotency:** `database/seed/seed_data.sql` executed cleanly across repeat runs without creating duplicate rows or using destructive `DELETE` statements.
- **SQL Reports & Indexes:** All 5 reporting scripts (`01`–`05`) executed successfully, both composite indexes from `database/ddl/004_performance_indexes.sql` were created and verified, and 4 `EXPLAIN ANALYZE` queries were run (PostgreSQL selected sequential scans due to the small seeded dataset size).
- **Final Database Integrity Check:** 7 accounts present, Account 1 has 12 successful (`SUCCESS`) transactions, and 0 accounts have negative balances.

---

## 4. How to Execute Test Suites

### Running All 10 Unit & WebMVC Test Classes (112 Tests, No DB Required)
```powershell
cd banking-transaction-system\backend
.\mvnw.cmd clean test "-Dtest=CustomerServiceTest,AccountServiceTest,TransactionServiceTest,TransactionRecordingServiceTest,BatchTransactionServiceTest,TransactionThreadPoolExecutorTest,CustomerControllerTest,AccountControllerTest,TransactionControllerTest,BatchTransactionControllerTest"
```

### Running Concurrency Tests (Requires Local PostgreSQL)
```powershell
$env:TEST_DB_PASSWORD="your_postgres_password"
cd banking-transaction-system\backend
.\mvnw.cmd test "-Dtest=TransactionConcurrencyTest"
```

### Running Progressive Benchmarks (Requires Local PostgreSQL)
```powershell
$env:TEST_DB_PASSWORD="your_postgres_password"
cd banking-transaction-system\backend
.\mvnw.cmd test "-Dtest=TransactionBenchmarkTest"
```

### Running Unified 50,000-Transaction Stress Benchmark Across All 4 Worker Tiers
```powershell
$env:TEST_DB_PASSWORD="your_postgres_password"
cd banking-transaction-system\backend
.\mvnw.cmd test "-Dtest=StressBenchmark50kTest"
```
