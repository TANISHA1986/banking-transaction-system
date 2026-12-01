# Multi-Threaded Banking Transaction Processing System

## 1. Architecture Overview

This project is a Java 17+, Spring Boot 4.2.0, Spring Data JPA, and PostgreSQL banking transaction processing system designed to handle concurrent deposits, withdrawals, fund transfers, batch execution, idempotency, durable audit/failure tracking, and SQL reporting without lost updates, deadlocks, or negative balances.

```text
HTTP Client
   │
   ▼
REST Controllers (CustomerController, AccountController, TransactionController, HealthController)
   │  @Valid DTOs + GlobalExceptionHandler
   ▼
Service Layer
   ├── CustomerService / AccountService
   ├── BatchTransactionService ──► TransactionThreadPoolExecutor (bounded LinkedBlockingQueue, named workers, SmartLifecycle)
   └── TransactionService (@Transactional)
         ├── Pessimistic write locking (SELECT ... FOR UPDATE; ascending ID lock order for transfers)
         ├── Idempotency (existsByTransactionId + DB UNIQUE constraint)
         └── TransactionRecordingService (REQUIRES_NEW for durable failure & audit persistence)
   │
   ▼
PostgreSQL (customers, accounts, bank_transactions, transaction_audits, failed_transactions)
```

Detailed design documents:
- Architecture: [docs/architecture.md](docs/architecture.md)
- Database Design: [docs/database-design.md](docs/database-design.md)
- Concurrency Design: [docs/concurrency-design.md](docs/concurrency-design.md)
- Thread Pool & Batch Design: [docs/thread-pool-design.md](docs/thread-pool-design.md)
- Testing Strategy: [docs/testing-strategy.md](docs/testing-strategy.md)
- SQL Performance Analysis: [docs/sql-performance-analysis.md](docs/sql-performance-analysis.md)
- Completion Checklist: [docs/assignment-completion-checklist.md](docs/assignment-completion-checklist.md)

---

## 2. Configure PostgreSQL

1. Install and start PostgreSQL locally on port `5432`.
2. Ensure `psql` is available on your `PATH` (for example, `C:\Program Files\PostgreSQL\16\bin`).

---

## 3. Configure Environment Variables Securely

Credentials are never hardcoded in `application.properties` or `application-test.properties`. Set them in your Windows PowerShell session before running the application or integration tests:

```powershell
$env:DB_USERNAME = "postgres"
$env:DB_PASSWORD = "your_postgres_password"
$env:TEST_DB_USERNAME = "postgres"
$env:TEST_DB_PASSWORD = "your_postgres_password"
```

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DB_USERNAME` | No | `postgres` | Main database (`banking_db`) username |
| `DB_PASSWORD` | Yes | — | Main database (`banking_db`) password |
| `TEST_DB_USERNAME` | No | `postgres` | Isolated test database (`banking_test_db`) username |
| `TEST_DB_PASSWORD` | Yes | — | Isolated test database (`banking_test_db`) password |

---

## 4. Create the Databases and Apply DDL

Create both the main database (`banking_db`) and the isolated test database (`banking_test_db`), then apply the DDL scripts in order:

```powershell
$env:PGPASSWORD = "your_postgres_password"

psql -U postgres -c "CREATE DATABASE banking_db;"
psql -U postgres -c "CREATE DATABASE banking_test_db;"

# Option A — Consolidated complete schema (all tables, constraints & indexes)
psql -U postgres -d banking_db -v ON_ERROR_STOP=1 -f database/ddl/000_complete_schema.sql

# Option B — Modular DDL scripts in order
psql -U postgres -d banking_db -f database/ddl/001_create_customers.sql
psql -U postgres -d banking_db -f database/ddl/002_create_accounts.sql
psql -U postgres -d banking_db -f database/ddl/003_create_transactions.sql
psql -U postgres -d banking_db -f database/ddl/004_performance_indexes.sql
```

> `spring.jpa.hibernate.ddl-auto` is `none` in `application.properties` and `validate` in `application-test.properties` (`banking_test_db` automatically initializes `001`–`004` via `spring.sql.init.schema-locations`).

---

## 5. Load Seed Data

Load the idempotent sample dataset (`5` customers, `7` accounts including `ACTIVE`/`INACTIVE`/`FROZEN`, `19` multi-day transactions including `12` `SUCCESS` transactions on Account 1, audit entries, and `4` failed/rejected rows; safe for repeat execution):

```powershell
psql -U postgres -d banking_db -f database/seed/seed_data.sql
```

---

## 6. Run the Spring Boot Application

From `banking-transaction-system/backend`:

```powershell
cd banking-transaction-system\backend
.\mvnw.cmd spring-boot:run
```

If using a local Maven installation and explicit JDK path on Windows PowerShell:

```powershell
$env:JAVA_HOME = "C:\path\to\jdk-17+"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
cd banking-transaction-system\backend
mvn spring-boot:run
```

The backend listens on `http://localhost:8080`.

