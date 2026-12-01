# Structured Logging Architecture & Operational Log Samples

## 1. Overview

The **Banking Transaction Processing System** employs SLF4J with Logback and Mapped Diagnostic Context (`MDC`) to produce structured, human-readable, and machine-parsable application logs without duplicating correlation keys inside message bodies. Every mutating operation carries:
- Timestamp (`yyyy-MM-dd HH:mm:ss.SSS`)
- Executing thread name (e.g., `txn-worker-1` for executor worker threads, `http-nio-8080-exec-*` for synchronous HTTP threads)
- Structured MDC keys: `batchId`, `txId`, `op`, and `acct`
- Outcome status (`SUCCESS`, `FAILED`, `REJECTED`)
- Categorized error reasons (`errorCategory=...`) when applicable
- Execution duration in milliseconds (`durationMs=...`)

> [!NOTE]
> Sensitive customer data (e.g., passwords, emails/phones in transaction logs, security tokens) is **never** emitted to application logs, and `BatchTransactionService` / `TransactionService` always clear/restore `MDC` context in `finally` blocks to prevent thread-local leakage across pooled worker threads.

---

## 2. Configured Logback Pattern

Configured in [logback-spring.xml](../backend/src/main/resources/logback-spring.xml):
```xml
%d{yyyy-MM-dd HH:mm:ss.SSS} %-5level [%thread] %logger{36} [batchId=%X{batchId:-NONE} txId=%X{txId:-NONE} op=%X{op:-NONE} acct=%X{acct:-NONE}] - %msg%n
```

---

## 3. Illustrative Structured Log Formats

The examples below illustrate the exact log format produced by `logback-spring.xml`, `TransactionRecordingService`, `TransactionService`, `BatchTransactionService`, and `GlobalExceptionHandler`:

### 3.1 Successful Deposit / Withdrawal / Transfer (`TransactionRecordingService`)
```text
2026-11-30 15:53:18.042 INFO  [txn-worker-1] c.n.b.s.TransactionRecordingService [batchId=BATCH-PAYROLL-01 txId=TXN-DEP-001 op=DEPOSIT acct=1] - Committed accountRef=NG1000000001 result=SUCCESS durationMs=12
2026-11-30 15:53:18.060 INFO  [txn-worker-2] c.n.b.s.TransactionRecordingService [batchId=BATCH-PAYROLL-01 txId=TXN-WDR-002 op=WITHDRAWAL acct=1] - Committed accountRef=NG1000000001 result=SUCCESS durationMs=8
2026-11-30 15:53:18.095 INFO  [txn-worker-3] c.n.b.s.TransactionRecordingService [batchId=BATCH-PAYROLL-01 txId=TXN-TRF-003 op=TRANSFER acct=1->2] - Committed accountRef=NG1000000001->NG1000000002 result=SUCCESS durationMs=18
```

### 3.2 Insufficient Balance Failure & Inactive Account Rejection (`REQUIRES_NEW`)
```text
2026-11-30 15:53:18.080 WARN  [txn-worker-4] c.n.b.s.TransactionRecordingService [batchId=BATCH-PAYROLL-01 txId=TXN-WDR-004 op=WITHDRAWAL acct=3] - Recorded failure accountRef=NG1000000003 result=FAILED durationMs=6 errorCategory=INSUFFICIENT_BALANCE
2026-11-30 15:53:18.110 WARN  [txn-worker-5] c.n.b.s.TransactionRecordingService [batchId=BATCH-PAYROLL-01 txId=TXN-DEP-005 op=DEPOSIT acct=6] - Recorded failure accountRef=NG1000000006 result=REJECTED durationMs=4 errorCategory=INACTIVE_ACCOUNT
```

### 3.3 Invalid Transaction & Duplicate Transaction Rejection
```text
2026-11-30 15:48:26.415 WARN  [http-nio-8080-exec-2] c.n.b.e.GlobalExceptionHandler [batchId=NONE txId=NONE op=NONE acct=NONE] - Invalid transaction on path=/api/transactions/transfer errorCategory=INVALID_TRANSACTION message=Source and destination accounts must be different
2026-11-30 15:53:18.278 WARN  [http-nio-8080-exec-3] c.n.b.service.TransactionService [batchId=NONE txId=TXN-DUP op=DEPOSIT acct=1] - Duplicate transaction rejected result=REJECTED errorCategory=DUPLICATE_TRANSACTION
```

### 3.4 Batch Execution, Worker Saturation & Timeout Logs (`BatchTransactionService`)
```text
2026-11-30 15:53:17.501 INFO  [main] c.n.b.s.BatchTransactionService [batchId=BATCH-01 txId=NONE op=NONE acct=NONE] - Batch started submitted=4
2026-11-30 15:53:17.503 WARN  [main] c.n.b.s.BatchTransactionService [batchId=BATCH-01 txId=NONE op=NONE acct=NONE] - Task rejected by thread pool txId=TXN-POOL-REJ reason=Queue full
2026-11-30 15:53:17.503 INFO  [main] c.n.b.s.BatchTransactionService [batchId=BATCH-01 txId=NONE op=NONE acct=NONE] - Batch completed durationMs=7 submitted=4 accepted=3 poolRejected=1 successful=1 failed=2 tps=142.86
```
