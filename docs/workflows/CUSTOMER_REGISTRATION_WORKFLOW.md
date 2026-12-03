# Customer Registration Workflow

This workflow covers **public customer self-registration** (`POST /api/auth/customer/signup` via `CustomerAuthPage` at `/customer/signup`), including **account-takeover prevention** against pre-existing admin-created `customers` profiles.

---

## 1. Workflow Diagram

```mermaid
flowchart TD
    START["POST /api/auth/customer/signup<br/>(username, fullName, email, phone, password)"]
    VALID{"@Valid CustomerSignupRequest<br/>username regex, email format, 8..128 password"}
    NORM["Trim fullName/phone; lowercase username & email"]
    CHK_USER{"bank_users existsByUsernameIgnoreCase?"}
    CHK_EMAIL{"bank_users existsByEmailIgnoreCase?"}
    CHK_CUST{"customers existsByEmailIgnoreCase?<br/>(Account Takeover Guard)"}
    INS_CUST["INSERT INTO customers (full_name, email, phone)"]
    INS_USER["BCrypt encode password + INSERT INTO bank_users<br/>(role=CUSTOMER, customer_id FK, enabled=true, token_version=1)"]
    GEN_JWT["JwtService.generateToken(savedUser)"]
    OK["201 Created: LoginResponse (token, Bearer, expiresAt, UserSummaryDto)"]
    FAIL400["400 Bad Request: validationErrors"]
    FAIL409["409 Conflict: DuplicateResourceException"]

    START --> VALID
    VALID -->|Invalid| FAIL400
    VALID -->|Valid| NORM --> CHK_USER
    CHK_USER -->|Yes| FAIL409
    CHK_USER -->|No| CHK_EMAIL
    CHK_EMAIL -->|Yes| FAIL409
    CHK_EMAIL -->|No| CHK_CUST
    CHK_CUST -->|Yes| FAIL409
    CHK_CUST -->|No| INS_CUST --> INS_USER --> GEN_JWT --> OK
```

---

## 2. Implementation Specification

- **Input (`CustomerSignupRequest`):**
  - `username` (`@NotBlank`, 3–64 chars, `^[a-zA-Z0-9._-]+$`)
  - `fullName` (`@NotBlank`, max 100 chars)
  - `email` (`@NotBlank`, `@Email`, max 150 chars)
  - `phone` (optional; if provided, `^[0-9]{10,15}$`)
  - `password` (`@NotBlank`, 8–128 chars)
- **Validation:**
  - Server-side `SecurityConfig` permits unauthenticated `POST /api/auth/customer/signup`; `AuthController` enforces `@Valid`.
  - Role is **hardcoded server-side** to `UserRole.CUSTOMER` (`AuthService.customerSignup`)—clients cannot pass or escalate role/customerId.
- **Processing & Takeover Guard (`AuthService.customerSignup`):**
  - Lowercases `username` and `email`.
  - Checks `bankUserRepository.existsByUsernameIgnoreCase(...)` and `bankUserRepository.existsByEmailIgnoreCase(...)`.
  - Executes `customerRepository.existsByEmailIgnoreCase(normalizedEmail)` so a public registrant cannot attach to a pre-existing customer's accounts created by an admin.
  - Hashes password with `BCryptPasswordEncoder` (`PasswordEncoder`), saves `Customer`, saves linked `BankUser` (`tokenVersion = 1L`, `enabled = true`), and issues an HS256 JWT.
- **Database Interaction (`@Transactional(rollbackFor = Exception.class)`):**
  - `INSERT INTO customers` $\rightarrow$ `INSERT INTO bank_users` (`fk_bank_users_customer` + partial unique `uk_bank_users_customer_id`).
- **Success Response:** HTTP `201 Created` returning `LoginResponse(token, "Bearer", expiresAt, UserSummaryDto)`; frontend persists session in `window.sessionStorage` and redirects to `/customer/dashboard`.
- **Failure Responses:**
  - `400 Bad Request` (`validationErrors` map) for invalid input formatting.
  - `409 Conflict` (`DuplicateResourceException` or `DataIntegrityViolationException`) for existing username, user email, or takeover-guarded customer email.
