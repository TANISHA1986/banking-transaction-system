# Sample Application Logs (Illustrative Format Examples)

> **Important Transparency Notice:** All log entries in this document are **illustrative examples** demonstrating the active Logback format defined in [`logback-spring.xml`](../../backend/src/main/resources/logback-spring.xml) and actual SLF4J statements across BankCore services — they are **not** pasted live runtime captures. Synthetic identifiers (`NG1000000001`, `cust.demo`, `REQ-...`) are used everywhere; no passwords, `confirmPassword`, JWT tokens, SMTP credentials, database passwords, or sensitive PII are ever logged.

Active Logback pattern (`CONSOLE` + rolling `logs/bankcore-app.log` via `SizeAndTimeBasedRollingPolicy`):

```text
%d{yyyy-MM-dd HH:mm:ss.SSS} %-5level [%thread] %logger{36} [batchId=%X{batchId:-NONE} txId=%X{txId:-NONE} op=%X{op:-NONE} acct=%X{acct:-NONE}] - %msg%n
```

---

## 1. Executor Startup & Shutdown (`TransactionThreadPoolExecutor`)

```text
2026-12-10 15:10:02.410 INFO  [main] c.n.b.e.TransactionThreadPoolExecutor [batchId=NONE txId=NONE op=NONE acct=NONE] - TransactionThreadPoolExecutor started — core=5 max=20 queueCapacity=500
2026-12-10 15:14:18.105 INFO  [main] c.n.b.e.TransactionThreadPoolExecutor [batchId=NONE txId=NONE op=NONE acct=NONE] - TransactionThreadPoolExecutor shutting down — waiting up to 30s for in-flight tasks
2026-12-10 15:14:18.112 INFO  [main] c.n.b.e.TransactionThreadPoolExecutor [batchId=NONE txId=NONE op=NONE acct=NONE] - TransactionThreadPoolExecutor stopped
```

---

## 2. Successful Deposit, Withdrawal & Fund Transfer (`TransactionService` & `TransactionRecordingService`)

```text
2026-12-10 15:10:12.104 INFO  [http-nio-8080-exec-1] c.n.b.service.TransactionService [batchId=NONE txId=TXN-DEP-1001 op=DEPOSIT acct=101] - Transaction started amount=1500.00
2026-12-10 15:10:12.118 INFO  [http-nio-8080-exec-1] c.n.b.s.TransactionRecordingService [batchId=NONE txId=TXN-DEP-1001 op=DEPOSIT acct=101] - Transaction completed successfully accountRef=NG1000000001 result=SUCCESS durationMs=14

2026-12-10 15:10:18.420 INFO  [http-nio-8080-exec-2] c.n.b.service.TransactionService [batchId=NONE txId=TXN-WDR-1002 op=WITHDRAWAL acct=101] - Transaction started amount=300.00
2026-12-10 15:10:18.431 INFO  [http-nio-8080-exec-2] c.n.b.s.TransactionRecordingService [batchId=NONE txId=TXN-WDR-1002 op=WITHDRAWAL acct=101] - Transaction completed successfully accountRef=NG1000000001 result=SUCCESS durationMs=11

2026-12-10 15:10:25.602 INFO  [http-nio-8080-exec-3] c.n.b.service.TransactionService [batchId=NONE txId=TXN-TRF-1003 op=TRANSFER acct=101->102] - Transaction started amount=500.00
2026-12-10 15:10:25.616 INFO  [http-nio-8080-exec-3] c.n.b.s.TransactionRecordingService [batchId=NONE txId=TXN-TRF-1003 op=TRANSFER acct=101->102] - Transaction completed successfully accountRef=NG1000000001->NG1000000002 result=SUCCESS durationMs=14
```

---

## 3. Insufficient Balance Failure & Rollback (`TransactionRecordingService`)

