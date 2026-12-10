# Performance Benchmark Report (50,000 Transactions)

## 1. Test Environment & Database Safety Verification

- **Benchmark Test Class:** [`StressBenchmark50kTest.java`](../../backend/src/test/java/com/newgen/banking/service/StressBenchmark50kTest.java) (`@SpringBootTest`, `@ActiveProfiles("test")`, `@Tag("benchmark-50k")`)
- **Benchmark Harness:** [`Benchmark50kHarness.java`](../../backend/src/test/java/com/newgen/banking/service/Benchmark50kHarness.java)
- **Active Test Profile Configuration (`application-test.properties`):**
  - `spring.datasource.url=jdbc:postgresql://localhost:5432/banking_test_db`
  - `spring.jpa.hibernate.ddl-auto=validate`
  - `spring.datasource.hikari.maximum-pool-size=30` (`minimum-idle=10`, `connection-timeout=30000`)
- **Database Safety:** Benchmarks run exclusively against `banking_test_db`. Production/development database `banking_db` (`application.properties`) is never referenced or modified.

---

## 2. Benchmark Method Inventory & Deterministic Workload

`StressBenchmark50kTest` defines four separate benchmark methods executing the identical 50,000-transaction deterministic workload (`chunkSize = 250`, `200` chunks, `queueCapacity = 500`):

| Worker Tier | JUnit 5 Method | Seeded Accounts | Pool Configuration |
|---|---|---|---|
| **1 Worker** | `StressBenchmark50kTest#benchmark50k_1Worker` | 10 `ACTIVE` (₹100,000.00 each) + 1 `INACTIVE` + 1 `FROZEN` | `core=1, max=1, queue=500`, prefix `bench50k-1w-` |
| **5 Workers** | `StressBenchmark50kTest#benchmark50k_5Workers` | 10 `ACTIVE` (₹100,000.00 each) + 1 `INACTIVE` + 1 `FROZEN` | `core=5, max=5, queue=500`, prefix `bench50k-5w-` |
| **10 Workers** | `StressBenchmark50kTest#benchmark50k_10Workers` | 10 `ACTIVE` (₹100,000.00 each) + 1 `INACTIVE` + 1 `FROZEN` | `core=10, max=10, queue=500`, prefix `bench50k-10w-` |
| **20 Workers** | `StressBenchmark50kTest#benchmark50k_20Workers` | 10 `ACTIVE` (₹100,000.00 each) + 1 `INACTIVE` + 1 `FROZEN` | `core=20, max=20, queue=500`, prefix `bench50k-20w-` |

### Fixed Workload Breakdown (200-Item Repeating Cycle $\times$ 250 = 50,000 Submissions)
- **40.0% (20,000 txns):** Valid `DEPOSIT` (`+₹10.00`) across 10 `ACTIVE` accounts $\rightarrow$ `SUCCESS`
- **25.0% (12,500 txns):** Valid `WITHDRAWAL` (`-₹5.00`) across 10 `ACTIVE` accounts $\rightarrow$ `SUCCESS`
- **25.0% (12,500 txns):** Valid `TRANSFER` (`₹3.00`) between consecutive `ACTIVE` accounts $\rightarrow$ `SUCCESS`
- **5.0% (2,500 txns):** Overdraft `WITHDRAWAL` (`₹999,999,999.00`) $\rightarrow$ `FAILED` (`InsufficientBalanceException`)
- **1.5% (750 txns):** `DEPOSIT` on `INACTIVE` account $\rightarrow$ `REJECTED` (`InactiveAccountException`)
- **1.5% (750 txns):** `WITHDRAWAL` on `FROZEN` account $\rightarrow$ `REJECTED` (`InactiveAccountException`)
- **2.0% (1,000 txns):** `TRANSFER` from non-existent account `999999999` $\rightarrow$ `REJECTED` (`AccountNotFoundException`)

---

## 3. Verified Execution Results (`2026-12-03 14:48–14:54`)

All four worker configurations executed cleanly in a single Maven run against `banking_test_db` (`StressBenchmark50kTest`: **4 tests, 0 failures, 0 errors, 0 skipped, total suite duration `367.035 s`**, recorded in [`TEST-com.newgen.banking.service.StressBenchmark50kTest.xml`](../../backend/target/surefire-reports/TEST-com.newgen.banking.service.StressBenchmark50kTest.xml)):

| Workers | Submitted | Accepted | Successful | Failed / Biz-Rejected | Pool Rejected | Execution Time | Completed TPS | Successful TPS | Hikari Peak (`A/T/M/Wait`) | Observation |
|:---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| **1** (`benchmark50k_1Worker`) | 50,000 | 50,000 | 45,000 | 5,000 | 0 | **150,112 ms (`150.11 s`)** | **333.08** | **299.78** | `2 / 11 / 30 / awaiting=0` (`endIdle=11`) | Worker-bound concurrency; HikariCP headroom sufficient |
| **5** (`benchmark50k_5Workers`) | 50,000 | 50,000 | 45,000 | 5,000 | 0 | **69,932 ms (`69.93 s`)** | **714.98** | **643.48** | `9 / 15 / 30 / awaiting=0` (`endIdle=15`) | Worker-bound concurrency; HikariCP headroom sufficient |
| **10** (`benchmark50k_10Workers`) | 50,000 | 50,000 | 45,000 | 5,000 | 0 | **66,878 ms (`66.88 s`)** | **747.63** | **672.87** | `18 / 20 / 30 / awaiting=0` (`endIdle=20`) | **Peak measured throughput**; row-lock serialization dominates over Hikari wait |
| **20** (`benchmark50k_20Workers`) | 50,000 | 50,000 | 45,000 | 5,000 | 0 | **68,399 ms (`68.40 s`)** | **731.00** | **657.90** | `23 / 29 / 30 / awaiting=6` (`endIdle=29`) | Connection pool pressure (`peakAwaiting=6`) + row lock contention |

All four runs passed strict post-benchmark assertions: `0` pool rejections, exact final balances across all 10 `ACTIVE` + 2 restricted accounts, exact monetary conservation, and `50,000` `bank_transactions` / `50,000` `transaction_audits` / `5,000` `failed_transactions` rows.

---

## 4. Historical Phase 3 Reference Baseline (Pre-Existing Documentation Record)

An earlier Phase 3 consolidated run recorded in [`README.md`](../../README.md) measured completed throughput of `369.61 TPS` (`1` worker), `752.66 TPS` (`5` workers), `819.09 TPS` (`10` workers), and `800.82 TPS` (`20` workers) on the identical 50,000-transaction workload, showing the same scaling knee at `10` workers.

---

## 5. How to Execute All Four Configurations Cleanly

Run the entire `@Tag("benchmark-50k")` suite in a single JVM invocation so `@AfterAll` (`Benchmark50kHarness.printComparisonTable`) prints the complete side-by-side table without overwriting individual XML files:

```powershell
$env:JAVA_HOME = "<path-to-jdk>"
$env:TEST_DB_PASSWORD = "<your_test_db_password>"
cd banking-transaction-system\backend
.\mvnw.cmd test "-Dtest=StressBenchmark50kTest"
```

Or execute one configuration at a time (saving logs between runs):

```powershell
.\mvnw.cmd test "-Dtest=StressBenchmark50kTest#benchmark50k_1Worker"
.\mvnw.cmd test "-Dtest=StressBenchmark50kTest#benchmark50k_5Workers"
.\mvnw.cmd test "-Dtest=StressBenchmark50kTest#benchmark50k_10Workers"
.\mvnw.cmd test "-Dtest=StressBenchmark50kTest#benchmark50k_20Workers"
```
