# Customer Bank Account Opening Approval Workflow

## 1. Overview

BankCore separates **customer portal registration/login** from **bank account opening**:
- Public customer self-registration (`/api/auth/customer/signup`, validated with `password` + `confirmPassword`) creates a `customers` profile and a linked `bank_users` (`CUSTOMER`) login, with **zero active bank accounts**.
- When an authenticated customer wishes to open a `SAVINGS` or `CURRENT` bank account, they submit an **Account Opening Request** (`PENDING`) rather than creating an active bank account directly.
- An authenticated **Administrator (`ADMIN`)** reviews requests from **Admin Dashboard → Account Opening Requests** and either approves (atomically creating an `ACTIVE` `NG...` account) or rejects (recording a mandatory rejection reason without creating any account).

---

## 2. End-to-End Lifecycle

```mermaid
flowchart TD
    Cust[Authenticated CUSTOMER] -->|POST /api/customer/account-requests| Validate[Validate Type, Initial Balance >= 0 & No Duplicate PENDING]
    Validate -->|Duplicate PENDING| C409[409 Conflict]
    Validate -->|Valid| SavePending["Insert account_opening_requests<br/>(status=PENDING, reqId=REQ-...)"]
    SavePending --> CustDash["Customer Dashboard & My Accounts<br/>Shows PENDING Status (0 accounts created)"]

    Admin[Authenticated ADMIN] -->|POST /api/admin/account-requests/:id/approve| LockApprove["SELECT ... FOR UPDATE<br/>Verify status == PENDING"]
    LockApprove -->|Already Reviewed| A409[409 Conflict — Prevents Duplicate Accounts]
    LockApprove -->|PENDING| CreateAcct["Atomic TX: Create ACTIVE Account<br/>+ Link created_account_id + APPROVED"]
    CreateAcct --> SendApproveMail["AccountOpeningEmailService<br/>Send Approval Email via JavaMailSender"]
    SendApproveMail -->|Success| SentStatus[notification_status = SENT]
    SendApproveMail -->|SMTP Unavailable| FailStatus["notification_status = FAILED<br/>(Account Remains ACTIVE; Retry Available)"]

    Admin -->|POST /api/admin/account-requests/:id/reject| LockReject["SELECT ... FOR UPDATE<br/>Validate Rejection Reason"]
    LockReject -->|PENDING| MarkRejected["Atomic TX: Set status=REJECTED<br/>+ rejection_reason (No Account Created)"]
    MarkRejected --> SendRejMail["AccountOpeningEmailService<br/>Send Rejection Email via JavaMailSender"]
```

---

## 3. Security, Concurrency & Email Resilience

- **RBAC Enforcement:**
  - `/api/customer/account-requests/**` requires `CUSTOMER` role and derives `customerId` strictly from the authenticated `BankUserDetails` JWT principal (blocking IDOR access to other customers' requests with `403 Forbidden`).
  - `/api/customer/accounts` (`POST`) is blocked (`403 Forbidden`) so customers cannot bypass administrator approval.
  - `/api/admin/account-requests/**` enforces `ADMIN` role (`OPERATOR` and `CUSTOMER` receive `403 Forbidden`).
- **Concurrency & Duplicate Prevention:**
  - Application-level check plus PostgreSQL partial unique index `uk_aor_customer_type_pending (customer_id, account_type) WHERE status = 'PENDING'` prevent duplicate concurrent pending submissions.
  - Pessimistic row lock (`SELECT ... FOR UPDATE` in `AccountOpeningRequestRepository.findByIdForUpdate`) plus `uk_account_opening_requests_created_account` ensure simultaneous admin approval clicks create strictly **1** bank account.
- **SMTP Email Notifications (`AccountOpeningEmailService`):**
  - Uses externalized Spring Boot `JavaMailSender` (`MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `BANKCORE_MAIL_ENABLED`, `BANKCORE_MAIL_FROM`).
  - Database commit happens before SMTP delivery so temporary SMTP outages never roll back an approved account or revert a decision to `PENDING`.
  - Delivery state is tracked in `notification_status` (`NOT_APPLICABLE`, `PENDING`, `SENT`, `FAILED`) and admins can safely retry via `POST /api/admin/account-requests/{id}/retry-notification`.
