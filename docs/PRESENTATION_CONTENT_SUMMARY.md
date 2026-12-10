# Presentation Content Summary (`BankCore_Project_Evaluation.pptx`)

- **Presentation File:** [`presentation/BankCore_Project_Evaluation.pptx`](../presentation/BankCore_Project_Evaluation.pptx)
- **Total Slides:** `22` (Widescreen 16:9, Dark Navy + White + Electric Blue theme, Slide Numbers + `BankCore | Newgen Project` footer + Speaker Notes on every slide)

---

## Slide-by-Slide Content & Fact Mapping

| Slide | Title | Visual & Technical Assets | Verified Repository Source / Evidence |
|---:|---|---|---|
| **1** | Cover Page | Dark navy fintech layout, `BC` monogram, tech stack pills, 5-KPI summary card | `pom.xml`, `package.json`, `2026-12-03` test/benchmark XMLs |
| **2** | Project Overview | 4 KPI summary cards (`11` controllers, `3` roles, `253` tests, `50,000` benchmark) + Problem/Capabilities cards | `PROJECT_OVERVIEW.md`, all backend controllers/services |
| **3** | Problem Statement & Business Requirements | 6 structured Problem $\rightarrow$ BankCore Solution cards (Concurrency, Deadlocks, Idempotency, `REQUIRES_NEW` Audit, RBAC, `BigDecimal`) | `TransactionService`, `TransactionRecordingService`, `SecurityConfig` |
| **4** | Technology Stack | Verified 9-row component/version table (OpenJDK 23 / Boot 4.2.0 / PostgreSQL 17.12 / Hibernate 7.4 / JJWT 0.12.6 / React 19 / Vite 8 / Tailwind 4 / Vitest 5) | `backend/pom.xml`, `frontend/package.json`, Surefire system properties |
| **5** | Complete System Architecture | Full 4-tier editable PowerPoint vector diagram with connectors across React, Security Filters, 11 Controllers, Services/Pool, HikariCP, PostgreSQL 17 | `SYSTEM_ARCHITECTURE.md`, `SecurityConfig`, `WebConfig` |
| **6** | Application Screenshots | 5 framed screenshot evidence cards (`/`, `/admin/login`, `/customer/login`, `/admin`, `/customer/dashboard`) | `App.jsx`, `PRESENTATION_EVIDENCE_CHECKLIST.md` |
| **7** | Authentication & RBAC | Editable Auth & JWT verification flowchart + 3-role `SecurityConfig` matrix + customer takeover guard highlights | `AuthService`, `JwtService`, `JwtAuthenticationFilter`, `ProtectedRoute.jsx` |
| **8** | Admin Dashboard & Features | 7 implemented admin/ops module descriptions + 2 structured screenshot capture slots | `AdminDashboardPage.jsx`, `CustomersPage`, `AccountsPage`, `SystemMonitoringPage` |
| **9** | Customer Portal & Features | 6 customer self-service capabilities + `customerPortalApi`-only isolation + 2 screenshot capture slots | `CustomerDashboardPage`, `CustomerAccountsPage`, `CustomerPaymentsPage`, `CustomerTransactionsPage`, `CustomerProfilePage` |
| **10** | Database Design & ER Diagram | Full 6-table editable vector ER diagram (`customers`, `bank_users`, `accounts`, `bank_transactions`, `transaction_audits`, `failed_transactions`) + normalization & integrity callout | `database/ddl/000_complete_schema.sql`, `001`–`006.sql` |
| **11** | Core Transaction Processing Workflow | 11-step lifecycle pipeline + side-by-side Deposit, Withdrawal & Fund Transfer vector lanes | `TransactionService.java`, `TransactionRecordingService.java` |
| **12** | Concurrency Management & ₹10,000 Race | Pessimistic lock & bounded pool rules + visual parallel sequence for ₹10,000 balance (`₹7,000` vs `₹5,000` simultaneous withdrawals) | `AccountRepository.java`, `TransactionConcurrencyTest.java` (`@RepeatedTest(5)`) |
| **13** | Idempotency & Transaction Safety | Two-tier idempotency flowchart (`existsByTransactionId` + `uk_bank_transactions_transaction_id`) + `2026-12-03 15:08` `IT-DUP-001` test evidence | `TransactionService`, `TransactionRecordingService`, `TransactionControllerIntegrationTest.xml` |
| **14** | Logging, Audit & Exception Handling | `logback-spring.xml` pattern breakdown + verbatim `2026-12-03` SUCCESS / `INSUFFICIENT_BALANCE` / `DUPLICATE_TRANSACTION` logs + 2 terminal capture slots | `logback-spring.xml`, `GlobalExceptionHandler`, Surefire XML logs |
| **15** | JUnit Testing & Test Coverage | KPI cards (`253` full run / `246` on disk post `15:08` solo check / `12` concurrency / `36` Vitest) + breakdown table + 2 terminal capture slots | `backend/target/surefire-reports/*.xml`, Vitest run |
| **16** | 50,000 Transaction Benchmark | Exact 4-tier comparison table (`1`, `5`, `10`, `20` workers) + **2 native editable PowerPoint charts** (TPS + Execution Time / Hikari Active) + scaling summary & capture checklist | `TEST-com.newgen.banking.service.StressBenchmark50kTest.xml` (`2026-12-03 14:48–14:54`) |
| **17** | Performance Analysis & Bottlenecks | Root-cause analysis (`10` active accounts row-lock serialization, `REQUIRES_NEW` dual connections pushing `peakActive=23/30` & `awaiting=6`) + tuning levers | `Benchmark50kHarness`, `THREAD_SCALING_ANALYSIS.md`, `BOTTLENECK_ANALYSIS.md` |
| **18** | SQL Reports & Database Optimization | 5 SQL analytical reports table + `004_performance_indexes.sql` + `EXPLAIN ANALYZE` planner honesty note + psql screenshot slot | `database/reports/01..05.sql`, `INDEX_AND_QUERY_ANALYSIS.md` |
| **19** | Security & Reliability | 3-column defense-in-depth matrix + explicit client `sessionStorage` XSS transparency banner | `SecurityConfig`, `WebConfig`, `SecurityHeadersFilter`, `authSession.js` |
| **20** | Project Results & Evaluation Highlights | 6 verified deliverable achievement cards across engine, portals, tests, benchmarks, SQL & docs | Full repository verification |
| **21** | Future Enhancements | 6 planned post-evaluation roadmap items (Docker, Cloud CI/CD, Redis, Prometheus/Grafana, Async Notifications, Multi-Currency/Saga) | Explicitly separated roadmap |
| **22** | Conclusion & Thank You | Dark navy closing slide summarizing Reliability, Consistency, Security, Scalability + Q&A invitation | Evaluation summary |