```text
2026-12-10 15:11:03.635 INFO  [http-nio-8080-exec-4] c.n.b.service.TransactionService [batchId=NONE txId=TXN-WDR-ERR1 op=WITHDRAWAL acct=101] - Transaction started amount=95000.00
2026-12-10 15:11:03.642 WARN  [http-nio-8080-exec-4] c.n.b.s.TransactionRecordingService [batchId=NONE txId=TXN-WDR-ERR1 op=WITHDRAWAL acct=101] - Transaction failed and rolled back outer tx accountRef=NG1000000001 result=FAILED durationMs=7 errorCategory=INSUFFICIENT_BALANCE
2026-12-10 15:11:03.643 WARN  [http-nio-8080-exec-4] c.n.b.e.GlobalExceptionHandler [batchId=NONE txId=NONE op=NONE acct=NONE] - Insufficient balance rejected on path=/api/transactions/withdraw errorCategory=INSUFFICIENT_BALANCE
```

---

## 4. Duplicate Transaction Detection (`TransactionService` & DB Constraint Guard)

```text
2026-12-10 15:11:15.052 WARN  [http-nio-8080-exec-3] c.n.b.service.TransactionService [batchId=NONE txId=TXN-DUP-001 op=DEPOSIT acct=101] - Duplicate transaction detected result=REJECTED errorCategory=DUPLICATE_TRANSACTION rolledBack=true
2026-12-10 15:11:15.098 WARN  [txn-worker-4] c.n.b.s.TransactionRecordingService [batchId=BATCH-PAY-02 txId=TXN-DUP-RACE op=TRANSFER acct=101->102] - Duplicate transaction detected at DB constraint result=REJECTED errorCategory=DUPLICATE_TRANSACTION rolledBack=true
```

---

## 5. Batch Processing & Queue Saturation (`BatchTransactionService`)

```text
2026-12-10 15:11:40.900 INFO  [main] c.n.b.s.BatchTransactionService [batchId=BATCH-SATURATION txId=NONE op=NONE acct=NONE] - Batch started submitted=4
2026-12-10 15:11:40.901 INFO  [txn-worker-1] c.n.b.service.TransactionService [batchId=BATCH-SATURATION txId=TXN-SAT-1 op=DEPOSIT acct=101] - Transaction started amount=250.00
2026-12-10 15:11:40.904 INFO  [txn-worker-1] c.n.b.s.TransactionRecordingService [batchId=BATCH-SATURATION txId=TXN-SAT-1 op=DEPOSIT acct=101] - Transaction completed successfully accountRef=NG1000000001 result=SUCCESS durationMs=3
2026-12-10 15:11:40.905 WARN  [main] c.n.b.e.TransactionThreadPoolExecutor [batchId=BATCH-SATURATION txId=NONE op=NONE acct=NONE] - Transaction task rejected — active=5 queue=500/500 rejectedTotal=1
2026-12-10 15:11:40.905 WARN  [main] c.n.b.s.BatchTransactionService [batchId=BATCH-SATURATION txId=NONE op=NONE acct=NONE] - Task rejected by thread pool txId=TXN-SAT-3 reason=Transaction task rejected — pool and queue are both saturated
2026-12-10 15:11:40.908 INFO  [main] c.n.b.s.BatchTransactionService [batchId=BATCH-SATURATION txId=NONE op=NONE acct=NONE] - Batch completed durationMs=8 submitted=4 accepted=3 poolRejected=1 successful=3 failed=0 tps=375.00
```

---

## 6. Customer Account Opening Request, Approval, Rejection & Email Delivery

