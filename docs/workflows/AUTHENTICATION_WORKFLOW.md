# Authentication & Session Lifecycle Workflow

Documents **Admin Login** (`/admin/login`), **Customer Login** (`/customer/login`), **Stateless JWT Verification** (`JwtAuthenticationFilter`), and **Server-Side Logout Revocation**.

---

## 1. Workflow Diagram

```mermaid
flowchart TD
    PORTAL["WelcomePage (/ )"]
    LOGIN_POST["POST /api/auth/login<br/>(username, password)"]
    VALID{"@Valid LoginRequest"}
    AUTH_MGR["AuthenticationManager.authenticate<br/>(BankUserDetailsService + BCrypt)"]
    LOAD["Load BankUser -> Generate HS256 JWT<br/>(sub, uid, role, tv=tokenVersion, optional customerId)"]
    FRONTEND_CHK{"Frontend Portal Role Guard"}
    ADMIN_OK["AdminLoginPage: role in {ADMIN, OPERATOR}<br/>Redirect -> /admin"]
    CUST_OK["CustomerAuthPage: role == CUSTOMER<br/>Redirect -> /customer/dashboard"]
    MISMATCH["Wrong Portal Role: Client calls POST /api/auth/logout<br/>+ displays access denied message"]
    REQ["Subsequent API Request<br/>Authorization: Bearer JWT"]
    FLT{"JwtAuthenticationFilter:<br/>Valid sig + unexpired + enabled + tv == DB token_version?"}
    GRANT["Set SecurityContext + Role/Ownership Enforcement"]
    LOGOUT["POST /api/auth/logout -> token_version = token_version + 1<br/>Client clearStoredSession() -> Navigate /"]
    DENY401["401 Unauthorized (with CORS headers)"]

    PORTAL --> LOGIN_POST --> VALID
    VALID -->|Fail| E400["400 Bad Request"]
    VALID -->|Pass| AUTH_MGR
    AUTH_MGR -->|BadCredentials / Disabled| DENY401
    AUTH_MGR -->|Pass| LOAD --> FRONTEND_CHK
    FRONTEND_CHK -->|Admin| ADMIN_OK
    FRONTEND_CHK -->|Customer| CUST_OK
    FRONTEND_CHK -->|Mismatch| MISMATCH
    ADMIN_OK --> REQ
    CUST_OK --> REQ
    REQ --> FLT
    FLT -->|Pass| GRANT --> LOGOUT
    FLT -->|Fail| DENY401
```

---

## 2. Implementation Specification

- **Input (`LoginRequest`):**
  - `username` (`@NotBlank`, max 64 chars)
  - `password` (`@NotBlank`, max 128 chars)
- **Validation:**
  - Backend `@Valid LoginRequest`; `AuthService.login` trims and lowercases username (`BankUserRepository.findByUsernameIgnoreCase`).
  - Frontend enforces portal-specific role separation (`AdminLoginPage` permits `ADMIN`/`OPERATOR` only with no public signup; `CustomerAuthPage` permits `CUSTOMER` only).
- **Processing:**
  - `AuthenticationManager` verifies password against stored BCrypt `password_hash` and checks `enabled = true`.
  - `JwtService.generateToken(user)` signs HS256 JWT (`expirationMs` default `3600000` ms) embedding claims `uid`, `role`, `tv` (`tokenVersion`), and `customerId` (when linked).
  - On subsequent requests, `JwtAuthenticationFilter` parses JWT, loads fresh `BankUserDetails`, verifies `userDetails.isEnabled()`, and requires `claim("tv") == userDetails.getTokenVersion()`.
  - `POST /api/auth/logout` (`AuthService.logout`) increments `token_version` so prior tokens fail filter checks immediately even before expiration.
- **Database Interaction:**
  - Login: `@Transactional(readOnly = true)` `SELECT` on `bank_users`.
  - Logout: `@Transactional` `UPDATE bank_users SET token_version = token_version + 1`.
- **Success Responses:**
  - `200 OK` `LoginResponse` on login; `200 OK` `{"message":"Logged out successfully"}` on logout; `200 OK` `UserSummaryDto` on `GET /api/auth/me`.
- **Failure Responses:**
  - `400 Bad Request` on missing/blank fields.
  - `401 Unauthorized` (`SecurityAuthenticationEntryPoint` with CORS headers preserved) on invalid credentials, disabled user, expired/tampered JWT, or revoked `token_version`.
  - `403 Forbidden` (`SecurityAccessDeniedHandler` with CORS headers preserved) when authenticated role lacks endpoint permission (`CUSTOMER` calling `/api/customers`, `OPERATOR` calling `/api/system/metrics`).
