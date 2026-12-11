# REST API Specification & Integration Reference

## 1. Overview

The **Banking Transaction Processing System** exposes RESTful APIs for customer onboarding, account lifecycle management, core financial transactions (deposit, withdrawal, transfer), asynchronous batch transaction submission, and historical audit retrieval.

All endpoints adhere to standard HTTP verbs and status codes:
- `200 OK`: Successful retrieval or query
- `201 Created`: Resource successfully created or transaction committed
- `400 Bad Request`: Validation failure (malformed payload, invalid format, missing field, `InvalidTransactionException`)
- `404 Not Found`: Target entity (customer, account, or transaction) does not exist
- `409 Conflict`: Business state or duplicate conflict (e.g., duplicate customer email, duplicate `transactionId`, `FROZEN`/`INACTIVE` account)
- `422 Unprocessable Content`: Business rule failure (e.g., insufficient account balance)
- `503 Service Unavailable`: Bounded transaction thread pool saturated (`TaskRejectedException`)
- `500 Internal Server Error`: Unexpected server or database exception

---

## 2. Standard Error Response Schema

All error responses from `@RestControllerAdvice` in [GlobalExceptionHandler.java](../backend/src/main/java/com/newgen/banking/exception/GlobalExceptionHandler.java) follow `ApiErrorResponse`:

```json
{
  "timestamp": "2026-11-30T15:30:00.123456",
  "status": 422,
  "error": "Unprocessable Content",
  "message": "Insufficient balance in account NG1000000001 (available: 50.00, requested: 500.00)",
  "path": "/api/transactions/withdraw",
  "validationErrors": null
}
```

For bean validation failures (`400 Bad Request`), the `validationErrors` map contains field-specific validation messages:

```json
{
  "timestamp": "2026-11-30T15:30:00.123456",
  "status": 400,
  "error": "Bad Request",
  "message": "Validation failed for one or more request fields",
  "path": "/api/transactions/deposit",
  "validationErrors": {
    "amount": "Transaction amount must be greater than zero",
    "accountId": "Account ID is required"
  }
}
```

---

## 3. Customer Management APIs

### 3.1 Create Customer
- **Endpoint:** `POST /api/customers`
- **Description:** Registers a new customer with a unique email address.
- **Request Body (`CustomerRequest`):**
  ```json
  {
    "fullName": "Aarav Sharma",
    "email": "aarav.sharma@example.com",
    "phone": "9876543210"
  }
  ```
  - `fullName`: String (Required, 2–100 chars, letters, spaces, hyphens, periods)
  - `email`: String (Required, valid email format, max 150 chars, unique)
  - `phone`: String (Optional, 10–15 digits)
- **Responses:**
  - `201 Created`:
    ```json
    {
      "id": 1,
      "fullName": "Aarav Sharma",
      "email": "aarav.sharma@example.com",
      "phone": "9876543210",
      "createdAt": "2026-11-28T09:00:00"
    }
    ```
  - `400 Bad Request`: Validation failure on name, email format, or phone.
  - `409 Conflict`: Email already registered.

### 3.2 List All Customers
- **Endpoint:** `GET /api/customers`
- **Description:** Retrieves all customers.
- **Response `200 OK`:** Array of `CustomerResponse` objects.

### 3.3 List Customers (Paginated & Sorted)
- **Endpoint:** `GET /api/customers/paged?page=0&size=20&sortBy=id&sortDir=asc`
- **Query Parameters:**
  - `page`: Integer $\ge 0$ (default: `0`)
  - `size`: Integer $1 \dots 100$ (default: `20`)
  - `sortBy`: `id`, `fullName`, `email`, `createdAt` (default: `id`)
  - `sortDir`: `asc`, `desc` (default: `asc`)
- **Response `200 OK`:** `PagedResponse<CustomerResponse>` with page metadata.

### 3.4 Get Customer by ID
- **Endpoint:** `GET /api/customers/{id}`
- **Responses:**
  - `200 OK`: `CustomerResponse` JSON.
  - `404 Not Found`: Customer does not exist.

---

## 4. Account Management APIs

