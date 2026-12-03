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

## 3. Current Execution Results (`2026-12-03`)

Separate execution status against `banking_test_db` in the current evaluation environment:

| Configuration | Execution Status | Submitted | Accepted | Successful | Failed / Biz-Rejected | Pool Rejected | Execution Time | Completed TPS | Successful TPS | Hikari Peak (A/T/M/Wait) | Exceptions / Consistency |
|:---:|:---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| **1 Worker** (`benchmark50k_1Worker`) | **NOT RUN** *(1)* | — | — | — | — | — | — | — | — | — | Cannot connect without `TEST_DB_PASSWORD` in shell |
| **5 Workers** (`benchmark50k_5Workers`) | **NOT RUN** *(1)* | — | — | — | — | — | — | — | — | — | Cannot connect without `TEST_DB_PASSWORD` in shell |
| **10 Workers** (`benchmark50k_10Workers`) | **NOT RUN** *(1)* | — | — | — | — | — | — | — | — | — | Cannot connect without `TEST_DB_PASSWORD` in shell |
| **20 Workers** (`benchmark50k_20Workers`) | **PASSED** (`2026-12-03 13:35:41`) *(2)* | 50,000 | 50,000 | 45,000 | 5,000 | 0 | **79,960 ms (`79.96 s`)** | **625.31** | **562.78** | `24 / 29 / 30 / awaiting=14` (`endIdle=29`) | **0 unhandled errors**; monetary & row-count assertions passed |

*(1) Separate runs of `1`, `5`, and `10` worker configurations could not be re-executed in this session because `TEST_DB_PASSWORD` is unset in the non-interactive shell (`fe_sendauth: no password supplied`). Running them individually earlier (`13:24`–`13:34`) overwrote `TEST-com.newgen.banking.service.StressBenchmark50kTest.xml` when `benchmark50k_20Workers` ran last at `13:34:21–13:35:44`.*  
*(2) Verified directly in [`backend/target/surefire-reports/TEST-com.newgen.banking.service.StressBenchmark50kTest.xml`](../../backend/target/surefire-reports/TEST-com.newgen.banking.service.StressBenchmark50kTest.xml): HikariCP observation logged verbatim as `Connection pool pressure observed (peakAwaiting=14, peakActive=24/30)`.*

---

## 4. Historical Phase 3 Comparative Baseline (Pre-Existing Documentation Record)

Prior comparative execution across all four configurations in one consolidated `StressBenchmark50kTest` run was previously documented in [`README.md`](../../README.md) and [`docs/testing-strategy.md`](../testing-strategy.md):

| Workers | Submitted | Successful | Expected Business Failures | Pool Rejections | Measured Completed TPS *(Phase 3)* | Elapsed Time / Hikari Details |
|:---:|---:|---:|---:|---:|---:|---|
| **1** | 50,000 | 45,000 | 5,000 | 0 | **369.61 TPS** | Not preserved individually in Phase 3 docs |
| **5** | 50,000 | 45,000 | 5,000 | 0 | **752.66 TPS** | Not preserved individually in Phase 3 docs |
| **10** | 50,000 | 45,000 | 5,000 | 0 | **819.09 TPS** | Not preserved individually in Phase 3 docs |
| **20** | 50,000 | 45,000 | 5,000 | 0 | **800.82 TPS** | Not preserved individually in Phase 3 docs |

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
