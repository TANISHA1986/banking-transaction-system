# System Workflow Diagrams

This index provides consolidated Mermaid flowcharts for all 10 required BankCore security, transactional, concurrency, and failure-handling workflows. Detailed step-by-step specifications (input, validation, processing, database interactions, success response, failure response) are documented per workflow under [`../workflows/`](../workflows/DEPOSIT_WORKFLOW.md).

---

## 1. Customer Signup Workflow

```mermaid
flowchart TD
    IN["POST /api/auth/customer/signup<br/>(username, fullName, email, phone, password)"]
    VAL{"Bean Validation @Valid:<br/>username regex, email, 8..128 password"}
    NORM["Normalize username/email lowercase, trim fields"]
    DUP_U{"existsByUsernameIgnoreCase?"}
    DUP_E{"bank_users existsByEmailIgnoreCase?"}
    TAKEOVER{"customers existsByEmailIgnoreCase?<br/>(Account Takeover Guard)"}
    SAVE_CUST["INSERT INTO customers"]
    HASH["BCrypt encode password +<br/>INSERT INTO bank_users (role=CUSTOMER, customer_id FK, tv=1)"]
    JWT["JwtService.generateToken(savedUser)"]
    OK["201 Created: LoginResponse<br/>(token, Bearer, expiresAt, UserSummaryDto)"]
    ERR400["400 Bad Request: validationErrors"]
    ERR409["409 Conflict: DuplicateResourceException"]

    IN --> VAL
    VAL -->|Fail| ERR400
    VAL -->|Pass| NORM --> DUP_U
    DUP_U -->|Yes| ERR409
    DUP_U -->|No| DUP_E
    DUP_E -->|Yes| ERR409
    DUP_E -->|No| TAKEOVER
    TAKEOVER -->|Yes| ERR409
    TAKEOVER -->|No| SAVE_CUST --> HASH --> JWT --> OK
```

---

## 2. Customer Login & 3. Admin Login Workflows

```mermaid
flowchart TD
    ENTRY["WelcomePage (/ )"]
    PORTAL_SEL{"Selected Portal?"}
    CUST_FORM["Customer Login (/customer/login)"]
    ADMIN_FORM["Admin Login (/admin/login, No Public Signup)"]
    POST_LOGIN["POST /api/auth/login<br/>(username, password)"]
    AUTH_MGR["AuthenticationManager +<br/>BCryptPasswordEncoder + BankUserDetailsService"]
    CHECK_USER{"Credentials valid & enabled=true?"}
    JWT_GEN["JwtService.generateToken<br/>(claims: sub, uid, role, tv, optional customerId)"]
    CLIENT_GUARD{"Frontend Portal Role Guard"}
    CUST_DASH["Redirect -> /customer/dashboard<br/>(Access /api/customer/** only)"]
    ADMIN_DASH["Redirect -> /admin<br/>(Access /api/admin/**, /api/**)"]
    LOGOUT_MISMATCH["Client calls logout() +<br/>Displays portal mismatch error"]
    ERR401["401 Unauthorized: Invalid username or password"]

    ENTRY --> PORTAL_SEL
    PORTAL_SEL -->|Customer| CUST_FORM --> POST_LOGIN
    PORTAL_SEL -->|Admin| ADMIN_FORM --> POST_LOGIN
    POST_LOGIN --> AUTH_MGR --> CHECK_USER
    CHECK_USER -->|Fail| ERR401
    CHECK_USER -->|Pass| JWT_GEN --> CLIENT_GUARD
    CLIENT_GUARD -->|Role=CUSTOMER on /customer/login| CUST_DASH
    CLIENT_GUARD -->|Role=ADMIN or OPERATOR on /admin/login| ADMIN_DASH
    CLIENT_GUARD -->|Wrong Portal Role| LOGOUT_MISMATCH
```

---

## 4. Deposit Workflow