---

## 7. Execute APIs (PowerShell `Invoke-RestMethod` Examples)

### Health Check
```powershell
Invoke-RestMethod -Uri "http://localhost:8080/api/v1/health" -Method Get
```

### Customers & Accounts
```powershell
# Create customer
Invoke-RestMethod -Uri "http://localhost:8080/api/customers" -Method Post -ContentType "application/json" -Body '{"fullName":"Meera Joshi","email":"meera.joshi@example.com","phone":"9876501234"}'

# Open account
Invoke-RestMethod -Uri "http://localhost:8080/api/accounts" -Method Post -ContentType "application/json" -Body '{"customerId":1,"accountType":"SAVINGS","initialBalance":5000.00}'

# Lookup account
Invoke-RestMethod -Uri "http://localhost:8080/api/accounts/1" -Method Get

# Update account status (ACTIVE / INACTIVE / FROZEN)
Invoke-RestMethod -Uri "http://localhost:8080/api/accounts/1/status" -Method Patch -ContentType "application/json" -Body '{"status":"FROZEN"}'
```

### Transactions & Batch Processing
```powershell
# Deposit
Invoke-RestMethod -Uri "http://localhost:8080/api/transactions/deposit" -Method Post -ContentType "application/json" -Body '{"transactionId":"API-DEP-001","accountId":1,"amount":500.00,"description":"Cash deposit"}'

# Withdrawal
Invoke-RestMethod -Uri "http://localhost:8080/api/transactions/withdraw" -Method Post -ContentType "application/json" -Body '{"transactionId":"API-WDR-001","accountId":1,"amount":200.00,"description":"ATM withdrawal"}'

# Transfer
Invoke-RestMethod -Uri "http://localhost:8080/api/transactions/transfer" -Method Post -ContentType "application/json" -Body '{"transactionId":"API-TRF-001","sourceAccountId":1,"destinationAccountId":2,"amount":300.00,"description":"Rent transfer"}'

# Lookup by transactionId and account history
Invoke-RestMethod -Uri "http://localhost:8080/api/transactions/API-TRF-001" -Method Get
Invoke-RestMethod -Uri "http://localhost:8080/api/transactions/account/1?page=0&size=20&sortBy=createdAt&sortDir=desc" -Method Get

# Concurrent batch processing
Invoke-RestMethod -Uri "http://localhost:8080/api/transactions/batch" -Method Post -ContentType "application/json" -Body '{"batchId":"API-BATCH-001","transactions":[{"transactionId":"B-001","type":"DEPOSIT","destinationAccountId":1,"amount":100.00},{"transactionId":"B-002","type":"TRANSFER","sourceAccountId":1,"destinationAccountId":2,"amount":50.00}]}'
```

---

## 8. Run Automated Tests

From `banking-transaction-system/backend`:

```powershell
# Unit & WebMVC slice tests (no PostgreSQL required — 112 passed, 0 failed)
.\mvnw.cmd test "-Dtest=CustomerServiceTest,AccountServiceTest,TransactionServiceTest,TransactionRecordingServiceTest,BatchTransactionServiceTest,TransactionThreadPoolExecutorTest,CustomerControllerTest,AccountControllerTest,TransactionControllerTest,BatchTransactionControllerTest"

# Full unit + PostgreSQL integration & concurrency suite (requires banking_test_db & TEST_DB_PASSWORD)
.\mvnw.cmd test "-Dgroups=!benchmark"
```

---

## 9. Run the 50,000+ Performance Benchmarks

`StressBenchmark50kTest` + `Benchmark50kHarness` execute an identical 50,000-transaction deterministic workload across **1, 5, 10, and 20 workers** in controlled 250-item chunks (`queueCapacity = 500`), sampling `HikariPoolMXBean` live and asserting exact balance conservation and DB table counts:

```powershell
cd banking-transaction-system\backend
.\mvnw.cmd test "-Dgroups=benchmark-50k"
```

---

## 10. Execute the Five SQL Reports

Run from `banking-transaction-system/`:

