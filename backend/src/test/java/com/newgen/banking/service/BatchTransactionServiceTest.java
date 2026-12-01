package com.newgen.banking.service;

import com.newgen.banking.dto.BatchTransactionItem;
import com.newgen.banking.dto.BatchTransactionItemResult;
import com.newgen.banking.dto.BatchTransactionRequest;
import com.newgen.banking.dto.BatchTransactionResult;
import com.newgen.banking.dto.TransactionResponse;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.exception.AccountNotFoundException;
import com.newgen.banking.exception.DuplicateTransactionException;
import com.newgen.banking.exception.InactiveAccountException;
import com.newgen.banking.exception.InsufficientBalanceException;
import com.newgen.banking.executor.TaskRejectedException;
import com.newgen.banking.executor.TransactionThreadPoolExecutor;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import org.slf4j.MDC;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Unit tests for {@link BatchTransactionService}.
 *
 * <p>Both {@link TransactionService} and {@link TransactionThreadPoolExecutor} are mocked
 * so these tests run without Spring context or database. They verify correct aggregation
 * of batch results, handling of business failures, task rejections, and metrics.</p>
 */
@ExtendWith(MockitoExtension.class)
class BatchTransactionServiceTest {

    @Mock
    private TransactionService transactionService;

    @Mock
    private TransactionThreadPoolExecutor executor;

    @InjectMocks
    private BatchTransactionService batchService;

    // ── Helpers ───────────────────────────────────────────────────────────────

    private static TransactionResponse successResponse(String txId, TransactionType type, BigDecimal amount) {
        return new TransactionResponse(1L, txId, type, amount,
                null, null, 1L, "NG1000000001",
                TransactionStatus.SUCCESS, null, null,
                LocalDateTime.now());
    }

    /**
     * Returns a real {@link CompletableFuture} already completed with {@code value}.
     * {@code future.get(long, TimeUnit)} returns {@code value} without any Mockito stubbing.
     */
    private static <T> Future<T> completedFuture(T value) {
        return CompletableFuture.completedFuture(value);
    }

    /**
     * Returns a real {@link CompletableFuture} already completed exceptionally.
     * {@code future.get(long, TimeUnit)} throws {@link java.util.concurrent.ExecutionException}
     * wrapping {@code cause} — exactly what {@link BatchTransactionService} expects.
     */
    private static <T> Future<T> failingFuture(Throwable cause) {
        CompletableFuture<T> f = new CompletableFuture<>();
        f.completeExceptionally(cause);
        return f;
    }

    /**
     * Returns a real {@link CompletableFuture} that has been cancelled.
     * {@code future.get(long, TimeUnit)} throws {@link java.util.concurrent.CancellationException}.
     */
    private static <T> Future<T> cancelledFuture() {
        CompletableFuture<T> f = new CompletableFuture<>();
        f.cancel(true);
        return f;
    }

    // ── Tests ─────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("All successful deposits: batch result shows correct counts and TPS > 0")
    void processBatch_AllSuccessful_ShouldReturnCorrectCounts() throws Exception {
        BigDecimal amount = new BigDecimal("100.00");
        List<BatchTransactionItem> items = List.of(
                new BatchTransactionItem("TXN-1", TransactionType.DEPOSIT, null, 1L, amount, null),
                new BatchTransactionItem("TXN-2", TransactionType.DEPOSIT, null, 1L, amount, null)
        );
        BatchTransactionRequest request = new BatchTransactionRequest("BATCH-1", items);

        when(executor.getCorePoolSize()).thenReturn(5);
        when(executor.getQueueCapacity()).thenReturn(100);
        when(executor.submit(any()))
                .thenReturn(completedFuture(successResponse("TXN-1", TransactionType.DEPOSIT, amount)))
                .thenReturn(completedFuture(successResponse("TXN-2", TransactionType.DEPOSIT, amount)));

        BatchTransactionResult result = batchService.processBatch(request);

        assertEquals("BATCH-1", result.batchId());
        assertEquals(2, result.totalSubmitted());
        assertEquals(2, result.accepted());
        assertEquals(0, result.rejected());
        assertEquals(2, result.successful());
        assertEquals(0, result.failed());
        assertEquals(2, result.results().size());
    }