### 4.1 Open Account
- **Endpoint:** `POST /api/accounts`
- **Description:** Creates an account (`SAVINGS` or `CURRENT`) for an existing customer. Generates an account number from `account_number_seq` prefixed with `NG` (e.g. `NG1000000001`).
- **Request Body (`AccountRequest`):**
  ```json
  {
    "customerId": 1,
    "accountType": "SAVINGS",
    "initialBalance": 1500.00
  }
  ```
  - `customerId`: Long (Required, positive)
  - `accountType`: Enum (`SAVINGS`, `CURRENT`) (Required)
  - `initialBalance`: BigDecimal (Optional, defaults to `0.00`, non-negative, max 2 decimal places)
- **Responses:**
  - `201 Created`:
    ```json
    {
      "id": 1,
      "accountNumber": "NG1000000001",
      "customerId": 1,
      "accountType": "SAVINGS",
      "balance": 1500.00,
      "status": "ACTIVE",
      "createdAt": "2026-11-28T09:05:00",
      "updatedAt": "2026-11-28T09:05:00"
    }
    ```
  - `400 Bad Request`: Negative initial balance or invalid account type.
  - `404 Not Found`: Customer does not exist.

### 4.2 Get Account by ID
- **Endpoint:** `GET /api/accounts/{id}`
- **Responses:**
  - `200 OK`: `AccountResponse` JSON.
  - `404 Not Found`: Account does not exist.

### 4.3 Get Accounts by Customer ID
- **Endpoint:** `GET /api/accounts/customer/{customerId}`
- **Responses:**
  - `200 OK`: Array of `AccountResponse` objects.
  - `404 Not Found`: Customer does not exist.

### 4.4 List Accounts (Paginated)
- **Endpoint:** `GET /api/accounts?page=0&size=20&sortBy=id&sortDir=asc`
- **Responses:**
  - `200 OK`: `PagedResponse<AccountResponse>` with pagination metadata.

### 4.5 Get Account by Account Number
- **Endpoint:** `GET /api/accounts/number/{accountNumber}`
- **Responses:**
  - `200 OK`: `AccountResponse` JSON.
  - `404 Not Found`: Account number does not exist.

### 4.6 Update Account Status
- **Endpoint:** `PATCH /api/accounts/{id}/status`
- **Description:** Updates an account lifecycle status (`ACTIVE`, `INACTIVE`, or `FROZEN`) under row-level locking.
- **Request Body (`AccountStatusUpdateRequest`):**
  ```json
  {
    "status": "FROZEN"
  }
  ```
- **Responses:**
  - `200 OK`: Updated `AccountResponse` JSON.
  - `400 Bad Request`: Invalid account ID or missing/invalid `status`.
  - `404 Not Found`: Account does not exist.

---

## 5. Core Banking Transaction APIs

### 5.1 Deposit Funds
- **Endpoint:** `POST /api/transactions/deposit`
- **Description:** Deposits an amount into an active account. Protected by pessimistic row lock (`SELECT ... FOR UPDATE`).
- **Request Body (`DepositRequest`):**
  ```json
  {
    "transactionId": "TXN-DEP-20261128-001",
    "accountId": 1,
    "amount": 500.00,
    "description": "Salary deposit"
  }
  ```
  - `transactionId`: String (Optional, auto-generated UUID if omitted, max 64 chars)
  - `accountId`: Long (Required, positive)
  - `amount`: BigDecimal (Required, positive, max 2 decimals)
  - `description`: String (Optional, max 255 chars)
- **Responses:**
  - `201 Created`:
    ```json
    {
      "id": 1,
      "transactionId": "TXN-DEP-20261128-001",
      "transactionType": "DEPOSIT",
      "amount": 500.00,
      "sourceAccountId": null,
      "sourceAccountNumber": null,
      "destinationAccountId": 1,
      "destinationAccountNumber": "NG1000000001",
      "status": "SUCCESS",
      "description": "Salary deposit",
      "failureReason": null,
      "createdAt": "2026-11-28T09:10:00"
    }
    ```
  - `400 Bad Request`: Invalid transaction payload, non-positive amount, >2 decimal places, or invalid account ID (`InvalidTransactionException`).
  - `404 Not Found`: Account ID does not exist.
  - `409 Conflict`: Account is `FROZEN` or `INACTIVE`, or `transactionId` has already been processed.

