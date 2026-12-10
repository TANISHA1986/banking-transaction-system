# Presentation Evidence & Screenshot Capture Checklist

## 1. Evidence Folder Structure Created

All screenshot assets belong in [`docs/presentation-assets/`](presentation-assets/) organized strictly by category:

```text
docs/presentation-assets/
├── application/
├── benchmark/
├── junit/
├── logs/
└── database/
```

> **Verification Transparency:** No `.png`/`.jpg` screenshot files existed inside the repository at the time this presentation was generated, and Chrome DevTools remote debugging was disabled on the local browser session. Accordingly, **zero fake UI or terminal screenshots were generated**. All presentation numbers and verbatim log excerpts come directly from verified `2026-12-03` Maven Surefire XML reports and repository source files, while every missing visual screenshot is listed below for quick manual capture prior to presenting.

---

## 2. Exact Screenshots to Capture Manually

### A. Live Web Application (`docs/presentation-assets/application/`)
Ensure backend (`http://localhost:8080`) and frontend (`http://localhost:5173`) are running cleanly, then capture at `1440x900`:

| Target Filename (`docs/presentation-assets/application/...`) | Target Slide(s) | Exact Page / State to Capture |
|---|---|---|
| `welcome-page.png` | Slide 6 | Open `http://localhost:5173/` (`WelcomePage`) showing Continue as Admin & Continue as Customer cards |
| `admin-login.png` | Slide 6 | Open `http://localhost:5173/admin/login` (`AdminLoginPage`) showing login form & no-public-signup notice |
| `customer-auth.png` | Slide 6 | Open `http://localhost:5173/customer/login` or `/customer/signup` (`CustomerAuthPage`) |
| `admin-dashboard.png` | Slide 6 | Sign in as Admin $\rightarrow$ `http://localhost:5173/admin` (KPI cards + charts) |
| `admin-dashboard-tabs.png` | Slide 8 | `/admin` Overview / Reports tab + Top Accounts table |
| `admin-accounts-telemetry.png` | Slide 8 | `/accounts` (status controls) or `/system-monitoring` (Worker Pool & HikariCP charts) |
| `customer-dashboard.png` | Slide 6 | Sign in as Customer $\rightarrow$ `http://localhost:5173/customer/dashboard` (Balances + Recent Activity) |
| `customer-accounts-payments.png` | Slide 9 | `/customer/accounts` or `/customer/payments` showing `TransactionReceipt` |
| `customer-transactions.png` | Slide 9 | `/customer/transactions` with filter active and receipt `Drawer` open |

---

### B. 50,000-Transaction Benchmarks (`docs/presentation-assets/benchmark/`)
Run each command against `banking_test_db` (`$env:TEST_DB_PASSWORD` set) and capture readable terminal crops of each summary box:

| Target Filename (`docs/presentation-assets/benchmark/...`) | Target Slide | Command to Run & Capture |
|---|---|---|
| `bench-50k-1w.png` | Slide 16 | `.\mvnw.cmd test "-Dtest=StressBenchmark50kTest#benchmark50k_1Worker"` |
| `bench-50k-5w.png` | Slide 16 | `.\mvnw.cmd test "-Dtest=StressBenchmark50kTest#benchmark50k_5Workers"` |
| `bench-50k-10w.png` | Slide 16 | `.\mvnw.cmd test "-Dtest=StressBenchmark50kTest#benchmark50k_10Workers"` |
| `bench-50k-20w.png` | Slide 16 | `.\mvnw.cmd test "-Dtest=StressBenchmark50kTest#benchmark50k_20Workers"` |
| `bench-50k-summary.png` | Slide 16 | `.\mvnw.cmd test "-Dtest=StressBenchmark50kTest"` (`@AfterAll` comparative summary box) |

---

### C. JUnit 5 & Integration Tests (`docs/presentation-assets/junit/`)

| Target Filename (`docs/presentation-assets/junit/...`) | Target Slide | Command to Run & Capture |
|---|---|---|
| `maven-full-test-summary.png` | Slide 15 | `.\mvnw.cmd test` (`Tests run: 253, Failures: 0, Errors: 0, Skipped: 0`) |
| `duplicate-tx-and-concurrency.png` | Slide 15 | `.\mvnw.cmd test "-Dtest=TransactionControllerIntegrationTest#duplicateTransactionId_ShouldReturn409AndNotChangeBalanceTwice,TransactionConcurrencyTest"` |
| `auth-rbac-integration.png` | Slide 7 / 15 | `.\mvnw.cmd test "-Dtest=AuthAndRbacIntegrationTest"` |

---

### D. Structured Application Logs (`docs/presentation-assets/logs/`)

| Target Filename (`docs/presentation-assets/logs/...`) | Target Slide | Evidence to Capture |
|---|---|---|
| `txn-success-and-insufficient-balance.png` | Slide 14 | Terminal/Spring Boot console showing `Committed ... result=SUCCESS durationMs=...` and `Recorded failure ... result=FAILED ... errorCategory=INSUFFICIENT_BALANCE` |
| `duplicate-rejection-log.png` | Slide 14 | Terminal log from `IT-DUP-001` showing `Duplicate transaction rejected result=REJECTED errorCategory=DUPLICATE_TRANSACTION` |

---

### E. PostgreSQL Reports & EXPLAIN (`docs/presentation-assets/database/`)

| Target Filename (`docs/presentation-assets/database/...`) | Target Slide | Command to Run & Capture (`banking_test_db` only) |
|---|---|---|
| `sql-reports-and-explain.png` | Slide 18 | `psql -U postgres -d banking_test_db -f database/reports/01_top_10_accounts_by_volume.sql` + `EXPLAIN (ANALYZE, BUFFERS)` query output |