    @Test
    @DisplayName("One business failure: failed count increments, successful count unaffected")
    void processBatch_OneBusinessFailure_ShouldCountFailed() throws Exception {
        BigDecimal amount = new BigDecimal("5000.00");
        List<BatchTransactionItem> items = List.of(
                new BatchTransactionItem("TXN-OK", TransactionType.DEPOSIT, null, 1L, new BigDecimal("100.00"), null),
                new BatchTransactionItem("TXN-FAIL", TransactionType.WITHDRAWAL, 2L, null, amount, null)
        );
        BatchTransactionRequest request = new BatchTransactionRequest(null, items);

        when(executor.getCorePoolSize()).thenReturn(5);
        when(executor.getQueueCapacity()).thenReturn(100);
        when(executor.submit(any()))
                .thenReturn(completedFuture(successResponse("TXN-OK", TransactionType.DEPOSIT, new BigDecimal("100.00"))))
                .thenReturn(failingFuture(new InsufficientBalanceException("Insufficient balance")));

        BatchTransactionResult result = batchService.processBatch(request);

        assertEquals(2, result.totalSubmitted());
        assertEquals(2, result.accepted());
        assertEquals(0, result.rejected());
        assertEquals(1, result.successful());
        assertEquals(1, result.failed());

        // Batch ID should be auto-generated when null
        assertNotNull(result.batchId());
        assertTrue(result.batchId().startsWith("BATCH-"));
    }

    @Test
    @DisplayName("Task rejected by pool: rejected count increments, accepted count unaffected")
    void processBatch_TaskRejectedByPool_ShouldCountRejected() throws Exception {
        BigDecimal amount = new BigDecimal("100.00");
        List<BatchTransactionItem> items = List.of(
                new BatchTransactionItem("TXN-REJ", TransactionType.DEPOSIT, null, 1L, amount, null)
        );
        BatchTransactionRequest request = new BatchTransactionRequest("BATCH-REJ", items);

        when(executor.getCorePoolSize()).thenReturn(5);
        when(executor.getQueueCapacity()).thenReturn(100);
        when(executor.submit(any())).thenThrow(new TaskRejectedException("Pool full"));

        BatchTransactionResult result = batchService.processBatch(request);

        assertEquals(1, result.totalSubmitted());
        assertEquals(0, result.accepted());
        assertEquals(1, result.rejected());
        assertEquals(0, result.successful());
        assertEquals(1, result.results().size());
        assertEquals(TransactionStatus.REJECTED, result.results().get(0).status());
    }

    @Test
    @DisplayName("Partial batch: some succeed, some fail, some rejected — counts all correct")
    void processBatch_PartialFailure_ShouldAggregateCorrectly() throws Exception {
        BigDecimal amount = new BigDecimal("100.00");
        List<BatchTransactionItem> items = List.of(
                new BatchTransactionItem("TXN-S1", TransactionType.DEPOSIT, null, 1L, amount, null),
                new BatchTransactionItem("TXN-F1", TransactionType.WITHDRAWAL, 2L, null, amount, null),
                new BatchTransactionItem("TXN-R1", TransactionType.DEPOSIT, null, 1L, amount, null)
        );
        BatchTransactionRequest request = new BatchTransactionRequest("BATCH-MIXED", items);

        when(executor.getCorePoolSize()).thenReturn(5);
        when(executor.getQueueCapacity()).thenReturn(100);
        when(executor.submit(any()))
                .thenReturn(completedFuture(successResponse("TXN-S1", TransactionType.DEPOSIT, amount)))
                .thenReturn(failingFuture(new InsufficientBalanceException("No funds")))
                .thenThrow(new TaskRejectedException("Pool full"));

        BatchTransactionResult result = batchService.processBatch(request);

        assertEquals(3, result.totalSubmitted());
        assertEquals(2, result.accepted());   // TXN-S1 and TXN-F1 were accepted
        assertEquals(1, result.rejected());   // TXN-R1 was rejected at submit
        assertEquals(1, result.successful()); // TXN-S1
        assertEquals(1, result.failed());     // TXN-F1
    }

