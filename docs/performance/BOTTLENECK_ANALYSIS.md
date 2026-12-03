# Bottleneck Analysis

## 1. Confirmed Bottlenecks Observed in Implementation & Benchmarks

| Bottleneck Source | Architectural Mechanism | Direct Observed Evidence | Mitigation / Operational Control |
|---|---|---|---|
| **Hot-Account Row Lock Serialization** | `findByIdForUpdate` / `findByIdsForUpdate` acquire PostgreSQL `SELECT ... FOR UPDATE` row locks held for the full `@Transactional` duration | `Benchmark50kHarness` cycles across only `10` active accounts (with `25%` transfers locking pairs `(i, i+1)`); scaling past 10 workers in Phase 3 reduced throughput (`819.09 -> 800.82 TPS`) | Required trade-off to guarantee zero lost updates and strict non-negative balances; throughput increases naturally when transactions span broader customer/account populations |
| **HikariCP Connection Contention Under Failure Bursts** | Outer transaction holds Connection 1 while `recordFailure()` (`Propagation.REQUIRES_NEW`) opens Connection 2 | In the `2026-12-03` 20-worker benchmark (`max-pool-size = 30`), `HikariSampler` measured **`peakActive = 24`**, **`peakTotal = 29`**, and **`peakAwaiting = 14`** | Sizing `hikari.maximum-pool-size` strictly greater than `max-pool-size` of workers (`30 > 20`, ideally `>= 2 * workers` if high failure rates occur) prevents `REQUIRES_NEW` self-deadlock |
| **Multi-Index Write Amplification** | Each successful `bank_transactions` write inserts into `bank_transactions` (7 indexes including `004` covering index) + `transaction_audits` (4 indexes) | `2026-12-03` 20w benchmark committed `50,000` `bank_transactions`, `50,000` audits, and `5,000` `failed_transactions` rows in `79.96 s` | Indexes are scoped conservatively to query hot paths (`transaction_id`, `source_account_id`, `dest_account_id`, `status_created_type`, `category_reason`) |
| **Thread Pool Queue & Task Timeout Bounds** | `TransactionThreadPoolExecutor` bounds `LinkedBlockingQueue` to `500`, and `BatchTransactionService` bounds `maxInFlight = min(queueCapacity / 2, 100)` (`100` for queue `500`) | Prevents unbounded heap growth on large batches (e.g., 50,000 items processed cleanly in 250-item chunks with `0` rejections) | Protects JVM heap and PostgreSQL from sudden traffic spikes via fast `TaskRejectedException` (`503 Service Unavailable`) |

---

## 2. Why Optimizations Prioritize Correctness First

- **Avoiding Optimistic Locking Retry Storms:** Replacing `SELECT ... FOR UPDATE` with `@Version` would reduce lock wait on uncontended reads, but under `20`-worker hot-account contention it would trigger cascading `OptimisticLockException` aborts and retries.
- **Bounded Memory Over Unbounded Queues:** Submitting all `50,000` tasks into a single unbounded `ExecutorService` queue can exhaust heap memory and obscure back-pressure; chunked submission (`250` items) with `maxInFlight <= 100` keeps memory flat while fully loading worker threads.
- **No Premature Failure Recording Removal:** Even though `REQUIRES_NEW` doubles connection acquisition on `FAILED`/`REJECTED` transactions, removing `REQUIRES_NEW` would lose audit and failure evidence when outer transactions roll back. Keeping `hikari.maximum-pool-size = 30` provides headroom above the `20` max workers configured in `application.properties`.
