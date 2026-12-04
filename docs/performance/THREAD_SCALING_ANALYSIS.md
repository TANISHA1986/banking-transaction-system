# Thread Scaling Analysis

## 1. Architectural Factors Governing Worker Scaling

In BankCore (`Benchmark50kHarness` and `BatchTransactionService`), transaction throughput scales according to the interaction between **worker thread concurrency**, **account row-lock contention (`SELECT ... FOR UPDATE`)**, and **HikariCP connection leasing**:

1. **Disjoint vs Shared Account Parallelism:** The benchmark distributes load across **`10` `ACTIVE` accounts** (`ACTIVE_ACCOUNT_COUNT = 10`). Transactions targeting distinct accounts execute in parallel on PostgreSQL, whereas concurrent operations touching the same account serialize on PostgreSQL's row lock.
2. **`REQUIRES_NEW` Dual-Connection Footprint:** Every failed transaction (`5,000` of `50,000`, i.e., `10%`) holds Connection 1 in the outer transaction while borrowing Connection 2 inside `TransactionRecordingService.recordFailure(...)`. At `workers = 20`, concurrent failure bursts can briefly demand more than `20` simultaneous connections from HikariCP (`max-pool-size = 30`).

---

## 2. Evidence-Based Scaling Observations

### 2.1 Verified Comparative Scaling (`2026-12-03 14:48–14:54` Run on `banking_test_db`)

- **1 $\rightarrow$ 5 Workers (`333.08` $\rightarrow$ `714.98` TPS, `2.15x` speedup; `150.11 s` $\rightarrow$ `69.93 s`):** Moving from serial execution (`1` worker, `peakActive = 2`) to `5` workers (`peakActive = 9`, `awaiting = 0`) unlocks parallel writes across the `10` `ACTIVE` accounts with zero connection-pool wait.
- **5 $\rightarrow$ 10 Workers (`714.98` $\rightarrow$ `747.63` TPS, `+4.6%`; `69.93 s` $\rightarrow$ `66.88 s`):** Throughput peaks at **`10` workers** (`peakActive = 18`, `awaiting = 0`), aligning worker concurrency directly with the `10` distinct `ACTIVE` account locks.
- **10 $\rightarrow$ 20 Workers (`747.63` $\rightarrow$ `731.00` TPS, `-2.2%` diminishing return; `66.88 s` $\rightarrow$ `68.40 s`):** Above `10` workers, two compounding effects limit throughput:
  1. **Row-Lock Serialization:** `20` workers contending on `10` shared accounts (including 2-account `TRANSFER` locks) serialize at PostgreSQL row locks.
  2. **HikariCP Pressure from `REQUIRES_NEW`:** Because `10%` of the workload executes `recordFailure()` in a separate connection while holding the outer connection, peak connections reach `23 / 30` (`peakTotal = 29`) with **`peakAwaiting = 6` threads waiting**.

---

## 3. Scaling Summary by Regime

| Worker Regime | Relation to `10` Active Accounts | Observed Concurrency Behavior |
|---|---|---|
| **1 Worker** | `workers < hot accounts` | Zero cross-thread lock wait; bound by single-connection network + PostgreSQL commit round-trips |
| **5 Workers** | `workers < hot accounts` | Strong sub-linear scaling across multiple PostgreSQL connections |
| **10 Workers** | `workers == hot accounts` | Optimal match between concurrency and account lock cardinality in Phase 3 baseline (`819.09 TPS`) |
| **20 Workers** | `workers > hot accounts` | Diminishing returns due to 2-account `TRANSFER` lock overlap, `SELECT FOR UPDATE` queuing, and HikariCP `REQUIRES_NEW` wait (`peakAwaiting=14` on `2026-12-03`) |

---

## 4. 50,000 Transaction Comparative Benchmark (1 vs 5 vs 10 vs 20 Workers)

All four worker configurations defined in [`StressBenchmark50kTest.java`](../../backend/src/test/java/com/newgen/banking/service/StressBenchmark50kTest.java) (`benchmark50k_1Worker`, `benchmark50k_5Workers`, `benchmark50k_10Workers`, `benchmark50k_20Workers`) execute the identical deterministic `Benchmark50kHarness` workload against `banking_test_db`: every configuration processes **`50,000` submitted transactions** in 250-item chunks (`queueCapacity = 500`, `0` thread-pool rejections), consisting of **`45,000` successful transactions** (`90%`: deposits, withdrawals, transfers) and **`5,000` failed/business-rejected transactions** (`10%`: overdrafts, inactive/frozen accounts, invalid account ID).

### 4.1 Verified Benchmark Output Comparison (`TEST-com.newgen.banking.service.StressBenchmark50kTest.xml`)

The table below reflects the complete 4-tier benchmark output recorded in [`backend/target/surefire-reports/TEST-com.newgen.banking.service.StressBenchmark50kTest.xml`](../../backend/target/surefire-reports/TEST-com.newgen.banking.service.StressBenchmark50kTest.xml) (`2026-12-03 14:48–14:54`):