### 5.2 Withdraw Funds
- **Endpoint:** `POST /api/transactions/withdraw`
- **Description:** Withdraws an amount from an active account. Acquires pessimistic row lock before reading balance.
- **Request Body (`WithdrawalRequest`):**
  ```json
  {
    "transactionId": "TXN-WDR-20261128-002",
    "accountId": 1,
    "amount": 200.00,
    "description": "ATM cash withdrawal"
  }
  ```
- **Responses:**
  - `201 Created`: `TransactionResponse` JSON with `status: "SUCCESS"`.
  - `400 Bad Request`: Invalid request (`InvalidTransactionException` or bean validation error).
  - `404 Not Found`: Account does not exist.
  - `409 Conflict`: Account is `FROZEN`/`INACTIVE`, or duplicate transaction ID.
  - `422 Unprocessable Content`: Insufficient account balance.

### 5.3 Transfer Funds
- **Endpoint:** `POST /api/transactions/transfer`
- **Description:** Transfers funds between two distinct accounts. Deadlock-free two-row locking in ascending ID order.
- **Request Body (`TransferRequest`):**
  ```json
  {
    "transactionId": "TXN-TRF-20261128-003",
    "sourceAccountId": 1,
    "destinationAccountId": 2,
    "amount": 350.00,
    "description": "Invoice reimbursement"
  }
  ```
  - `sourceAccountId`: Long (Required, positive)
  - `destinationAccountId`: Long (Required, positive, must be different from source)
  - `amount`: BigDecimal (Required, positive, max 2 decimals)
- **Responses:**
  - `201 Created`: `TransactionResponse` JSON with both source and destination account details.
  - `400 Bad Request`: Invalid request or `sourceAccountId` equals `destinationAccountId` (`InvalidTransactionException`).
  - `404 Not Found`: Either source or destination account does not exist.
  - `409 Conflict`: Either account is `FROZEN`/`INACTIVE`, or duplicate transaction ID.
  - `422 Unprocessable Content`: Source account balance is insufficient.

---

## 6. Concurrent Batch Processing API

### 6.1 Submit Transaction Batch
- **Endpoint:** `POST /api/transactions/batch`
- **Description:** Concurrently executes up to 1,000 transactions across the bounded thread pool. Returns per-item execution results and wall-clock throughput (TPS) metrics.
- **Request Body (`BatchTransactionRequest`):**
  ```json
  {
    "batchId": "BATCH-PAYROLL-001",
    "transactions": [
      {
        "transactionId": "TXN-B01-001",
        "type": "DEPOSIT",
        "sourceAccountId": null,
        "destinationAccountId": 1,
        "amount": 2500.00,
        "description": "Monthly payroll"
      },
      {
        "transactionId": "TXN-B01-002",
        "type": "TRANSFER",
        "sourceAccountId": 1,
        "destinationAccountId": 2,
        "amount": 500.00,
        "description": "Auto savings"
      }
    ]
  }
  ```
  - `batchId`: String (Optional, auto-generated if blank)
  - `transactions`: List of 1 to 1,000 `BatchTransactionItem`s.
- **Response `200 OK` (`BatchTransactionResult`):**
  ```json
  {
    "batchId": "BATCH-PAYROLL-001",
    "startedAt": "2026-11-28T09:15:00.100",
    "completedAt": "2026-11-28T09:15:00.250",
    "durationMs": 150,
    "totalSubmitted": 2,
    "accepted": 2,
    "rejected": 0,
    "successful": 2,
    "failed": 0,
    "tps": 13.33,
    "workerCount": 5,
    "queueCapacity": 500,
    "results": [
      {
        "transactionId": "TXN-B01-001",
        "type": "DEPOSIT",
        "amount": 2500.00,
        "status": "SUCCESS",
        "failureReason": null
      },
      {
        "transactionId": "TXN-B01-002",
        "type": "TRANSFER",
        "amount": 500.00,
        "status": "SUCCESS",
        "failureReason": null
      }
    ]
  }
  ```

---

## 7. Transaction History & Audit APIs

### 7.1 Get Transaction by Transaction ID
- **Endpoint:** `GET /api/transactions/{transactionId}`
- **Responses:**
  - `200 OK`: `TransactionResponse` JSON.
  - `404 Not Found`: Transaction not found.

