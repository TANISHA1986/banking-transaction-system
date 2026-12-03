# Unit, WebMVC Slice & Frontend Test Report

## 1. Backend Non-DB Suite (`2026-12-03` Verified Run)

Executed on **`2026-12-03`** (`13:48:39`–`13:49:01`) via:

```powershell
.\mvnw.cmd test "-Dtest=!*IntegrationTest,!*ConcurrencyTest,!*Benchmark*,!BankingSystemApplicationTests"
```

**Aggregate Result:** **`179` tests run, `0` failed, `0` errors, `0` skipped** across **`27` test classes** (`BUILD SUCCESS` in `30.737 s`).

### 1.1 Service & Thread Pool Unit Tests (`13` Classes — `100` Tests)

| Test Class | Tests | Passed | Failed | Skipped | Time | Verified Scenarios |
|---|---:|---:|---:|---:|---:|---|
| `TransactionThreadPoolExecutorTest` | 15 | 15 | 0 | 0 | 1.113s | Property bounds (`max >= core`, `keepAlive >= 0`, prefix non-blank), `SmartLifecycle`, queue capacity saturation, `TaskRejectedException`, shutdown drain |
| `AccountServiceTest` | 14 | 14 | 0 | 0 | 0.129s | Sequence-backed `NG...` account generation, `ACTIVE`/`INACTIVE`/`FROZEN` transitions, negative balance guards |
| `BatchTransactionServiceTest` | 14 | 14 | 0 | 0 | 0.386s | Chunked `Future` resolution, `TimeoutException`, cancellation, `FAILED` vs `REJECTED` vs `poolRejected`, worker MDC cleanup |
| `TransactionServiceTest` | 14 | 14 | 0 | 0 | 0.166s | Deposit/withdraw/transfer logic, self-transfer block, ascending ID lock ordering, pre-check duplicate `transactionId`, decimal scale validation |
| `CustomerServiceTest` | 8 | 8 | 0 | 0 | 0.064s | Registration, duplicate email checks, DTO projection, lookup errors |
| `TransactionRecordingServiceTest` | 7 | 7 | 0 | 0 | 0.063s | Success `REQUIRED` recording, `REQUIRES_NEW` failure recording, `getMostSpecificCause()` duplicate translation |
| `AuthServiceAndAdminUserServiceTest` | 6 | 6 | 0 | 0 | 0.455s | BCrypt login, customer takeover guard, `token_version` increment on logout, admin user creation/enablement |
| `CustomerPortalServiceTest` | 5 | 5 | 0 | 0 | 0.249s | Ownership check blocking foreign `accountId`/`transactionId`, own account opening without foreign `customerId` |
| `ReportServiceTest` | 5 | 5 | 0 | 0 | 0.284s | Native SQL row mapping for all 5 SQL reports (`limit`, `minTxCount`, date range, customer ID) |
| `TransactionQueryServiceTest` | 5 | 5 | 0 | 0 | 0.234s | Specification filtering (`search`, `type`, `status`, `customerId`, `dateRange`), audit detail joins |
| `CustomerExtensionsServiceTest` | 4 | 4 | 0 | 0 | 0.025s | Paged search sorting & customer profile update uniqueness checks |
| `AccountExtensionsServiceTest` | 2 | 2 | 0 | 0 | 0.583s | Filtered/paged account listings |
| `SystemMetricsServiceTest` | 1 | 1 | 0 | 0 | 0.083s | Live worker pool & HikariCP metric snapshot aggregation |

### 1.2 Security, JWT, Config & WebMVC Slice Tests (`14` Classes — `79` Tests)