```mermaid
flowchart TD
    REQ["DepositRequest (txId, accountId, amount, description)<br/>Admin: /api/transactions/deposit | Customer: /api/customer/transactions/deposit"]
    OWN{"Customer Portal?<br/>Verify account belongs to JWT customerId"}
    VAL["Validate accountId > 0, amount > 0 (<=2 decimals),<br/>Resolve & check unique transactionId"]
    LOCK["SELECT ... FROM accounts WHERE id = :id FOR UPDATE"]
    FOUND{"Account found?"}
    ACTIVE{"status == ACTIVE?"}
    MUTATE["balance = balance + amount<br/>accountRepository.save(destination)"]
    REC_OK["recordSuccess (Propagation.REQUIRED)<br/>INSERT bank_transactions (SUCCESS) + transaction_audits"]
    COMMIT["Commit Outer @Transactional -> 201 Created"]
    REC_FAIL["recordFailure (Propagation.REQUIRES_NEW)<br/>Commit FAILED/REJECTED + Audit + FailedTransaction -> Outer Rollback"]

    REQ --> OWN
    OWN -->|Not Owner| DENY["403 Forbidden (AccessDeniedException)"]
    OWN -->|OK / Admin| VAL --> LOCK --> FOUND
    FOUND -->|No| REC_FAIL -->|404| E404["AccountNotFoundException"]
    FOUND -->|Yes| ACTIVE
    ACTIVE -->|No| REC_FAIL -->|409| E409["InactiveAccountException"]
    ACTIVE -->|Yes| MUTATE --> REC_OK --> COMMIT
```

---

## 5. Withdrawal Workflow & 9. Insufficient Balance Handling

```mermaid
flowchart TD
    REQ["WithdrawalRequest (txId, accountId, amount, description)"]
    OWN{"Customer Portal?<br/>Check account ownership"}
    VAL["Validate amount > 0, scale <= 2, Idempotency check"]
    LOCK["Acquire Pessimistic Write Lock<br/>SELECT ... FOR UPDATE (accounts.id)"]
    STATUS{"Account exists and ACTIVE?"}
    BAL{"source.balance >= amount?"}
    DEBIT["balance = balance - amount (scale 2)<br/>accountRepository.save(source)"]
    REC_OK["recordSuccess (REQUIRED)<br/>Commit balance + ledger + audit -> 201 Created"]
    REC_INSUFF["recordFailure (REQUIRES_NEW)<br/>INSERT bank_transactions (FAILED),<br/>transaction_audits, failed_transactions (INSUFFICIENT_BALANCE)"]
    ROLLBACK["Rollback Outer Transaction (balance untouched, lock released)"]
    ERR422["422 Unprocessable Content<br/>InsufficientBalanceException"]
    REC_REJ["recordFailure (REQUIRES_NEW, status=REJECTED)<br/>Rollback Outer -> 404 or 409"]

    REQ --> OWN -->|Fail| E403["403 Forbidden"]
    OWN -->|Pass| VAL --> LOCK --> STATUS
    STATUS -->|Missing / Inactive| REC_REJ
    STATUS -->|Active| BAL
    BAL -->|Yes| DEBIT --> REC_OK
    BAL -->|No| REC_INSUFF --> ROLLBACK --> ERR422
```

---

## 6. Fund Transfer Workflow (Deadlock-Safe Sorted Locking)

```mermaid
flowchart TD
    REQ["TransferRequest (txId, sourceAccountId, destinationAccountId, amount)"]
    SELF{"sourceAccountId == destinationAccountId?"}
    OWN{"Customer Portal?<br/>Verify sourceAccountId ownership"}
    SORT["Sort IDs Ascending:<br/>orderedIds = [min(src, dst), max(src, dst)]"]
    LOCK2["SELECT a FROM Account a WHERE a.id IN :orderedIds ORDER BY a.id ASC<br/>(LockModeType.PESSIMISTIC_WRITE)"]
    EXISTS{"Both source & destination found?"}
    ACTIVE{"Both accounts ACTIVE?"}
    BAL{"source.balance >= amount?"}
    MOVE["source -= amount; destination += amount<br/>Save both -> recordSuccess (REQUIRED) -> Commit (201)"]
    FAIL["recordFailure (REQUIRES_NEW) + Outer Rollback -> 404 / 409 / 422"]

    REQ --> SELF -->|Same ID| E400["400 InvalidTransactionException"]
    SELF -->|Different| OWN
    OWN -->|Not Owner| E403["403 Forbidden"]
    OWN -->|OK / Admin| SORT --> LOCK2 --> EXISTS
    EXISTS -->|Missing| FAIL
    EXISTS -->|Yes| ACTIVE
    ACTIVE -->|Inactive/Frozen| FAIL
    ACTIVE -->|Both Active| BAL
    BAL -->|No| FAIL
    BAL -->|Yes| MOVE
```