### 7.2 Get Account Transaction History (Paginated)
- **Endpoint:** `GET /api/transactions/account/{accountId}?page=0&size=20&sortBy=createdAt&sortDir=desc`
- **Query Parameters:**
  - `page`: Page index $\ge 0$ (default: `0`)
  - `size`: Items per page $1 \dots 100$ (default: `20`)
  - `sortBy`: `id`, `amount`, `status`, `transactionType`, `createdAt` (default: `createdAt`)
  - `sortDir`: `asc`, `desc` (default: `desc`)
- **Responses:**
  - `200 OK`: `PagedResponse<TransactionResponse>` with pagination metadata.
  - `404 Not Found`: Account does not exist.

---

## 8. Health Check & Operations Endpoints

- `GET /api/v1/health` $\to$ `200 OK` (`{"status":"UP","application":"BankCore","message":"Backend is running successfully"}`)
- `GET /actuator/health` $\to$ `200 OK` (Spring Boot Actuator health)
- `GET /api/dashboard/summary` (`?fromDate=&toDate=`) $\to$ `200 OK` (`DashboardSummaryResponse` aggregates, daily trends, type distribution, recent transactions, recent failures, and top active accounts)
- `GET /api/transactions` (`?page=&size=&sortBy=&sortDir=&search=&type=&status=&accountId=&customerId=&fromDate=&toDate=`) $\to$ `200 OK` (`PagedResponse<TransactionDetailResponse>`)
- `GET /api/transactions/{transactionId}/details` $\to$ `200 OK` (`TransactionDetailResponse` with `audits`)
- `GET /api/transactions/customer/{customerId}` $\to$ `200 OK` (`PagedResponse<TransactionDetailResponse>`)
- `GET /api/transactions/failed` (`?page=&size=&sortDir=&errorCategory=&search=&fromDate=&toDate=`) $\to$ `200 OK` (`PagedResponse<FailedTransactionDetailResponse>`)
- `PUT /api/customers/{id}` $\to$ `200 OK` (`CustomerResponse`), `409 Conflict` on duplicate email
- `GET /api/customers/paged` (`?search=`) $\to$ `200 OK` (`PagedResponse<CustomerResponse>`)
- `GET /api/accounts` (`?search=&status=&accountType=`) $\to$ `200 OK` (`PagedResponse<AccountResponse>`)
- `GET /api/reports/top-accounts`, `/failed-by-reason`, `/failed-by-category`, `/daily-volume`, `/high-activity-accounts`, `/customer-history/{customerId}` $\to$ `200 OK`
  - `GET /api/reports/failed-by-category` (`?fromDate=&toDate=`) $\to$ Returns `{ totalFailedTransactions, categories: [{ errorCategory, transactionCount, attemptedAmount, percentageOfFailures }] }` grouped by normalized failure category (`INSUFFICIENT_BALANCE`, `ACCOUNT_NOT_FOUND`, `INACTIVE_ACCOUNT`, `INVALID_TRANSACTION`, `DUPLICATE_TRANSACTION`, `OTHER`).
  - `GET /api/reports/high-activity-accounts?minTxCount=15` $\to$ Accepts positive integer threshold (`1` to `1,000,000`), validates cleanly (`400 Bad Request` on `<= 0` or invalid input), and executes parameterized SQL returning accounts exceeding `minTxCount` successful transactions.
- `GET /api/system/metrics` $\to$ `200 OK` (`SystemMetricsResponse`: worker pool size/active/queued/remaining/completed/rejected & HikariCP metrics; no credentials exposed)

---

## 9. Authentication, Customer Signup & Account Opening Approval APIs