| Test Class | Tests | Passed | Failed | Skipped | Time | Verified Scenarios |
|---|---:|---:|---:|---:|---:|---|
| `AccountControllerTest` | 12 | 12 | 0 | 0 | 1.966s | Account CRUD/status JSON contracts, `400`/`404`/`405` validation responses |
| `BatchTransactionControllerTest` | 12 | 12 | 0 | 0 | 2.476s | Nested `@Valid` batch items, transfer source != dest, empty batch rejection |
| `SecurityAuthorizationWebMvcTest` | 9 | 9 | 0 | 0 | 3.749s | Unauthenticated/expired/revoked JWT (`401`), CORS headers on `401`/`403`, `ADMIN` vs `OPERATOR` vs `CUSTOMER` authorization matrix |
| `CustomerControllerTest` | 8 | 8 | 0 | 0 | 1.272s | Customer POST/GET/PUT validation & duplicate email `409` contracts |
| `TransactionControllerTest` | 8 | 8 | 0 | 0 | 0.360s | Deposit/withdraw/transfer HTTP status codes (`201`, `400`, `404`, `409`, `422`) |
| `ReportControllerTest` | 5 | 5 | 0 | 0 | 0.598s | All 5 report endpoint mappings & query param validation |
| `TransactionQueryControllerTest` | 5 | 5 | 0 | 0 | 0.695s | Ledger search, failed transactions, customer/details query contracts |
| `AdminBootstrapInitializerTest` | 4 | 4 | 0 | 0 | 2.624s | Idempotent initial `ADMIN` creation from env vars & safe skip when unset |
| `CustomerExtensionsControllerTest` | 4 | 4 | 0 | 0 | 0.219s | Paged search and update HTTP contracts |
| `JwtServiceTest` | 4 | 4 | 0 | 0 | 0.754s | HS256 claim serialization (`uid`, `role`, `tv`, `customerId`), tampered token rejection |
| `CorsAndSecurityHeadersTest` | 3 | 3 | 0 | 0 | 4.181s | Security headers (`nosniff`, `DENY`, `no-store`), `localhost:5173` preflight, blocked foreign origin |
| `AccountExtensionsControllerTest` | 2 | 2 | 0 | 0 | 0.279s | Paged accounts endpoint contracts |
| `DashboardControllerTest` | 2 | 2 | 0 | 0 | 0.747s | KPI summary & date-filtered summary contracts |
| `SystemControllerTest` | 1 | 1 | 0 | 0 | 0.588s | `/api/system/metrics` JSON serialization |

---

## 2. Frontend Vitest Suite (`2026-12-03` Verified Run)

Executed on **`2026-12-03 13:51:03`** via `npm.cmd run test`: **`10` files passed, `36` tests passed, `0` failed, `0` skipped** (`30.79 s`).

| Test File | Tests | Scope Covered |
|---|---:|---|
| `customerPortal.test.jsx` | 8 | Customer dashboard, account opening (no client `customerId`), deposit/withdraw (`422`)/transfer (`403`)/receipts, URL filter sync + retry, profile update (`409` + resync isolation) |
| `roleShellAndRoutes.test.jsx` | 5 | Role-scoped `Sidebar`, `Topbar` identity/sign-out/search isolation, cross-role `ProtectedRoute` redirects |
| `authInfrastructure.test.jsx` | 5 | Bearer header interceptor, public login/signup omission, `401` single-transition cleanup, `AuthProvider` lifecycle |
| `authPortals.test.jsx` | 4 | Welcome portal navigation, `AdminLoginPage` (no signup + `CUSTOMER` block), `CustomerAuthPage` login/signup + `409` |
| `OpenAccountModal.test.jsx` | 4 | Existing & inline customer creation inside admin Open Account modal |
| `AdminDashboardPage.test.jsx` | 2 | Admin dashboard KPI summary & security status notice |
| `CustomersAndPayments.test.jsx` | 2 | Admin customer pagination/creation & payment confirmation/receipt |
| `DashboardPage.test.jsx` | 2 | Executive dashboard charts & API error recovery |
| `SystemMonitoringPage.test.jsx` | 2 | Worker pool & HikariCP telemetry rendering |
| `formatters.test.js` | 2 | INR & date formatter helpers |
