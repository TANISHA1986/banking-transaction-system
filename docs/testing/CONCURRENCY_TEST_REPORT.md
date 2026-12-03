# Concurrency & Race-Condition Test Report

## 1. Multi-Threaded Verification Design

[`TransactionConcurrencyTest.java`](../../backend/src/test/java/com/newgen/banking/service/TransactionConcurrencyTest.java) uses `CountDownLatch` start barriers (`runConcurrently(threadCount, ...)`) and checks every `Future.get()` so silent worker exceptions always surface as `AssertionError`. All tests target PostgreSQL (`banking_test_db`) directly with real row-level `SELECT ... FOR UPDATE` contention.

> **Execution Evidence Status:** Verified in `TEST-com.newgen.banking.service.TransactionConcurrencyTest.xml` from **`2026-12-02 14:38:38`** (**`12` executions across `8` test methods, `0` failures, `0` errors, `0` skipped, total time `3.808 s`**). Not re-run on `2026-12-03` because `TEST_DB_PASSWORD` is unset in the shell.

---

## 2. Executed Concurrency Test Cases (`12` Verified Executions)

| Test Method Name (`TransactionConcurrencyTest`) | Executions | Measured Time (`2026-12-02`) | Scenario & Financial Invariant Verified |
|---|---:|---:|---|
| `concurrentDeposits_ShouldAllSucceedAndBalanceIsAccurate` | 1 | 0.149s | `10` threads simultaneously deposit `₹100.00` into an account seeded with `₹1,000.00`; verifies zero lost updates (final balance exactly `₹2,000.00`). |
| `concurrentWithdrawals_ShouldNeverProduceNegativeBalance` | 1 | 0.128s | `5` threads simultaneously withdraw `₹3,000.00` from `₹10,000.00`; at most 3 succeed, excess throw `InsufficientBalanceException`, balance matches `10000 - (successes * 3000) >= 0`. |
| `mandatoryRaceCondition_ExactlyOneWithdrawalShouldSucceed` (`@RepeatedTest(5)`) | 5 | 0.047s – 0.051s | Account has `₹10,000.00`; simultaneous `₹7,000.00` and `₹5,000.00` withdrawals execute 5 repeated runs; verifies `successCount == 1`, `failCount == 1`, and remaining balance equals `₹3,000.00` or `₹5,000.00`. |
| `concurrentDuplicateTransactionIds_ShouldAllowOnlyOne` | 1 | 0.049s | `3` concurrent deposits submit identical `transactionId`; verifies `successCount == 1`, `rejectedCount == 2`, and balance reflects single `₹100.00` credit (`₹1,100.00`). |
| `oppositeDirectionTransfers_ShouldCompleteWithoutDeadlock` | 1 | 0.061s | `A -> B` (`₹300.00`) and `B -> A` (`₹300.00`) launch simultaneously on `CountDownLatch`; completes within timeout without PostgreSQL deadlock and conserves total balance (`₹2,000.00`). |
| `independentAccountPairs_ShouldTransferInParallelWithoutCrossContention` | 1 | 0.100s | Disjoint pairs `(a1 -> a2)` and `(b1 -> b2)` transfer simultaneously with exact balance conservation (`a1=750, a2=750, b1=1750, b2=550`). |
| `highContentionMixedOperations_ShouldConserveTotalBalanceWithoutNegativeBalances` | 1 | 0.359s | `12` concurrent threads perform mixed deposits, withdrawals, and cyclic transfers across 3 accounts (`₹5,000.00` each); verifies all balances `>= 0` and exact system-wide sum `15000 + 100*deposits - 150*withdrawals`. |
| `concurrentFailedTransfers_ShouldRollbackBalancesAndPersistFailureRecords` | 1 | 0.110s | `4` concurrent insufficient-balance transfers (`₹250.00` from `₹100.00`); verifies all `4` fail, source/destination balances remain untouched (`₹100.00` / `₹500.00`), and `4` `failed_transactions` + `4` `transaction_audits` commit via `REQUIRES_NEW`. |
