
package com.newgen.banking.service;

import com.newgen.banking.dto.BatchTransactionItem;
import com.newgen.banking.dto.BatchTransactionItemResult;
import com.newgen.banking.dto.BatchTransactionRequest;
import com.newgen.banking.dto.BatchTransactionResult;
import com.newgen.banking.dto.DepositRequest;
import com.newgen.banking.dto.TransactionResponse;
import com.newgen.banking.dto.TransferRequest;
import com.newgen.banking.dto.WithdrawalRequest;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.exception.AccountNotFoundException;
import com.newgen.banking.exception.DuplicateTransactionException;
import com.newgen.banking.exception.InactiveAccountException;
import com.newgen.banking.exception.InvalidTransactionException;
import com.newgen.banking.executor.TaskRejectedException;
import com.newgen.banking.executor.TransactionThreadPoolExecutor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Queue;
import java.util.UUID;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

@Service
public class BatchTransactionService {

    private static final Logger log =
            LoggerFactory.getLogger(BatchTransactionService.class);

    private static final long TASK_TIMEOUT_SECONDS = 60L;

    private final TransactionService transactionService;
    private final TransactionThreadPoolExecutor executor;

    public BatchTransactionService(
            TransactionService transactionService,
            TransactionThreadPoolExecutor executor) {
        this.transactionService = transactionService;
        this.executor = executor;
    }

    public BatchTransactionResult processBatch(
            BatchTransactionRequest request) {

        String batchId =
                (request.batchId() != null && !request.batchId().isBlank())
                        ? request.batchId()
                        : "BATCH-" + UUID.randomUUID();

        List<BatchTransactionItem> items =
                request.transactions() != null
                        ? request.transactions()
                        : List.of();

        int totalSubmitted = items.size();

        String previousBatchId = MDC.get("batchId");
        MDC.put("batchId", batchId);

        try {
            log.info("Batch started submitted={}", totalSubmitted);

            LocalDateTime startedAt = LocalDateTime.now();
            long startNanos = System.nanoTime();

            int queueCapacity = executor.getQueueCapacity();

            int maxInFlight = queueCapacity > 0
                    ? Math.max(1, Math.min(queueCapacity / 2, 100))
                    : 50;

            record InFlightTask(
                    int index,
                    BatchTransactionItem item,
                    Future<TransactionResponse> future) {}

            Queue<InFlightTask> inFlight = new ArrayDeque<>();

            BatchTransactionItemResult[] results =
                    new BatchTransactionItemResult[totalSubmitted];

            // Tracks only genuine thread-pool submission rejections.
            boolean[] poolRejected = new boolean[totalSubmitted];

            for (int i = 0; i < totalSubmitted; i++) {

                BatchTransactionItem item = items.get(i);

                while (!inFlight.isEmpty()
                        && inFlight.peek().future().isDone()) {

                    InFlightTask completed = inFlight.poll();

                    resolveAndStore(
                            completed.index(),
                            completed.item(),
                            completed.future(),
                            results,
                            batchId);
                }

                while (inFlight.size() >= maxInFlight) {

                    InFlightTask oldest = inFlight.poll();

                    resolveAndStore(
                            oldest.index(),
                            oldest.item(),
                            oldest.future(),
                            results,
                            batchId);
                }

                try {

                    Future<TransactionResponse> future =
                            executor.submit(buildCallable(batchId, item));

                    inFlight.add(
                            new InFlightTask(i, item, future));

                } catch (TaskRejectedException ex) {

                    poolRejected[i] = true;

                    log.warn(
                            "Task rejected by thread pool txId={} reason={}",
                            item.transactionId(),
                            ex.getMessage());

                    results[i] = BatchTransactionItemResult.failed(
                            item.transactionId(),
                            item.type(),
                            item.amount(),
                            TransactionStatus.REJECTED,
                            "Thread pool saturated: " + ex.getMessage());

                } catch (Exception ex) {

                    poolRejected[i] = true;

                    log.error(
                            "Unexpected submission error txId={}",
                            item.transactionId(),
                            ex);

                    results[i] = BatchTransactionItemResult.failed(
                            item.transactionId(),
                            item.type(),
                            item.amount(),
                            TransactionStatus.REJECTED,
                            "Submission error: " + ex.getMessage());
                }
            }

            // Wait for all remaining tasks.
            while (!inFlight.isEmpty()) {

                InFlightTask remaining = inFlight.poll();

                resolveAndStore(
                        remaining.index(),
                        remaining.item(),
                        remaining.future(),
                        results,
                        batchId);
            }

            List<BatchTransactionItemResult> resultList =
                    new ArrayList<>(totalSubmitted);

            int accepted = 0;
            int rejected = 0;
            int successful = 0;
            int failed = 0;

            for (int i = 0; i < totalSubmitted; i++) {

                BatchTransactionItemResult itemResult = results[i];

                if (itemResult == null) {
                    throw new IllegalStateException(
                            "Missing result for transaction index " + i);
                }

                resultList.add(itemResult);

                if (poolRejected[i]) {
                    rejected++;
                    continue;
                }

                // Successfully submitted to the executor.
                accepted++;

                if (itemResult.status() == TransactionStatus.SUCCESS) {
                    successful++;
                } else {
                    // Includes both FAILED and business-level REJECTED.
                    failed++;
                }
            }

            long durationMs =
                    TimeUnit.NANOSECONDS.toMillis(
                            System.nanoTime() - startNanos);

            LocalDateTime completedAt = LocalDateTime.now();

            BatchTransactionResult summary =
                    BatchTransactionResult.of(
                            batchId,
                            startedAt,
                            completedAt,
                            durationMs,
                            totalSubmitted,
                            accepted,
                            rejected,
                            successful,
                            failed,
                            executor.getCorePoolSize(),
                            executor.getQueueCapacity(),
                            resultList);

            log.info(
                    "Batch completed durationMs={} submitted={} accepted={} "
                            + "poolRejected={} successful={} failed={} tps={}",
                    durationMs,
                    totalSubmitted,
                    accepted,
                    rejected,
                    successful,
                    failed,
                    summary.tps());

            return summary;

        } finally {

            if (previousBatchId == null) {
                MDC.remove("batchId");
            } else {
                MDC.put("batchId", previousBatchId);
            }
        }
    }

