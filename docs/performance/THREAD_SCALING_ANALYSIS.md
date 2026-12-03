# Thread Scaling Analysis

## 1. Architectural Factors Governing Worker Scaling

In BankCore (`Benchmark50kHarness` and `BatchTransactionService`), transaction throughput scales according to the interaction between **worker thread concurrency**, **account row-lock contention (`SELECT ... FOR UPDATE`)**, and **HikariCP connection leasing**:

1. **Disjoint vs Shared Account Parallelism:** The benchmark distributes load across **`10` `ACTIVE` accounts** (`ACTIVE_ACCOUNT_COUNT = 10`). Transactions targeting distinct accounts execute in parallel on PostgreSQL, whereas concurrent operations touching the same account serialize on PostgreSQL's row lock.
2. **`REQUIRES_NEW` Dual-Connection Footprint:** Every failed transaction (`5,000` of `50,000`, i.e., `10%`) holds Connection 1 in the outer transaction while borrowing Connection 2 inside `TransactionRecordingService.recordFailure(...)`. At `workers = 20`, concurrent failure bursts can briefly demand more than `20` simultaneous connections from HikariCP (`max-pool-size = 30`).

---

## 2. Evidence-Based Scaling Observations

### 2.1 Historical Phase 3 Baseline Scaling (`README.md` / `testing-strategy.md`)

- **1 $\rightarrow$ 5 Workers (`369.61` $\rightarrow$ `752.66` TPS, ~2.04x speedup):** Moving from serial execution (`1` worker) to `5` workers utilizes multi-core JVM execution and parallel PostgreSQL row writes across the `10` active accounts with minimal lock overlap.
- **5 $\rightarrow$ 10 Workers (`752.66` $\rightarrow$ `819.09` TPS, +8.8%):** Throughput peaks around `10` workers because worker parallelism matches the `10` distinct `ACTIVE` accounts, maximizing parallel account utilization.
- **10 $\rightarrow$ 20 Workers (`819.09` $\rightarrow$ `800.82` TPS, -2.2% diminishing return):** Once workers (`20`) exceed the distinct hot accounts (`10`), extra threads stall waiting on `SELECT ... FOR UPDATE` locks held by sibling workers—particularly during `TRANSFER` operations, which lock two consecutive accounts (`idx` and `idx+1`). Context switching and lock-wait overhead outweigh additional concurrency.

### 2.2 Latest Observed 20-Worker Run (`2026-12-03 13:34:21 – 13:35:41`)

- On the freshly captured single-tier 20-worker execution (`TEST-com.newgen.banking.service.StressBenchmark50kTest.xml`), `benchmark50k_20Workers` completed `50,000` transactions in **`79.96 s`** (`625.31` completed TPS, `562.78` successful TPS).
- Live HikariCP sampling recorded:
  - **`peakActive = 24` / `maxPoolSize = 30`** (`peakTotal = 29`)
  - **`peakAwaiting = 14` threads** waiting for database connections
- This empirical telemetry confirms that under 20 active worker threads with `10%` `REQUIRES_NEW` dual-connection failure paths, both **PostgreSQL row-lock serialization across 10 accounts** and **HikariCP connection contention (`peakAwaiting = 14`)** throttle further scaling beyond ~10 workers.

*(Note: Fresh separate runs for 1, 5, and 10 workers could not be re-executed in this session without `TEST_DB_PASSWORD`; exact scaling curves for the current environment require re-running all four tiers together.)*

---

## 3. Scaling Summary by Regime

| Worker Regime | Relation to `10` Active Accounts | Observed Concurrency Behavior |
|---|---|---|
| **1 Worker** | `workers < hot accounts` | Zero cross-thread lock wait; bound by single-connection network + PostgreSQL commit round-trips |
| **5 Workers** | `workers < hot accounts` | Strong sub-linear scaling across multiple PostgreSQL connections |
| **10 Workers** | `workers == hot accounts` | Optimal match between concurrency and account lock cardinality in Phase 3 baseline (`819.09 TPS`) |
| **20 Workers** | `workers > hot accounts` | Diminishing returns due to 2-account `TRANSFER` lock overlap, `SELECT FOR UPDATE` queuing, and HikariCP `REQUIRES_NEW` wait (`peakAwaiting=14` on `2026-12-03`) |