```text
2026-12-10 15:12:05.110 INFO  [http-nio-8080-exec-5] c.n.b.s.AccountOpeningRequestService [batchId=NONE txId=REQ-A1B2C3D4E5F6 op=SUBMIT_ACCOUNT_REQUEST acct=CUST-15] - op=SUBMIT_ACCOUNT_REQUEST requestId=REQ-A1B2C3D4E5F6 customerId=15 accountType=SAVINGS status=PENDING
2026-12-10 15:12:30.412 INFO  [http-nio-8080-exec-6] c.n.b.s.AccountOpeningRequestService [batchId=NONE txId=NONE op=NONE acct=NONE] - op=APPROVE_ACCOUNT_REQUEST requestId=REQ-A1B2C3D4E5F6 customerId=15 accountId=24 accountNumber=NG1000000024 adminId=1 status=APPROVED
2026-12-10 15:12:30.690 INFO  [http-nio-8080-exec-6] c.n.b.s.AccountOpeningEmailService [batchId=NONE txId=NONE op=NONE acct=NONE] - op=ACCOUNT_REQUEST_EMAIL requestId=REQ-A1B2C3D4E5F6 decision=APPROVED delivery=SENT
2026-12-10 15:13:02.215 INFO  [http-nio-8080-exec-7] c.n.b.s.AccountOpeningRequestService [batchId=NONE txId=NONE op=NONE acct=NONE] - op=REJECT_ACCOUNT_REQUEST requestId=REQ-F6E5D4C3B2A1 customerId=15 adminId=1 status=REJECTED
2026-12-10 15:13:02.240 WARN  [http-nio-8080-exec-7] c.n.b.s.AccountOpeningEmailService [batchId=NONE txId=NONE op=NONE acct=NONE] - op=ACCOUNT_REQUEST_EMAIL requestId=REQ-F6E5D4C3B2A1 decision=REJECTED delivery=FAILED exceptionType=MailSendException
```

---

## 7. Authentication & Admin Provisioning Events (`AuthService`, `AdminUserService`, `GlobalExceptionHandler`)

```text
2026-12-10 15:09:40.901 INFO  [main] c.n.b.c.AdminBootstrapInitializer [batchId=NONE txId=NONE op=NONE acct=NONE] - op=BOOTSTRAP_ADMIN username=bankcore.admin role=ADMIN result=CREATED
2026-12-10 15:10:01.112 INFO  [http-nio-8080-exec-1] c.n.b.service.AuthService [batchId=NONE txId=NONE op=AUTH_LOGIN acct=NONE] - op=AUTH_LOGIN username=cust.demo role=CUSTOMER result=SUCCESS
2026-12-10 15:10:04.240 WARN  [http-nio-8080-exec-2] c.n.b.service.AuthService [batchId=NONE txId=NONE op=AUTH_LOGIN acct=NONE] - op=AUTH_LOGIN username=cust.demo result=FAILED reason=INVALID_OR_DISABLED_CREDENTIALS
2026-12-10 15:10:09.104 INFO  [http-nio-8080-exec-2] c.n.b.service.AuthService [batchId=NONE txId=NONE op=NONE acct=NONE] - op=AUTH_CUSTOMER_SIGNUP username=neha.cust customerId=18 role=CUSTOMER result=SUCCESS
2026-12-10 15:10:15.322 WARN  [http-nio-8080-exec-3] c.n.b.service.AuthService [batchId=NONE txId=NONE op=NONE acct=NONE] - op=AUTH_CUSTOMER_SIGNUP email=n***@example.com result=REJECTED reason=EXISTING_CUSTOMER_TAKEOVER_GUARD
2026-12-10 15:13:20.415 INFO  [http-nio-8080-exec-8] c.n.b.service.AdminUserService [batchId=NONE txId=NONE op=NONE acct=NONE] - op=ADMIN_CREATE_USER actor=bankcore.admin targetUser=ops.meera role=OPERATOR result=SUCCESS
2026-12-10 15:13:45.102 INFO  [http-nio-8080-exec-8] c.n.b.service.AuthService [batchId=NONE txId=NONE op=NONE acct=NONE] - op=AUTH_CHANGE_PASSWORD username=bankcore.admin role=ADMIN result=SUCCESS
2026-12-10 15:13:55.501 WARN  [http-nio-8080-exec-4] c.n.b.e.GlobalExceptionHandler [batchId=NONE txId=NONE op=NONE acct=NONE] - Forbidden access on path=/api/admin/users errorCategory=FORBIDDEN
```