    private void resolveAndStore(
            int index,
            BatchTransactionItem item,
            Future<TransactionResponse> future,
            BatchTransactionItemResult[] results,
            String batchId) {

        try {

            TransactionResponse response =
                    future.get(TASK_TIMEOUT_SECONDS, TimeUnit.SECONDS);

            if (response != null
                    && response.status() == TransactionStatus.SUCCESS) {

                results[index] =
                        BatchTransactionItemResult.success(response);

            } else if (response != null) {

                results[index] = BatchTransactionItemResult.failed(
                        response.transactionId(),
                        response.transactionType(),
                        response.amount(),
                        response.status(),
                        response.failureReason());

            } else {

                results[index] = BatchTransactionItemResult.failed(
                        item.transactionId(),
                        item.type(),
                        item.amount(),
                        TransactionStatus.FAILED,
                        "Transaction returned null response");
            }

        } catch (CancellationException ex) {

            results[index] = BatchTransactionItemResult.failed(
                    item.transactionId(),
                    item.type(),
                    item.amount(),
                    TransactionStatus.FAILED,
                    "Task was cancelled");

        } catch (ExecutionException ex) {

            Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
            String reason = cause.getMessage();
            TransactionStatus failureStatus = classifyFailureStatus(cause);

            log.warn(
                    "Task txId={} completed with status={} reason={}",
                    item.transactionId(),
                    failureStatus,
                    reason);

            results[index] = BatchTransactionItemResult.failed(
                    item.transactionId(),
                    item.type(),
                    item.amount(),
                    failureStatus,
                    reason);

        } catch (TimeoutException ex) {

            log.error(
                    "Task txId={} timed out after {} seconds",
                    item.transactionId(),
                    TASK_TIMEOUT_SECONDS);

            future.cancel(true);

            results[index] = BatchTransactionItemResult.failed(
                    item.transactionId(),
                    item.type(),
                    item.amount(),
                    TransactionStatus.FAILED,
                    "Task timed out after "
                            + TASK_TIMEOUT_SECONDS + " seconds");

        } catch (InterruptedException ex) {

            Thread.currentThread().interrupt();

            log.error("Interrupted while collecting batch results");

            results[index] = BatchTransactionItemResult.failed(
                    item.transactionId(),
                    item.type(),
                    item.amount(),
                    TransactionStatus.FAILED,
                    "Interrupted");
        }
    }

    private java.util.concurrent.Callable<TransactionResponse> buildCallable(
            String batchId,
            BatchTransactionItem item) {

        String txId =
                item.transactionId() != null
                        && !item.transactionId().isBlank()
                        ? item.transactionId().trim()
                        : "AUTO";

        String operation =
                item.type() != null
                        ? item.type().name()
                        : "UNKNOWN";

        String account = formatAccountContext(item);

        return () -> {

            MDC.put("batchId", batchId);
            MDC.put("txId", txId);
            MDC.put("op", operation);
            MDC.put("acct", account);

            try {
                log.debug("Worker executing batch transaction");
                return switch (item.type()) {

                    case DEPOSIT -> transactionService.deposit(
                            new DepositRequest(
                                    item.transactionId(),
                                    item.destinationAccountId(),
                                    item.amount(),
                                    item.description()));

                    case WITHDRAWAL -> transactionService.withdraw(
                            new WithdrawalRequest(
                                    item.transactionId(),
                                    item.sourceAccountId(),
                                    item.amount(),
                                    item.description()));

                    case TRANSFER -> transactionService.transfer(
                            new TransferRequest(
                                    item.transactionId(),
                                    item.sourceAccountId(),
                                    item.destinationAccountId(),
                                    item.amount(),
                                    item.description()));
                };

            } finally {

                MDC.remove("batchId");
                MDC.remove("txId");
                MDC.remove("op");
                MDC.remove("acct");
            }
        };
    }

    private static String formatAccountContext(
            BatchTransactionItem item) {

        if (item.sourceAccountId() != null
                && item.destinationAccountId() != null) {

            return item.sourceAccountId()
                    + "->"
                    + item.destinationAccountId();
        }

        if (item.destinationAccountId() != null) {
            return String.valueOf(item.destinationAccountId());
        }

        if (item.sourceAccountId() != null) {
            return String.valueOf(item.sourceAccountId());
        }

        return "UNKNOWN";
    }

    private static TransactionStatus classifyFailureStatus(Throwable cause) {
        if (cause instanceof InactiveAccountException
                || cause instanceof AccountNotFoundException
                || cause instanceof DuplicateTransactionException
                || cause instanceof InvalidTransactionException) {
            return TransactionStatus.REJECTED;
        }
        return TransactionStatus.FAILED;
    }
}