```powershell
$env:PGPASSWORD = "your_postgres_password"

# Report 1: Top 10 accounts by transaction volume
psql -U postgres -d banking_db -f database/reports/01_top_10_accounts_by_volume.sql

# Report 2: Failed transactions grouped by reason
psql -U postgres -d banking_db -f database/reports/02_failed_transactions_by_reason.sql

# Report 3: Daily transaction amount by transaction type
psql -U postgres -d banking_db -f database/reports/03_daily_transaction_amount_by_type.sql

# Report 4: Accounts with more than N transactions (parameterized via -v min_tx_count)
psql -U postgres -d banking_db -v min_tx_count=10 -f database/reports/04_accounts_with_more_than_n_transactions.sql

# Report 5: Complete transaction history for a customer (parameterized via -v customer_id)
psql -U postgres -d banking_db -v customer_id=1 -f database/reports/05_customer_transaction_history.sql

# SQL Proficiency & Safe Transactional SQL Examples (uses BEGIN...ROLLBACK against banking_test_db)
psql -U postgres -d banking_test_db -f database/queries/sql_proficiency_and_transactional_examples.sql
```

---

## 11. Actual Benchmark Results & Concurrency Trade-offs

> [!NOTE]
> **Phase 3 Verified Results (`banking_test_db`):**
> - **Unit & WebMVC tests:** **112 passed, 0 failed, 0 skipped** across 10 non-database test classes.
> - **PostgreSQL integration & concurrency tests (`banking_test_db`):** **42 passed, 0 failed** recorded in Phase 3 verification (5 new integration/concurrency test methods added subsequently await re-run with `TEST_DB_PASSWORD`).
> - **50,000-transaction stress benchmark (`StressBenchmark50kTest` + `Benchmark50kHarness`):** Every worker configuration processed **50,000 submitted transactions** (`45,000` successful, `5,000` expected business failures, `0` pool rejections) with exact balance and audit/failure count verification.
> - **SQL reports, indexes & final integrity check:** All 5 SQL reports executed cleanly, both indexes in `database/ddl/004_performance_indexes.sql` were created and verified, 4 `EXPLAIN ANALYZE` queries ran cleanly (using sequential scans on the small seeded dataset), `seed_data.sql` passed repeat idempotency verification, and final checks confirmed **7 accounts present**, **Account 1 has 12 successful transactions**, and **0 accounts have negative balances**.

| Workers | Dataset Size | Chunk Size / Queue | Expected Behaviour & Trade-off | Measured Completed TPS (`45,000` success / `5,000` expected business failures / `0` pool rejections) |
|---|---|---|---|---|
| **1** | 50,000 txns | 250 / 500 | Zero cross-thread lock contention; limited to 1 DB connection at a time | **369.61 TPS** |
| **5** | 50,000 txns | 250 / 500 | Parallelism across the 10 shared accounts; low lock-wait overhead | **752.66 TPS** |
| **10** | 50,000 txns | 250 / 500 | Worker count matches 10 active accounts; peak measured throughput | **819.09 TPS** |
| **20** | 50,000 txns | 250 / 500 | Workers exceed 10 active accounts (20 < HikariCP max 30); row-level lock contention on shared accounts reduces scaling vs 10 workers | **800.82 TPS** |

### Key Architectural Trade-offs
1. **Pessimistic locking (`SELECT ... FOR UPDATE`) vs Optimistic locking (`@Version`)**: Chosen to guarantee strict serialisation on hot accounts without application-level retry storms; trade-off is lock-wait serialization when worker count exceeds distinct hot accounts.
2. **Ascending ID lock ordering in transfers**: Eliminates circular-wait deadlocks (`A -> B` vs `B -> A`) with zero retry overhead.
3. **Bounded `ThreadPoolExecutor` + chunked submission**: `CHUNK_SIZE = 250` with `queueCapacity = 500` avoids holding 50,000 `Future` objects in heap memory while preserving back-pressure (`TaskRejectedException`).
4. **`Propagation.REQUIRES_NEW` for failure/audit recording**: Ensures failed/rejected attempts commit permanently even when the outer transaction rolls back to release row locks.

---

## 12. Troubleshooting

- **`mvnw.cmd` fails with `JAVA_HOME not found` or wrong Java version:** Set `$env:JAVA_HOME` to the **JDK root directory** (not `\bin`) and prepend `$env:JAVA_HOME\bin` to `$env:Path`.
- **`fe_sendauth: no password supplied` / HikariCP startup failure:** Ensure `$env:DB_PASSWORD` (for `spring-boot:run`) or `$env:TEST_DB_PASSWORD` (for PostgreSQL tests) is set in your shell session before launching Maven or `psql`.
- **PostgreSQL `FOR UPDATE` / `REQUIRES_NEW` test errors (`23503` FK violation in integration tests):** Integration test classes that invoke `REQUIRES_NEW` services must **not** be annotated `@Transactional`; commit fixture customers/accounts via `saveAndFlush` / `TransactionTemplate` and clean up in `@AfterEach`.