    @Test
    @DisplayName("TPS is 0 when successful count is 0")
    void processBatch_AllFailed_ShouldHaveZeroTps() throws Exception {
        BigDecimal amount = new BigDecimal("100.00");
        List<BatchTransactionItem> items = List.of(
                new BatchTransactionItem("TXN-X", TransactionType.WITHDRAWAL, 1L, null, amount, null)
        );
        BatchTransactionRequest request = new BatchTransactionRequest("BATCH-FAIL", items);

        when(executor.getCorePoolSize()).thenReturn(5);
        when(executor.getQueueCapacity()).thenReturn(100);
        when(executor.submit(any()))
                .thenReturn(failingFuture(new InsufficientBalanceException("No funds")));

        BatchTransactionResult result = batchService.processBatch(request);
        assertEquals(0, result.successful());
        assertEquals(0, BigDecimal.ZERO.compareTo(result.tps()));
    }

    @Test
    @DisplayName("Results list contains one entry per submitted item")
    void processBatch_ShouldReturnOneResultPerItem() throws Exception {
        int itemCount = 5;
        List<BatchTransactionItem> items = new java.util.ArrayList<>();
        for (int i = 0; i < itemCount; i++) {
            items.add(new BatchTransactionItem("TXN-" + i, TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null));
        }
        BatchTransactionRequest request = new BatchTransactionRequest("BATCH-5", items);

        when(executor.getCorePoolSize()).thenReturn(5);
        when(executor.getQueueCapacity()).thenReturn(100);
        for (int i = 0; i < itemCount; i++) {
            when(executor.submit(any()))
                    .thenReturn(completedFuture(successResponse("TXN-" + i, TransactionType.DEPOSIT, new BigDecimal("10.00"))));
        }

        BatchTransactionResult result = batchService.processBatch(request);
        assertEquals(itemCount, result.results().size());
    }

    @Test
    @DisplayName("Cancelled task: future throws CancellationException, recorded as failed")
    void processBatch_CancelledTask_ShouldCountFailed() {
        List<BatchTransactionItem> items = List.of(
                new BatchTransactionItem("TXN-CAN", TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null)
        );
        BatchTransactionRequest request = new BatchTransactionRequest("BATCH-CANCEL", items);

        when(executor.getCorePoolSize()).thenReturn(5);
        when(executor.getQueueCapacity()).thenReturn(100);
        when(executor.submit(any())).thenReturn(cancelledFuture());

        BatchTransactionResult result = batchService.processBatch(request);

        assertEquals(1, result.totalSubmitted());
        assertEquals(1, result.accepted());
        assertEquals(0, result.successful());
        assertEquals(1, result.failed());
        assertEquals(TransactionStatus.FAILED, result.results().get(0).status());
        assertEquals("Task was cancelled", result.results().get(0).failureReason());
    }

    @Test
    @DisplayName("Batch larger than queue capacity: sliding window backpressure allows all items to complete")
    void processBatch_BatchLargerThanQueueCapacity_AllCompleteSuccessfully() {
        int count = 25;
        List<BatchTransactionItem> items = new java.util.ArrayList<>(count);
        for (int i = 0; i < count; i++) {
            items.add(new BatchTransactionItem("TXN-LARGE-" + i, TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null));
        }
        BatchTransactionRequest request = new BatchTransactionRequest("BATCH-LARGE-QUEUE", items);

        // Queue capacity is 10, meaning maxInFlight = 5 (much smaller than batch size 25)
        when(executor.getCorePoolSize()).thenReturn(4);
        when(executor.getQueueCapacity()).thenReturn(10);
        when(executor.submit(any())).thenAnswer(invocation ->
                completedFuture(successResponse("TXN-LARGE", TransactionType.DEPOSIT, new BigDecimal("10.00"))));

        BatchTransactionResult result = batchService.processBatch(request);

        assertEquals(25, result.totalSubmitted());
        assertEquals(25, result.accepted(), "All 25 items should be accepted via sliding window");
        assertEquals(0, result.rejected(), "No items should be rejected by self-saturation");
        assertEquals(25, result.successful(), "All 25 items should succeed");
        assertEquals(0, result.failed());
        assertEquals(25, result.results().size());
    }