| Number of Workers | Total Transactions | Execution Time (seconds) | Completed TPS | Successful TPS | Successful Transactions | Failed Transactions | Performance Observation |
|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | 50,000 | 150.11 | 333.08 | 299.78 | 45,000 | 5,000 | Worker-bound serial execution (`150,112 ms`); HikariCP headroom sufficient (`active=2`, `total=11/30`, `awaiting=0`) |
| 5 | 50,000 | 69.93 | 714.98 | 643.48 | 45,000 | 5,000 | Major parallel speedup (`69,932 ms`); HikariCP headroom sufficient (`active=9`, `total=15/30`, `awaiting=0`) |
| 10 | 50,000 | 66.88 | 747.63 | 672.87 | 45,000 | 5,000 | Peak throughput & fastest execution (`66,878 ms`); aligns with 10 `ACTIVE` accounts (`active=18`, `total=20/30`, `awaiting=0`) |
| 20 | 50,000 | 68.40 | 731.00 | 657.90 | 45,000 | 5,000 | Slower than 10 workers (`68,399 ms`); row-lock contention plus HikariCP pool pressure (`active=23`, `total=29/30`, `awaiting=6`) |

> **Audit & Reconciliation Note (Screenshot Execution Times):** Separate terminal screenshots reported outside repository logs showed execution times of **`142.01 s`** (`1` worker), **`107.69 s`** (`5` workers), **`77.03 s`** (`10` workers), and **`94.29 s`** (`20` workers) across `50,000` submitted transactions per tier. Because those raw screenshot terminal outputs are not saved inside `backend/target/surefire-reports/` or `docs/presentation-assets/benchmark/`, exact `Completed TPS`, `Successful TPS`, `Successful Transactions`, and `Failed Transactions` from that specific screenshot run cannot be independently verified from disk and are intentionally not guessed here (though the deterministic `Benchmark50kHarness` contract expects `45,000` successful and `5,000` failed/business-rejected rows whenever all assertions pass, and both runs show the same performance curve peaking at **`10` workers**).

### 4.2 Execution Time Trend Across Worker Configurations

As worker concurrency increases from **`1` to `5` to `10`**, total execution time drops substantially in both observed runs (`150.11 s` $\rightarrow$ `69.93 s` $\rightarrow$ `66.88 s` in the Surefire XML output; `142.01 s` $\rightarrow$ `107.69 s` $\rightarrow$ `77.03 s` in the screenshot run):

- **1 $\rightarrow$ 5 Workers:** Moving from single-threaded execution to 5 concurrent workers eliminates single-connection serialization across network/JDBC round-trips and spreads database writes across multiple PostgreSQL connections simultaneously.
- **5 $\rightarrow$ 10 Workers:** Doubling from 5 to 10 workers continues to reduce execution time until worker count equals the **`10` `ACTIVE` benchmark accounts** (`ACTIVE_ACCOUNT_COUNT = 10` in `Benchmark50kHarness.java`), achieving maximum parallel row-level throughput without starving HikariCP connections (`awaiting = 0`).
- **10 $\rightarrow$ 20 Workers:** Execution time reverses and slows down (`66.88 s` $\rightarrow$ `68.40 s` in the Surefire XML run; `77.03 s` $\rightarrow$ `94.29 s` in the screenshot run).

### 4.3 Why 20 Workers Performs Slower Than 10 Workers

1. **PostgreSQL Row-Lock Contention on 10 Shared Accounts:** `Benchmark50kHarness` routes all active traffic across only `10` `ACTIVE` accounts, and `25%` of the workload (`12,500` transactions) executes `TRANSFER` operations that acquire pessimistic locks (`SELECT ... FOR UPDATE` in ascending account ID order) on pairs of consecutive accounts `(idx, (idx + 1) % 10)`. With `20` threads competing for `10` account locks, extra threads spend time blocked waiting on database row locks rather than increasing useful commit throughput.
2. **HikariCP Connection Pool Pressure from `REQUIRES_NEW`:** Under `10%` expected business failures/rejections (`5,000` transactions), each failing transaction holds an outer JDBC connection while calling `TransactionRecordingService.recordFailure(...)` (`Propagation.REQUIRES_NEW`), requiring a second simultaneous connection from HikariCP (`maximum-pool-size = 30`). In the verified XML run, jumping from `10` to `20` workers drove peak active connections from `18` (`awaiting = 0`) to **`23` (`total = 29/30`, `awaiting = 6`)**, showing direct connection-pool queuing overhead at 20 threads.
3. **Thread Scheduling & Context-Switching Overhead:** Beyond `10` workers, maintaining `20` active JVM worker threads introduces additional context switching and queue synchronization overhead while database row locks keep effective database concurrency capped by hot-account contention.

### 4.4 Conclusion

Based on measured execution time (and verified throughput), **10 workers (`benchmark50k_10Workers`) is the optimal configuration** for this workload:

- **Verified XML Run:** **`66.88 seconds`** fastest execution (`747.63` Completed TPS, `672.87` Successful TPS, `0` HikariCP threads awaiting connections).
- **Screenshot Run:** **`77.03 seconds`** fastest execution among the 1, 5, 10, and 20 worker runs.

At 10 workers, concurrency aligns directly with the 10 active accounts while leaving sufficient HikariCP connection headroom (`20` peak total connections out of `30` max) to handle `REQUIRES_NEW` failure-recording paths without pool queuing.
