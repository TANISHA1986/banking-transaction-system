package com.newgen.banking.service;

import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.BankTransactionRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.repository.FailedTransactionRepository;
import com.newgen.banking.repository.TransactionAuditRepository;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import javax.sql.DataSource;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Repeatable 50,000-transaction comparative benchmark suite against {@code banking_test_db}
 * covering exactly 1, 5, 10, and 20 worker configurations.
 *
 * <p>Delegates execution to {@link Benchmark50kHarness} so every worker configuration runs the
 * identical deterministic workload (50,000 submissions in controlled chunks of 250 against
 * ACTIVE, INACTIVE, FROZEN, and non-existent accounts), samples live HikariCP metrics during
 * execution, computes consistent {@code completedTps} and {@code successfulTps}, and enforces
 * exact account balances, monetary conservation, and audit/failure table counts.</p>
 */
@SpringBootTest
@ActiveProfiles("test")
@Tag("benchmark-50k")
@Tag("benchmark")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class StressBenchmark50kTest {

    private static final List<Benchmark50kHarness.BenchmarkMetrics> COLLECTED_METRICS =
            new CopyOnWriteArrayList<>();

    @Autowired private TransactionService transactionService;
    @Autowired private CustomerRepository customerRepository;
    @Autowired private AccountRepository accountRepository;
    @Autowired private BankTransactionRepository bankTransactionRepository;
    @Autowired private TransactionAuditRepository transactionAuditRepository;
    @Autowired private FailedTransactionRepository failedTransactionRepository;
    @Autowired private DataSource dataSource;

    @BeforeAll
    static void resetCollectedMetrics() {
        COLLECTED_METRICS.clear();
    }

    @BeforeEach
    @AfterEach
    void cleanUp() {
        transactionAuditRepository.deleteAllInBatch();
        failedTransactionRepository.deleteAllInBatch();
        bankTransactionRepository.deleteAllInBatch();
        accountRepository.deleteAllInBatch();
        customerRepository.deleteAllInBatch();
    }

    @Test
    @Order(1)
    void benchmark50k_1Worker() {
        COLLECTED_METRICS.add(createHarness().runWorkload(1));
    }

    @Test
    @Order(2)
    void benchmark50k_5Workers() {
        COLLECTED_METRICS.add(createHarness().runWorkload(5));
    }

    @Test
    @Order(3)
    void benchmark50k_10Workers() {
        COLLECTED_METRICS.add(createHarness().runWorkload(10));
    }

    @Test
    @Order(4)
    void benchmark50k_20Workers() {
        COLLECTED_METRICS.add(createHarness().runWorkload(20));
    }

    @AfterAll
    static void printSummaryIfCollected() {
        if (!COLLECTED_METRICS.isEmpty()) {
            Benchmark50kHarness.printComparisonTable(List.copyOf(COLLECTED_METRICS));
        }
    }

    private Benchmark50kHarness createHarness() {
        return new Benchmark50kHarness(
                transactionService,
                customerRepository,
                accountRepository,
                bankTransactionRepository,
                transactionAuditRepository,
                failedTransactionRepository,
                dataSource
        );
    }
}