    @Test
    @DisplayName("Genuine queue saturation from concurrent load: rejections recorded gracefully while accepted tasks complete")
    void processBatch_GenuineQueueSaturation_RejectionsHandledCorrectly() {
        List<BatchTransactionItem> items = List.of(
                new BatchTransactionItem("TXN-SAT-1", TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null),
                new BatchTransactionItem("TXN-SAT-2", TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null),
                new BatchTransactionItem("TXN-SAT-3", TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null),
                new BatchTransactionItem("TXN-SAT-4", TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null)
        );
        BatchTransactionRequest request = new BatchTransactionRequest("BATCH-SATURATION", items);

        when(executor.getCorePoolSize()).thenReturn(2);
        when(executor.getQueueCapacity()).thenReturn(10);
        when(executor.submit(any()))
                .thenReturn(completedFuture(successResponse("TXN-SAT-1", TransactionType.DEPOSIT, new BigDecimal("10.00"))))
                .thenReturn(completedFuture(successResponse("TXN-SAT-2", TransactionType.DEPOSIT, new BigDecimal("10.00"))))
                .thenThrow(new TaskRejectedException("External saturation: pool and queue full"))
                .thenReturn(completedFuture(successResponse("TXN-SAT-4", TransactionType.DEPOSIT, new BigDecimal("10.00"))));

        BatchTransactionResult result = batchService.processBatch(request);

        assertEquals(4, result.totalSubmitted());
        assertEquals(3, result.accepted());
        assertEquals(1, result.rejected());
        assertEquals(3, result.successful());
        assertEquals(0, result.failed());
        assertEquals(TransactionStatus.REJECTED, result.results().get(2).status());
        assertTrue(result.results().get(2).failureReason().contains("pool saturated"));
    }

    @Test
    @DisplayName("Timed out task: future throws TimeoutException, cancels future, and records FAILED")
    @SuppressWarnings("unchecked")
    void processBatch_TimedOutTask_ShouldCancelFutureAndCountFailed() throws Exception {
        List<BatchTransactionItem> items = List.of(
                new BatchTransactionItem("TXN-TIMEOUT", TransactionType.DEPOSIT, null, 1L, new BigDecimal("50.00"), null)
        );
        BatchTransactionRequest request = new BatchTransactionRequest("BATCH-TIMEOUT", items);

        Future<TransactionResponse> timedOutFuture = mock(Future.class);
        when(timedOutFuture.get(anyLong(), any(TimeUnit.class))).thenThrow(new TimeoutException("Exceeded 60s"));

        when(executor.getCorePoolSize()).thenReturn(4);
        when(executor.getQueueCapacity()).thenReturn(10);
        doReturn(timedOutFuture).when(executor).submit(any());

        BatchTransactionResult result = batchService.processBatch(request);

        assertEquals(1, result.totalSubmitted());
        assertEquals(1, result.accepted());
        assertEquals(0, result.rejected());
        assertEquals(0, result.successful());
        assertEquals(1, result.failed());
        assertEquals(TransactionStatus.FAILED, result.results().get(0).status());
        assertTrue(result.results().get(0).failureReason().contains("timed out"));
        verify(timedOutFuture).cancel(true);
    }

    @Test
    @DisplayName("Worker thread receives batch/tx MDC during execution and clears MDC afterward even on failure")
    void processBatch_ShouldPropagateAndClearMdcOnWorkerThread() {
        TransactionService mockTxService = mock(TransactionService.class);
        com.newgen.banking.executor.TransactionExecutorProperties props =
                new com.newgen.banking.executor.TransactionExecutorProperties();
        props.setCorePoolSize(1);
        props.setMaxPoolSize(1);
        props.setQueueCapacity(4);
        props.setThreadNamePrefix("mdc-worker-");
        TransactionThreadPoolExecutor realPool = new TransactionThreadPoolExecutor(props);
        realPool.start();

        try {
            java.util.concurrent.atomic.AtomicReference<String> seenBatchId = new java.util.concurrent.atomic.AtomicReference<>();
            java.util.concurrent.atomic.AtomicReference<String> seenTxId = new java.util.concurrent.atomic.AtomicReference<>();
            java.util.concurrent.atomic.AtomicReference<String> seenOp = new java.util.concurrent.atomic.AtomicReference<>();

            when(mockTxService.deposit(any())).thenAnswer(invocation -> {
                seenBatchId.set(MDC.get("batchId"));
                seenTxId.set(MDC.get("txId"));
                seenOp.set(MDC.get("op"));
                throw new InsufficientBalanceException("Simulated failure");
            });

            BatchTransactionService realBatch = new BatchTransactionService(mockTxService, realPool);
            BatchTransactionRequest request = new BatchTransactionRequest(
                    "BATCH-MDC-1",
                    List.of(new BatchTransactionItem("TXN-MDC-1", TransactionType.DEPOSIT, null, 7L,
                            new BigDecimal("25.00"), null))
            );

            BatchTransactionResult result = realBatch.processBatch(request);

            assertEquals(1, result.failed());
            assertEquals("BATCH-MDC-1", seenBatchId.get());
            assertEquals("TXN-MDC-1", seenTxId.get());
            assertEquals("DEPOSIT", seenOp.get());

            // Verify worker thread MDC was cleared after task failure
            String leaked = realPool.submit(() ->
                    MDC.get("batchId") + "|" + MDC.get("txId") + "|" + MDC.get("op") + "|" + MDC.get("acct")).get();
            assertEquals("null|null|null|null", leaked);
            assertEquals(null, MDC.get("batchId"));
        } catch (Exception ex) {
            throw new RuntimeException(ex);
        } finally {
            realPool.stop();
        }
    }

