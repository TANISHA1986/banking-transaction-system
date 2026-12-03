# Sample Application Logs

All log samples below strictly follow the active Logback pattern configured in [`logback-spring.xml`](../../backend/src/main/resources/logback-spring.xml):

```text
%d{yyyy-MM-dd HH:mm:ss.SSS} %-5level [%thread] %logger{36} [batchId=%X{batchId:-NONE} txId=%X{txId:-NONE} op=%X{op:-NONE} acct=%X{acct:-NONE}] - %msg%n
```

> **Sanitization Guarantee:** All samples below use synthetic or non-sensitive masked identifiers (e.g., `NG1000000001`, synthetic usernames). No passwords, JWT tokens, database credentials, or personal customer PII are included.

---

## 1. Executor Startup & Shutdown (`TransactionThreadPoolExecutor`)

Observed from real test/service output (`TransactionThreadPoolExecutor.java`):

```text
2026-12-03 13:48:40.426 INFO  [main] c.n.b.e.TransactionThreadPoolExecutor [batchId=NONE txId=NONE op=NONE acct=NONE] - TransactionThreadPoolExecutor started — core=5 max=20 queueCapacity=500
2026-12-03 13:49:00.619 INFO  [main] c.n.b.e.TransactionThreadPoolExecutor [batchId=NONE txId=NONE op=NONE acct=NONE] - TransactionThreadPoolExecutor shutting down — waiting up to 30s for in-flight tasks
2026-12-03 13:49:00.619 INFO  [main] c.n.b.e.TransactionThreadPoolExecutor [batchId=NONE txId=NONE op=NONE acct=NONE] - TransactionThreadPoolExecutor stopped
```

---

## 2. Successful Deposit, Withdrawal & Transfer (`TransactionRecordingService`)

Illustrative structured format matching actual `TransactionRecordingService.recordSuccess(...)` output (`[batchId=... txId=... op=... acct=...]`):

```text
2026-12-03 13:34:21.965 INFO  [txn-worker-15] c.n.b.s.TransactionRecordingService [batchId=BATCH-PAY-01 txId=TXN-DEP-1001 op=DEPOSIT acct=101] - Committed accountRef=NG1000000001 result=SUCCESS durationMs=14
2026-12-03 13:34:21.986 INFO  [txn-worker-2]  c.n.b.s.TransactionRecordingService [batchId=BATCH-PAY-01 txId=TXN-WDR-1002 op=WITHDRAWAL acct=101] - Committed accountRef=NG1000000001 result=SUCCESS durationMs=11
2026-12-03 13:35:41.602 INFO  [txn-worker-19] c.n.b.s.TransactionRecordingService [batchId=BATCH-PAY-01 txId=TXN-TRF-1003 op=TRANSFER acct=101->102] - Committed accountRef=NG1000000001->NG1000000002 result=SUCCESS durationMs=12
```

---

## 3. Failed & Rejected Transactions (`REQUIRES_NEW` + `GlobalExceptionHandler`)

Actual format produced when `InsufficientBalanceException`, `InactiveAccountException`, `AccountNotFoundException`, or `DuplicateTransactionException` occurs:

```text
2026-12-03 13:35:41.642 WARN  [txn-worker-4] c.n.b.s.TransactionRecordingService [batchId=BATCH-PAY-01 txId=TXN-WDR-ERR1 op=WITHDRAWAL acct=101] - Recorded failure accountRef=NG1000000001 result=FAILED durationMs=6 errorCategory=INSUFFICIENT_BALANCE
2026-12-03 13:35:41.680 WARN  [txn-worker-5] c.n.b.s.TransactionRecordingService [batchId=BATCH-PAY-01 txId=TXN-DEP-ERR2 op=DEPOSIT acct=106] - Recorded failure accountRef=NG1000000006 result=REJECTED durationMs=4 errorCategory=INACTIVE_ACCOUNT
2026-12-03 13:35:41.713 WARN  [txn-worker-3] c.n.b.s.TransactionRecordingService [batchId=BATCH-PAY-01 txId=TXN-TRF-ERR3 op=TRANSFER acct=999999999->101] - Recorded failure accountRef=UNKNOWN result=REJECTED durationMs=53 errorCategory=ACCOUNT_NOT_FOUND
2026-12-03 13:49:01.052 WARN  [http-nio-8080-exec-3] c.n.b.service.TransactionService [batchId=NONE txId=TXN-DUP op=DEPOSIT acct=101] - Duplicate transaction rejected result=REJECTED errorCategory=DUPLICATE_TRANSACTION
```

---

## 4. Batch Execution & Pool Saturation (`BatchTransactionService`)

Observed verbatim structure from `BatchTransactionServiceTest` (`2026-12-03 13:48:59`):

```text
2026-12-03 13:48:59.900 INFO  [main] c.n.b.s.BatchTransactionService [batchId=BATCH-SATURATION txId=NONE op=NONE acct=NONE] - Batch started submitted=4
2026-12-03 13:48:59.900 WARN  [main] c.n.b.s.BatchTransactionService [batchId=BATCH-SATURATION txId=NONE op=NONE acct=NONE] - Task rejected by thread pool txId=TXN-SAT-3 reason=External saturation: pool and queue full
2026-12-03 13:48:59.903 INFO  [main] c.n.b.s.BatchTransactionService [batchId=BATCH-SATURATION txId=NONE op=NONE acct=NONE] - Batch completed durationMs=3 submitted=4 accepted=3 poolRejected=1 successful=3 failed=0 tps=1000.00
```

---

## 5. Authentication, Security & Admin Bootstrap Events (`AuthService`, `GlobalExceptionHandler`)

Matching exact `AuthService` and `GlobalExceptionHandler` log statements (`op=...` without credentials or emails exposed where masked):

```text
2026-12-03 13:48:20.901 INFO  [main] c.n.b.c.AdminBootstrapInitializer [batchId=NONE txId=NONE op=NONE acct=NONE] - op=BOOTSTRAP_ADMIN username=bankcore.admin role=ADMIN result=CREATED
2026-12-03 13:48:39.097 WARN  [main] c.n.b.c.AdminBootstrapInitializer [batchId=NONE txId=NONE op=NONE acct=NONE] - op=BOOTSTRAP_ADMIN result=SKIPPED reason=ENV_CREDENTIALS_NOT_SET
2026-12-03 13:50:10.112 INFO  [http-nio-8080-exec-1] c.n.b.service.AuthService [batchId=NONE txId=NONE op=NONE acct=NONE] - op=AUTH_LOGIN username=cust.demo role=CUSTOMER result=SUCCESS
2026-12-03 13:50:11.240 WARN  [http-nio-8080-exec-2] c.n.b.service.AuthService [batchId=NONE txId=NONE op=NONE acct=NONE] - op=AUTH_LOGIN username=cust.demo result=FAILED reason=INVALID_OR_DISABLED_CREDENTIALS
2026-12-03 13:50:12.501 WARN  [http-nio-8080-exec-4] c.n.b.e.GlobalExceptionHandler [batchId=NONE txId=NONE op=NONE acct=NONE] - Forbidden access on path=/api/customers errorCategory=FORBIDDEN
```
