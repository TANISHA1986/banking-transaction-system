package com.newgen.banking.service;

import com.newgen.banking.dto.BatchTransactionItem;
import com.newgen.banking.dto.BatchTransactionRequest;
import com.newgen.banking.dto.BatchTransactionResult;
import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.AccountStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.executor.TransactionExecutorProperties;
import com.newgen.banking.executor.TransactionThreadPoolExecutor;
import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.BankTransactionRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.repository.FailedTransactionRepository;
import com.newgen.banking.repository.TransactionAuditRepository;
import com.zaxxer.hikari.HikariDataSource;
import com.zaxxer.hikari.HikariPoolMXBean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import static com.newgen.banking.entity.TransactionType.DEPOSIT;
import static com.newgen.banking.entity.TransactionType.TRANSFER;
import static com.newgen.banking.entity.TransactionType.WITHDRAWAL;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Reusable 50,000-transaction benchmark harness executing an identical deterministic
 * workload across configurable worker counts (1, 5, 10, 20) with bounded chunking,
 * live HikariCP pool sampling, and strict financial conservation verification.
 *
 * <h2>Fixed Workload Breakdown (per 200-transaction cycle)</h2>
 * <ul>
 *   <li>40.0% valid {@code DEPOSIT} (+10.00 across 10 ACTIVE accounts)</li>
 *   <li>25.0% valid {@code WITHDRAWAL} (-5.00 across 10 ACTIVE accounts)</li>
 *   <li>25.0% valid {@code TRANSFER} (3.00 between consecutive ACTIVE accounts)</li>
 *   <li>5.0% insufficient-balance {@code WITHDRAWAL} (&rarr; {@code FAILED})</li>
 *   <li>1.5% {@code INACTIVE} account {@code DEPOSIT} (&rarr; {@code REJECTED})</li>
 *   <li>1.5% {@code FROZEN} account {@code WITHDRAWAL} (&rarr; {@code REJECTED})</li>
 *   <li>2.0% non-existent account {@code TRANSFER} (&rarr; {@code REJECTED})</li>
 * </ul>
 *
 * <h2>TPS Definitions</h2>
 * <ul>
 *   <li>{@code completedTps} = {@code (successful + failedOrBusinessRejected) * 1000.0 / elapsedMs}
 *       (end-to-end processed transactions per second across all chunks)</li>
 *   <li>{@code successfulTps} = {@code successful * 1000.0 / elapsedMs}
 *       (successfully committed transactions per second, consistent with
 *       {@link com.newgen.banking.dto.BatchTransactionResult#tps()})</li>
 * </ul>
 */
public class Benchmark50kHarness {

    private static final Logger log = LoggerFactory.getLogger(Benchmark50kHarness.class);

    public static final int DEFAULT_TOTAL_TRANSACTIONS = 50_000;
    public static final int DEFAULT_CHUNK_SIZE = 250;
    public static final int DEFAULT_QUEUE_CAPACITY = 500;
    private static final int ACTIVE_ACCOUNT_COUNT = 10;
    private static final BigDecimal INITIAL_ACTIVE_BALANCE = new BigDecimal("100000.00");
    private static final BigDecimal INITIAL_RESTRICTED_BALANCE = new BigDecimal("500.00");

    private final TransactionService transactionService;
    private final CustomerRepository customerRepository;
    private final AccountRepository accountRepository;
    private final BankTransactionRepository bankTransactionRepository;
    private final TransactionAuditRepository transactionAuditRepository;
    private final FailedTransactionRepository failedTransactionRepository;
    private final DataSource dataSource;

    public Benchmark50kHarness(
            TransactionService transactionService,
            CustomerRepository customerRepository,
            AccountRepository accountRepository,
            BankTransactionRepository bankTransactionRepository,
            TransactionAuditRepository transactionAuditRepository,
            FailedTransactionRepository failedTransactionRepository,
            DataSource dataSource) {
        this.transactionService = transactionService;
        this.customerRepository = customerRepository;
        this.accountRepository = accountRepository;
        this.bankTransactionRepository = bankTransactionRepository;
        this.transactionAuditRepository = transactionAuditRepository;
        this.failedTransactionRepository = failedTransactionRepository;
        this.dataSource = dataSource;
    }

    /**
     * Captures all mandatory performance and HikariCP metrics for one worker configuration.
     */
    public record BenchmarkMetrics(
            int workerCount,
            long totalSubmitted,
            long accepted,
            long successful,
            long failedOrBusinessRejected,
            long threadPoolRejected,
            long elapsedMs,
            double completedTps,
            double successfulTps,
            int hikariPeakActive,
            int hikariPeakTotal,
            int hikariEndIdle,
            int hikariMaxPoolSize,
            int hikariPeakAwaiting,
            String contentionObservation
    ) {
        public double elapsedSeconds() {
            return elapsedMs / 1000.0;
        }
    }

    public BenchmarkMetrics runWorkload(int workers) {
        return runWorkload(workers, DEFAULT_TOTAL_TRANSACTIONS, DEFAULT_CHUNK_SIZE, DEFAULT_QUEUE_CAPACITY);
    }

    public BenchmarkMetrics runWorkload(int workers, int totalTransactions, int chunkSize, int queueCapacity) {
        if (totalTransactions < 1 || totalTransactions % chunkSize != 0) {
            throw new IllegalArgumentException("totalTransactions must be a positive multiple of chunkSize");
        }

        String runTag = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        List<Account> activeAccounts = new ArrayList<>(ACTIVE_ACCOUNT_COUNT);
        BigDecimal[] expectedBalances = new BigDecimal[ACTIVE_ACCOUNT_COUNT];

        for (int i = 0; i < ACTIVE_ACCOUNT_COUNT; i++) {
            Customer c = saveCustomer("Bench50k-" + workers + "w-" + i);
            activeAccounts.add(saveAccount(c, INITIAL_ACTIVE_BALANCE, AccountStatus.ACTIVE));
            expectedBalances[i] = INITIAL_ACTIVE_BALANCE;
        }
        Account inactiveAccount = saveAccount(
                saveCustomer("Bench50k-Inactive-" + workers + "w"),
                INITIAL_RESTRICTED_BALANCE,
                AccountStatus.INACTIVE);
        Account frozenAccount = saveAccount(
                saveCustomer("Bench50k-Frozen-" + workers + "w"),
                INITIAL_RESTRICTED_BALANCE,
                AccountStatus.FROZEN);

        BigDecimal netSuccessfulDelta = BigDecimal.ZERO;
        long expectedSuccesses = 0;
        long expectedFailures = 0;

        TransactionExecutorProperties props = new TransactionExecutorProperties();
        props.setCorePoolSize(workers);
        props.setMaxPoolSize(workers);
        props.setQueueCapacity(queueCapacity);
        props.setThreadNamePrefix("bench50k-" + workers + "w-");

        TransactionThreadPoolExecutor pool = new TransactionThreadPoolExecutor(props);
        pool.start();

        HikariSampler sampler = new HikariSampler(dataSource);
        sampler.start();

        long totalSubmitted = 0;
        long totalAccepted = 0;
        long totalPoolRejected = 0;
        long totalSuccessful = 0;
        long totalFailed = 0;

        long overallStartNanos = System.nanoTime();
        int numChunks = totalTransactions / chunkSize;
        int globalSeq = 0;

        try {
            BatchTransactionService batchService = new BatchTransactionService(transactionService, pool);

            for (int chunk = 0; chunk < numChunks; chunk++) {
                List<BatchTransactionItem> items = new ArrayList<>(chunkSize);
                for (int j = 0; j < chunkSize; j++) {
                    int idx = globalSeq++;
                    int slot = idx % 200;
                    String txId = "B50K-" + runTag + "-" + idx;

                    if (slot < 80) {
                        // 40.0% valid DEPOSIT (+10.00)
                        int acctIdx = idx % ACTIVE_ACCOUNT_COUNT;
                        BigDecimal amt = new BigDecimal("10.00");
                        items.add(new BatchTransactionItem(txId, DEPOSIT, null,
                                activeAccounts.get(acctIdx).getId(), amt, "Benchmark deposit"));
                        expectedBalances[acctIdx] = expectedBalances[acctIdx].add(amt);
                        netSuccessfulDelta = netSuccessfulDelta.add(amt);
                        expectedSuccesses++;
                    } else if (slot < 130) {
                        // 25.0% valid WITHDRAWAL (-5.00)
                        int acctIdx = idx % ACTIVE_ACCOUNT_COUNT;
                        BigDecimal amt = new BigDecimal("5.00");
                        items.add(new BatchTransactionItem(txId, WITHDRAWAL,
                                activeAccounts.get(acctIdx).getId(), null, amt, "Benchmark withdrawal"));
                        expectedBalances[acctIdx] = expectedBalances[acctIdx].subtract(amt);
                        netSuccessfulDelta = netSuccessfulDelta.subtract(amt);
                        expectedSuccesses++;
                    } else if (slot < 180) {
                        // 25.0% valid TRANSFER (3.00)
                        int srcIdx = idx % ACTIVE_ACCOUNT_COUNT;
                        int dstIdx = (idx + 1) % ACTIVE_ACCOUNT_COUNT;
                        BigDecimal amt = new BigDecimal("3.00");
                        items.add(new BatchTransactionItem(txId, TRANSFER,
                                activeAccounts.get(srcIdx).getId(), activeAccounts.get(dstIdx).getId(),
                                amt, "Benchmark transfer"));
                        expectedBalances[srcIdx] = expectedBalances[srcIdx].subtract(amt);
                        expectedBalances[dstIdx] = expectedBalances[dstIdx].add(amt);
                        expectedSuccesses++;
                    } else if (slot < 190) {
                        // 5.0% insufficient-balance WITHDRAWAL -> FAILED
                        int acctIdx = idx % ACTIVE_ACCOUNT_COUNT;
                        items.add(new BatchTransactionItem(txId, WITHDRAWAL,
                                activeAccounts.get(acctIdx).getId(), null,
                                new BigDecimal("999999999.00"), "Benchmark overdraft"));
                        expectedFailures++;
                    } else if (slot < 193) {
                        // 1.5% INACTIVE account DEPOSIT -> REJECTED
                        items.add(new BatchTransactionItem(txId, DEPOSIT, null,
                                inactiveAccount.getId(), new BigDecimal("10.00"), "Benchmark inactive deposit"));
                        expectedFailures++;
                    } else if (slot < 196) {
                        // 1.5% FROZEN account WITHDRAWAL -> REJECTED
                        items.add(new BatchTransactionItem(txId, WITHDRAWAL,
                                frozenAccount.getId(), null, new BigDecimal("10.00"), "Benchmark frozen withdrawal"));
                        expectedFailures++;
                    } else {
                        // 2.0% non-existent source account TRANSFER -> REJECTED
                        items.add(new BatchTransactionItem(txId, TRANSFER,
                                999_999_999L, activeAccounts.get(0).getId(),
                                new BigDecimal("1.00"), "Benchmark invalid account"));
                        expectedFailures++;
                    }
                }

                BatchTransactionResult chunkResult = batchService.processBatch(
                        new BatchTransactionRequest("B50K-" + workers + "W-C" + chunk, items));

                totalSubmitted += chunkResult.totalSubmitted();
                totalAccepted += chunkResult.accepted();
                totalPoolRejected += chunkResult.rejected();
                totalSuccessful += chunkResult.successful();
                totalFailed += chunkResult.failed();
            }
        } finally {
            sampler.stop();
            pool.stop();
        }

        long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - overallStartNanos);
        long completedTransactions = totalSuccessful + totalFailed;
        double completedTps = computeTps(completedTransactions, elapsedMs);
        double successfulTps = computeTps(totalSuccessful, elapsedMs);

        HikariSampler.Snapshot hikariSnapshot = sampler.snapshot();
        String observation = buildContentionObservation(workers, hikariSnapshot);

        BenchmarkMetrics metrics = new BenchmarkMetrics(
                workers,
                totalSubmitted,
                totalAccepted,
                totalSuccessful,
                totalFailed,
                totalPoolRejected,
                elapsedMs,
                completedTps,
                successfulTps,
                hikariSnapshot.peakActive(),
                hikariSnapshot.peakTotal(),
                hikariSnapshot.endIdle(),
                hikariSnapshot.maxPoolSize(),
                hikariSnapshot.peakAwaiting(),
                observation
        );

        printSingleReport(metrics);
        verifyDatabaseConsistency(
                totalTransactions,
                expectedSuccesses,
                expectedFailures,
                activeAccounts,
                expectedBalances,
                inactiveAccount,
                frozenAccount,
                netSuccessfulDelta,
                metrics
        );
        return metrics;
    }

    public static void printComparisonTable(List<BenchmarkMetrics> allMetrics) {
        StringBuilder sb = new StringBuilder("\n");
        sb.append("╔═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════╗\n");
        sb.append("║                                     50,000-TRANSACTION COMPARATIVE BENCHMARK SUMMARY                                                ║\n");
        sb.append("╠═════════╦═══════════╦══════════╦═════════╦════════╦══════════╦══════════╦════════════╦════════════╦═══════════════════════╦═════════╣\n");
        sb.append("║ Workers ║ Submitted ║ Accepted ║ Success ║ Failed ║ Pool Rej ║ Time (s) ║ TPS (comp) ║ TPS (succ) ║ Hikari Peak(A/T/M/W)  ║ EndIdle ║\n");
        sb.append("╠═════════╬═══════════╬══════════╬═════════╬════════╬══════════╬══════════╬════════════╬════════════╬═══════════════════════╬═════════╣\n");
        for (BenchmarkMetrics m : allMetrics) {
            sb.append(String.format(
                    "║ %7d ║ %9d ║ %8d ║ %7d ║ %6d ║ %8d ║ %8.2f ║ %10.2f ║ %10.2f ║ %3d / %3d / %3d / %3d ║ %7d ║%n",
                    m.workerCount(), m.totalSubmitted(), m.accepted(), m.successful(),
                    m.failedOrBusinessRejected(), m.threadPoolRejected(), m.elapsedSeconds(),
                    m.completedTps(), m.successfulTps(), m.hikariPeakActive(), m.hikariPeakTotal(),
                    m.hikariMaxPoolSize(), m.hikariPeakAwaiting(), m.hikariEndIdle()
            ));
        }
        sb.append("╚═════════╩═══════════╩══════════╩═════════╩════════╩══════════╩══════════╩════════════╩════════════╩═══════════════════════╩═════════╝\n");
        for (BenchmarkMetrics m : allMetrics) {
            sb.append("  [").append(m.workerCount()).append("w] ").append(m.contentionObservation()).append("\n");
        }
        log.info("{}", sb);
    }

    private void verifyDatabaseConsistency(
            int totalTransactions,
            long expectedSuccesses,
            long expectedFailures,
            List<Account> activeAccounts,
            BigDecimal[] expectedBalances,
            Account inactiveAccount,
            Account frozenAccount,
            BigDecimal netSuccessfulDelta,
            BenchmarkMetrics metrics) {

        assertEquals(totalTransactions, metrics.totalSubmitted(), "Submitted count mismatch");
        assertEquals(totalTransactions, metrics.accepted(), "Accepted count mismatch");
        assertEquals(0L, metrics.threadPoolRejected(), "Thread-pool rejected count must be 0");
        assertEquals(expectedSuccesses, metrics.successful(), "Successful count mismatch");
        assertEquals(expectedFailures, metrics.failedOrBusinessRejected(), "Failed/rejected count mismatch");

        BigDecimal initialTotal = INITIAL_ACTIVE_BALANCE
                .multiply(BigDecimal.valueOf(ACTIVE_ACCOUNT_COUNT))
                .add(INITIAL_RESTRICTED_BALANCE.multiply(BigDecimal.valueOf(2)));

        BigDecimal actualTotal = BigDecimal.ZERO;
        for (int i = 0; i < ACTIVE_ACCOUNT_COUNT; i++) {
            BigDecimal actual = accountRepository.findById(activeAccounts.get(i).getId())
                    .orElseThrow().getBalance();
            assertTrue(actual.compareTo(BigDecimal.ZERO) >= 0,
                    "Balance must remain non-negative on active account " + i);
            assertTrue(expectedBalances[i].compareTo(actual) == 0,
                    "Balance mismatch on active account " + i + ": expected " + expectedBalances[i] + " got " + actual);
            actualTotal = actualTotal.add(actual);
        }

        BigDecimal inactiveActual = accountRepository.findById(inactiveAccount.getId()).orElseThrow().getBalance();
        assertTrue(INITIAL_RESTRICTED_BALANCE.compareTo(inactiveActual) == 0,
                "Inactive account balance changed: " + inactiveActual);
        actualTotal = actualTotal.add(inactiveActual);

        BigDecimal frozenActual = accountRepository.findById(frozenAccount.getId()).orElseThrow().getBalance();
        assertTrue(INITIAL_RESTRICTED_BALANCE.compareTo(frozenActual) == 0,
                "Frozen account balance changed: " + frozenActual);
        actualTotal = actualTotal.add(frozenActual);

        BigDecimal expectedTotal = initialTotal.add(netSuccessfulDelta);
        assertTrue(expectedTotal.compareTo(actualTotal) == 0,
                "Monetary conservation violated: expected " + expectedTotal + " got " + actualTotal);

        assertEquals(totalTransactions, bankTransactionRepository.count(), "bank_transactions row count mismatch");
        assertEquals(totalTransactions, transactionAuditRepository.count(), "transaction_audits row count mismatch");
        assertEquals(expectedFailures, failedTransactionRepository.count(), "failed_transactions row count mismatch");
    }

    private static double computeTps(long count, long elapsedMs) {
        if (elapsedMs <= 0) {
            return 0.0;
        }
        return BigDecimal.valueOf(count * 1000.0 / elapsedMs)
                .setScale(2, RoundingMode.HALF_UP)
                .doubleValue();
    }

    private static String buildContentionObservation(int workers, HikariSampler.Snapshot snap) {
        if (snap.peakAwaiting() > 0) {
            return "Connection pool pressure observed (peakAwaiting=" + snap.peakAwaiting()
                    + ", peakActive=" + snap.peakActive() + "/" + snap.maxPoolSize() + ")";
        }
        if (workers >= 10) {
            return "Row-lock serialization on 10 shared accounts dominates over HikariCP wait (peakActive="
                    + snap.peakActive() + "/" + snap.maxPoolSize() + ")";
        }
        return "Worker-bound concurrency; HikariCP headroom sufficient (peakActive="
                + snap.peakActive() + "/" + snap.maxPoolSize() + ")";
    }

    private void printSingleReport(BenchmarkMetrics m) {
        log.info("""
                
                ╔══════════════════════════════════════════════════════════════════╗
                  50,000-TXN BENCHMARK ({} Workers)
                ╠══════════════════════════════════════════════════════════════════╣
                  Total submitted        : {}
                  Accepted               : {}
                  Successful             : {}
                  Failed / biz-rejected  : {}
                  Thread-pool rejected   : {}
                  Elapsed time           : {} ms ({} s)
                  TPS (completed/sec)    : {}
                  TPS (successful/sec)   : {}
                  HikariCP (peak A/T/M)  : active={} total={} max={} awaiting={} endIdle={}
                  Contention / Notes     : {}
                ╚══════════════════════════════════════════════════════════════════╝
                """,
                m.workerCount(),
                m.totalSubmitted(),
                m.accepted(),
                m.successful(),
                m.failedOrBusinessRejected(),
                m.threadPoolRejected(),
                m.elapsedMs(), String.format("%.2f", m.elapsedSeconds()),
                String.format("%.2f", m.completedTps()),
                String.format("%.2f", m.successfulTps()),
                m.hikariPeakActive(), m.hikariPeakTotal(), m.hikariMaxPoolSize(),
                m.hikariPeakAwaiting(), m.hikariEndIdle(),
                m.contentionObservation()
        );
    }

    private Customer saveCustomer(String name) {
        Customer c = new Customer();
        c.setFullName(name);
        c.setEmail("b50k." + UUID.randomUUID().toString().substring(0, 8) + "@bench.com");
        c.setPhone("9000000000");
        return customerRepository.saveAndFlush(c);
    }

    private Account saveAccount(Customer customer, BigDecimal balance, AccountStatus status) {
        Long seq = accountRepository.getNextAccountNumberSequence();
        Account account = new Account();
        account.setAccountNumber("NG" + seq);
        account.setCustomer(customer);
        account.setAccountType(AccountType.SAVINGS);
        account.setBalance(balance);
        account.setStatus(status);
        return accountRepository.saveAndFlush(account);
    }

    /**
     * Periodically samples HikariPoolMXBean during benchmark execution so peak active
     * and awaiting connection counts are captured accurately rather than only post-run.
     */
    private static final class HikariSampler {
        record Snapshot(int peakActive, int peakTotal, int endIdle, int maxPoolSize, int peakAwaiting) {}

        private final DataSource dataSource;
        private final AtomicBoolean running = new AtomicBoolean(false);
        private final AtomicInteger peakActive = new AtomicInteger(0);
        private final AtomicInteger peakTotal = new AtomicInteger(0);
        private final AtomicInteger peakAwaiting = new AtomicInteger(0);
        private Thread samplerThread;

        HikariSampler(DataSource dataSource) {
            this.dataSource = dataSource;
        }

        void start() {
            if (!(dataSource instanceof HikariDataSource hikari) || hikari.getHikariPoolMXBean() == null) {
                return;
            }
            running.set(true);
            samplerThread = new Thread(() -> {
                HikariPoolMXBean mx = hikari.getHikariPoolMXBean();
                while (running.get()) {
                    peakActive.accumulateAndGet(mx.getActiveConnections(), Math::max);
                    peakTotal.accumulateAndGet(mx.getTotalConnections(), Math::max);
                    peakAwaiting.accumulateAndGet(mx.getThreadsAwaitingConnection(), Math::max);
                    try {
                        Thread.sleep(25);
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                }
            }, "hikari-sampler");
            samplerThread.setDaemon(true);
            samplerThread.start();
        }

        void stop() {
            running.set(false);
            if (samplerThread != null) {
                samplerThread.interrupt();
                try {
                    samplerThread.join(500);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
        }

        Snapshot snapshot() {
            if (dataSource instanceof HikariDataSource hikari && hikari.getHikariPoolMXBean() != null) {
                HikariPoolMXBean mx = hikari.getHikariPoolMXBean();
                return new Snapshot(
                        Math.max(peakActive.get(), mx.getActiveConnections()),
                        Math.max(peakTotal.get(), mx.getTotalConnections()),
                        mx.getIdleConnections(),
                        hikari.getMaximumPoolSize(),
                        Math.max(peakAwaiting.get(), mx.getThreadsAwaitingConnection())
                );
            }
            return new Snapshot(0, 0, 0, 0, 0);
        }
    }
}