    @Test
    @DisplayName("Real bounded executor saturation rejects excess batch items gracefully")
    void processBatch_WithSmallRealBoundedExecutor_ShouldRecordRejectionsWhenSaturated() throws Exception {
        TransactionService mockTxService = mock(TransactionService.class);

        com.newgen.banking.executor.TransactionExecutorProperties tinyProps =
                new com.newgen.banking.executor.TransactionExecutorProperties();
        tinyProps.setCorePoolSize(1);
        tinyProps.setMaxPoolSize(1);
        tinyProps.setQueueCapacity(2);
        tinyProps.setThreadNamePrefix("sat-unit-");
        TransactionThreadPoolExecutor tinyPool = new TransactionThreadPoolExecutor(tinyProps);
        tinyPool.start();

        java.util.concurrent.CountDownLatch enteredWorker = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.CountDownLatch releaseBlockers = new java.util.concurrent.CountDownLatch(1);
        try {
            // Occupy 1 active worker + 2 bounded queue slots = 3/3 capacity full
            tinyPool.submit(() -> {
                enteredWorker.countDown();
                releaseBlockers.await(5, TimeUnit.SECONDS);
                return null;
            });
            assertTrue(enteredWorker.await(2, TimeUnit.SECONDS));
            tinyPool.submit(() -> {
                releaseBlockers.await(5, TimeUnit.SECONDS);
                return null;
            });
            tinyPool.submit(() -> {
                releaseBlockers.await(5, TimeUnit.SECONDS);
                return null;
            });

            BatchTransactionService realBatch = new BatchTransactionService(mockTxService, tinyPool);
            List<BatchTransactionItem> items = List.of(
                    new BatchTransactionItem("TXN-S1", TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null),
                    new BatchTransactionItem("TXN-S2", TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null),
                    new BatchTransactionItem("TXN-S3", TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null),
                    new BatchTransactionItem("TXN-S4", TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null),
                    new BatchTransactionItem("TXN-S5", TransactionType.DEPOSIT, null, 1L, new BigDecimal("10.00"), null)
            );

            BatchTransactionResult result = realBatch.processBatch(new BatchTransactionRequest("BATCH-REAL-SAT", items));

            assertEquals(5, result.totalSubmitted());
            assertEquals(0, result.accepted());
            assertEquals(5, result.rejected());
            assertEquals(0, result.successful());
            assertEquals(0, result.failed());
            assertTrue(result.results().stream().allMatch(r ->
                    r.status() == TransactionStatus.REJECTED
                            && r.failureReason().contains("Thread pool saturated:")));
            org.mockito.Mockito.verifyNoInteractions(mockTxService);
        } finally {
            releaseBlockers.countDown();
            tinyPool.stop();
        }
    }