---

## 7. Transaction Validation Pipeline

```mermaid
flowchart LR
    DTO["@Valid DTO Annotations<br/>(@NotNull, @Positive, @DecimalMin, @Digits, @Size)"]
    SVC["TransactionService Structural Checks<br/>(null request, ID > 0, src != dst, scale <= 2)"]
    IDEM["Idempotency Key Resolution<br/>(UUID fallback or trim <= 64 + existsByTransactionId)"]
    STATE["Locked State Validation<br/>(Account exists, status == ACTIVE, balance >= amount)"]
    DBCHK["PostgreSQL Schema Guards<br/>(balance >= 0, amount > 0, unique transaction_id, valid endpoints)"]

    DTO --> SVC --> IDEM --> STATE --> DBCHK
```

---

## 8. Two-Tier Idempotency Verification

```mermaid
flowchart TD
    SUBMIT["Submit Request (Optional transactionId)"]
    GEN{"transactionId null?"}
    TRIM{"Blank or > 64 chars?"}
    TIER1{"Tier 1: existsByTransactionId(txId)?"}
    EXEC["Acquire Row Lock(s) & Execute Mutation"]
    TIER2["Tier 2: INSERT INTO bank_transactions<br/>(UNIQUE constraint uk_bank_transactions_transaction_id)"]
    CATCH{"DataIntegrityViolationException on transaction_id?"}
    REJ409["Throw DuplicateTransactionException -> 409 Conflict"]
    DONE["Commit Exactly Once (201 Created)"]

    SUBMIT --> GEN
    GEN -->|Yes| AUTO["Generate TXN-UUID"] --> TIER1
    GEN -->|No| TRIM
    TRIM -->|Yes| ERR400["400 InvalidTransactionException"]
    TRIM -->|No| TIER1
    TIER1 -->|true| REJ409
    TIER1 -->|false| EXEC --> TIER2
    TIER2 -->|Unique Violation| CATCH -->|Yes| REJ409
    TIER2 -->|Success| DONE
```

---

## 10. Concurrent Withdrawal Processing (Race Protection)

```mermaid
sequenceDiagram
    autonumber
    participant T1 as Worker Thread 1 (Withdraw ₹7,000)
    participant T2 as Worker Thread 2 (Withdraw ₹5,000)
    participant DB as PostgreSQL (Account balance = ₹10,000)

    par Concurrent Execution
        T1->>DB: BEGIN TX1 + SELECT ... FOR UPDATE (Account row)
        Note over DB: Row X-lock granted to TX1
        T2->>DB: BEGIN TX2 + SELECT ... FOR UPDATE (Account row)
        Note over T2,DB: TX2 blocks waiting for TX1 row lock
    end

    T1->>T1: Read balance = ₹10,000 (>= ₹7,000)
    T1->>DB: UPDATE accounts SET balance = ₹3,000
    T1->>DB: INSERT bank_transactions (SUCCESS) + transaction_audits
    T1->>DB: COMMIT TX1 (Releases row X-lock)

    Note over T2,DB: TX2 wakes up with fresh committed balance = ₹3,000
    T2->>T2: Read balance = ₹3,000 (< ₹5,000 requested)
    T2->>DB: REQUIRES_NEW TX2b: INSERT FAILED ledger + audit + failed_transactions
    T2->>DB: COMMIT TX2b
    T2->>DB: ROLLBACK TX2 (Balance stays ₹3,000 >= 0)
```