### 9.1 Authentication & Signup (`/api/auth`)
- `POST /api/auth/login` $\to$ Authenticates `ADMIN`, `OPERATOR`, or `CUSTOMER` via BCrypt + issues HS256 JWT (`Authorization: Bearer <token>`). Unverified `CUSTOMER` accounts (`email_verified = false`) are rejected with `401 Unauthorized`.
- `POST /api/auth/customer/email-otp/send` $\to$ Validates and normalizes `email` (rejecting incomplete formats such as `user@gmail`, `user@`, `@gmail.com`, `user.com`), rejects duplicate emails (`409 Conflict`), enforces a `60`-second resend cooldown (`429 Too Many Requests`), generates a BCrypt-hashed 6-digit OTP (`10`-minute TTL), and dispatches a styled HTML verification email via `JavaMailSender` (never logs or returns the OTP).
- `POST /api/auth/customer/email-otp/verify` $\to$ Verifies the 6-digit OTP against `email_verifications` (`5`-attempt limit and expiry check) and returns a single-use `verificationToken` (`30`-minute TTL).
- `POST /api/auth/customer/signup` $\to$ Public `CUSTOMER` signup requiring `username`, `fullName`, `email`, optional `phone`, `password` (8–128 chars), matching `confirmPassword`, and single-use `verificationToken` from OTP verification. Rejects unverified emails (`400 Bad Request`) and duplicate customer email takeover (`409 Conflict`). Creates `customers` + `bank_users` (`CUSTOMER`, `email_verified = true`) with **0 bank accounts**.
- `POST /api/auth/change-password` $\to$ Authenticated (`ADMIN`, `OPERATOR`, or `CUSTOMER`) password update requiring `currentPassword`, `newPassword` (8–128 chars), and `confirmPassword` (validated to match `newPassword` cleanly with `"Passwords do not match."`).
- `POST /api/admin/users` (`ADMIN` Role Only) $\to$ Internal `ADMIN`/`OPERATOR`/`CUSTOMER` account provisioning requiring `username`, `fullName`, `email`, `password` (8–128 chars), matching `confirmPassword`, and `role`. Public admin signup remains intentionally disabled.
- `GET /api/auth/me`, `GET /api/auth/validate`, `POST /api/auth/logout` $\to$ Session inspection and server-side `token_version` revocation.

### 9.2 Customer Account Opening Requests (`/api/customer` — `CUSTOMER` Role Only)
- `POST /api/customer/account-requests` $\to$ Submits a `PENDING` `SAVINGS` or `CURRENT` opening request (`accountType`, optional `initialBalance` $\ge 0$). Derives `customerId` strictly from JWT; prevents duplicate `PENDING` request for the same account type (`409 Conflict`). Creates **no** active bank account.
- `GET /api/customer/account-requests` $\to$ Lists authenticated customer's own requests (`PENDING`, `APPROVED`, `REJECTED`, plus `rejectionReason` / `createdAccountNumber`).
- `GET /api/customer/account-requests/{requestId}` $\to$ Ownership-enforced single request lookup (`403 Forbidden` on cross-customer IDOR access).
- `POST /api/customer/accounts` $\to$ Returns `403 Forbidden` (customers must submit an account opening request for admin approval).

### 9.3 Admin Account Opening Review (`/api/admin/account-requests` — `ADMIN` Role Only)
- `GET /api/admin/account-requests?status=PENDING&page=0&size=20` $\to$ Paginated review queue filtered optionally by `PENDING`, `APPROVED`, or `REJECTED`.
- `POST /api/admin/account-requests/{id}/approve` $\to$ Acquires pessimistic `FOR UPDATE` lock on request row, atomically creates `ACTIVE` `NG...` account via `AccountService`, sets `APPROVED` + `reviewedBy` + `reviewedAt`, commits, and sends an HTML Approval Email strictly to the DB-stored customer email (`notificationStatus = SENT` or `FAILED`). Duplicate approval clicks return `409 Conflict`.
- `POST /api/admin/account-requests/{id}/reject` (`{"rejectionReason": "..."}`) $\to$ Validates rejection reason (3–500 chars), sets `REJECTED` (creates no account), commits, and sends an HTML Rejection Email including the rejection reason and support guidance.
- `POST /api/admin/account-requests/{id}/retry-notification` $\to$ Pessimistically locked manual SMTP email retry when `notificationStatus` is `FAILED`; blocks duplicate email sends (`409 Conflict`) once `notificationStatus` is `SENT`.

> **Security & Transport Note:** Stateless Spring Security enforces JWT validation, BCrypt hashing, strict `ADMIN`/`OPERATOR`/`CUSTOMER` role separation, CORS restricted to `http://localhost:5173` and `http://127.0.0.1:5173`, and `SecurityHeadersFilter` (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`). SMTP credentials (`MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM`) are externalized exclusively via environment variables and sanitized out of API responses and logs.