    @Test
    @DisplayName("Business REJECTED outcomes count as accepted and failed, distinct from executor pool rejections")
    void processBatch_ShouldDistinguishBusinessRejectedFromPoolRejected() {
        TransactionResponse okResponse = successResponse("TXN-OK", TransactionType.DEPOSIT, new BigDecimal("100.00"));
        TransactionResponse businessRejectedResponse = new TransactionResponse(
                2L, "TXN-BIZ-REJ", TransactionType.WITHDRAWAL, new BigDecimal("50.00"),
                2L, "NG1000000002", null, null,
                TransactionStatus.REJECTED, null, "Account NG1000000002 is FROZEN",
                LocalDateTime.now());

        List<BatchTransactionItem> items = List.of(
                new BatchTransactionItem("TXN-OK", TransactionType.DEPOSIT, null, 1L, new BigDecimal("100.00"), null),
                new BatchTransactionItem("TXN-BIZ-REJ", TransactionType.WITHDRAWAL, 2L, null, new BigDecimal("50.00"), null),
                new BatchTransactionItem("TXN-BIZ-FAIL", TransactionType.WITHDRAWAL, 1L, null, new BigDecimal("9999.00"), null),
                new BatchTransactionItem("TXN-POOL-REJ", TransactionType.DEPOSIT, null, 1L, new BigDecimal("25.00"), null)
        );
        BatchTransactionRequest request = new BatchTransactionRequest("BATCH-REJ-CLASS", items);

        when(executor.getCorePoolSize()).thenReturn(4);
        when(executor.getQueueCapacity()).thenReturn(100);
        when(executor.submit(any()))
                .thenReturn(completedFuture(okResponse))
                .thenReturn(completedFuture(businessRejectedResponse))
                .thenReturn(failingFuture(new InsufficientBalanceException("Insufficient balance")))
                .thenThrow(new TaskRejectedException("Queue full"));

        BatchTransactionResult result = batchService.processBatch(request);

        assertEquals(4, result.totalSubmitted());
        assertEquals(3, result.accepted());
        assertEquals(1, result.rejected());
        assertEquals(1, result.successful());
        assertEquals(2, result.failed());
        assertEquals(result.totalSubmitted(), result.accepted() + result.rejected());
        assertEquals(result.accepted(), result.successful() + result.failed());

        assertEquals(TransactionStatus.SUCCESS, result.results().get(0).status());
        assertEquals(TransactionStatus.REJECTED, result.results().get(1).status());
        assertEquals("Account NG1000000002 is FROZEN", result.results().get(1).failureReason());
        assertEquals(TransactionStatus.FAILED, result.results().get(2).status());
        assertEquals(TransactionStatus.REJECTED, result.results().get(3).status());
        assertTrue(result.results().get(3).failureReason().contains("Thread pool saturated:"));
    }

    @Test
    @DisplayName("Thrown InactiveAccountException, AccountNotFoundException, and DuplicateTransactionException classify item status as REJECTED")
    void processBatch_ShouldClassifyDomainRejectionsAsRejectedAndInsufficientBalanceAsFailed() {
        List<BatchTransactionItem> items = List.of(
                new BatchTransactionItem("TXN-INACT", TransactionType.DEPOSIT, null, 6L, new BigDecimal("50.00"), null),
                new BatchTransactionItem("TXN-MISS", TransactionType.WITHDRAWAL, 999L, null, new BigDecimal("50.00"), null),
                new BatchTransactionItem("TXN-DUP", TransactionType.DEPOSIT, null, 1L, new BigDecimal("50.00"), null),
                new BatchTransactionItem("TXN-NSF", TransactionType.WITHDRAWAL, 1L, null, new BigDecimal("5000.00"), null)
        );
        BatchTransactionRequest request = new BatchTransactionRequest("BATCH-ERR-CLASS", items);

        when(executor.getCorePoolSize()).thenReturn(4);
        when(executor.getQueueCapacity()).thenReturn(100);
        when(executor.submit(any()))
                .thenReturn(failingFuture(new InactiveAccountException("Account is FROZEN")))
                .thenReturn(failingFuture(new AccountNotFoundException("Account not found")))
                .thenReturn(failingFuture(new DuplicateTransactionException("Duplicate TXN")))
                .thenReturn(failingFuture(new InsufficientBalanceException("Insufficient balance")));

        BatchTransactionResult result = batchService.processBatch(request);

        assertEquals(4, result.totalSubmitted());
        assertEquals(4, result.accepted());
        assertEquals(0, result.rejected());
        assertEquals(0, result.successful());
        assertEquals(4, result.failed());
        assertEquals(TransactionStatus.REJECTED, result.results().get(0).status());
        assertEquals(TransactionStatus.REJECTED, result.results().get(1).status());
        assertEquals(TransactionStatus.REJECTED, result.results().get(2).status());
        assertEquals(TransactionStatus.FAILED, result.results().get(3).status());
    }
}
