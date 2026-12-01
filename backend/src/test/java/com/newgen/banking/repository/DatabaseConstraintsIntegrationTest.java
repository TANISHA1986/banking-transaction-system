package com.newgen.banking.repository;

import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.AccountStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.BankTransaction;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.entity.FailedTransaction;
import com.newgen.banking.entity.TransactionAudit;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import jakarta.persistence.EntityManager;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Verifies PostgreSQL-enforced constraints (UNIQUE, FOREIGN KEY, CHECK, NOT NULL)
 * independently of service-layer validation against {@code banking_test_db}.
 *
 * <p><b>Why no class-level {@code @Transactional}:</b> In PostgreSQL, any SQL constraint
 * violation puts the active transaction into {@code 25P02 (current transaction is aborted)}
 * until rolled back. Running each intentionally failing statement in its own independent
 * {@code PROPAGATION_REQUIRES_NEW} transaction via {@link TransactionTemplate} isolates
 * rollbacks so subsequent assertions execute in clean transactions, and
 * {@link #cleanUp()} deletes all test rows in foreign-key order before and after each test.</p>
 */
@SpringBootTest
@ActiveProfiles("test")
class DatabaseConstraintsIntegrationTest {

    @Autowired private CustomerRepository customerRepository;
    @Autowired private AccountRepository accountRepository;
    @Autowired private BankTransactionRepository bankTransactionRepository;
    @Autowired private TransactionAuditRepository transactionAuditRepository;
    @Autowired private FailedTransactionRepository failedTransactionRepository;
    @Autowired private EntityManager entityManager;
    @Autowired private PlatformTransactionManager transactionManager;

    private TransactionTemplate requiresNewTx;

    @BeforeEach
    void setUp() {
        requiresNewTx = new TransactionTemplate(transactionManager);
        requiresNewTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        cleanUp();
    }

    @AfterEach
    void cleanUp() {
        if (requiresNewTx == null) {
            requiresNewTx = new TransactionTemplate(transactionManager);
            requiresNewTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        }
        requiresNewTx.executeWithoutResult(status -> {
            transactionAuditRepository.deleteAllInBatch();
            failedTransactionRepository.deleteAllInBatch();
            bankTransactionRepository.deleteAllInBatch();
            accountRepository.deleteAllInBatch();
            customerRepository.deleteAllInBatch();
        });
    }

    @Test
    void customers_ShouldEnforceCaseInsensitiveUniqueEmailIndex() {
        Customer first = saveCustomer("Case Test One", "casetest@example.com");

        ConstraintViolationException ex = assertThrowsNativeConstraint("23505",
                "INSERT INTO customers (full_name, email, phone) " +
                "VALUES ('Case Test Two', 'CASETEST@EXAMPLE.COM', '9876500001')");
        assertEquals("casetest@example.com", first.getEmail());
        assertEquals("23505", ex.getSQLState());
    }

    @Test
    void accounts_ShouldRejectInvalidTypeAndStatusCheckConstraints() {
        Customer customer = saveCustomer("Status Check", "statuscheck@example.com");

        assertThrowsNativeConstraint("23514",
                "INSERT INTO accounts (account_number, customer_id, account_type, balance, status) " +
                "VALUES ('NG9100000001', " + customer.getId() + ", 'INVALID_TYPE', 100.00, 'ACTIVE')");

        assertThrowsNativeConstraint("23514",
                "INSERT INTO accounts (account_number, customer_id, account_type, balance, status) " +
                "VALUES ('NG9100000002', " + customer.getId() + ", 'SAVINGS', 100.00, 'CLOSED')");

        assertThrowsNativeConstraint("23514",
                "INSERT INTO accounts (account_number, customer_id, account_type, balance, status) " +
                "VALUES ('NG9100000003', " + customer.getId() + ", 'SAVINGS', -0.01, 'ACTIVE')");
    }

    @Test
    void bankTransactions_ShouldEnforceUniqueIdPositiveAmountAndValidEnumsAndFks() {
        Customer c = saveCustomer("Txn Constraint User", "txnconstraint@example.com");
        Account a1 = saveAccount(c.getId(), new BigDecimal("1000.00"), AccountStatus.ACTIVE);

        inNewTransaction(() -> {
            BankTransaction first = new BankTransaction();
            first.setTransactionId("DB-CHK-DUP-1");
            first.setTransactionType(TransactionType.DEPOSIT);
            first.setAmount(new BigDecimal("100.00"));
            first.setDestinationAccount(entityManager.getReference(Account.class, a1.getId()));
            first.setStatus(TransactionStatus.SUCCESS);
            return bankTransactionRepository.saveAndFlush(first);
        });

        assertThrows(DataIntegrityViolationException.class, () -> inNewTransaction(() -> {
            BankTransaction dup = new BankTransaction();
            dup.setTransactionId("DB-CHK-DUP-1");
            dup.setTransactionType(TransactionType.DEPOSIT);
            dup.setAmount(new BigDecimal("50.00"));
            dup.setDestinationAccount(entityManager.getReference(Account.class, a1.getId()));
            dup.setStatus(TransactionStatus.SUCCESS);
            return bankTransactionRepository.saveAndFlush(dup);
        }));

        assertThrowsNativeConstraint("23514",
                "INSERT INTO bank_transactions (transaction_id, transaction_type, amount, destination_account_id, status) " +
                "VALUES ('DB-CHK-ZERO-AMT', 'DEPOSIT', 0.00, " + a1.getId() + ", 'SUCCESS')");

        assertThrowsNativeConstraint("23514",
                "INSERT INTO bank_transactions (transaction_id, transaction_type, amount, destination_account_id, status) " +
                "VALUES ('DB-CHK-STATUS', 'DEPOSIT', 10.00, " + a1.getId() + ", 'PENDING')");

        assertThrowsNativeConstraint("23514",
                "INSERT INTO bank_transactions (transaction_id, transaction_type, amount, destination_account_id, status) " +
                "VALUES ('DB-CHK-TYPE', 'LOAN', 10.00, " + a1.getId() + ", 'FAILED')");

        assertThrowsNativeConstraint("23503",
                "INSERT INTO bank_transactions (transaction_id, transaction_type, amount, source_account_id, status) " +
                "VALUES ('DB-CHK-FK', 'WITHDRAWAL', 10.00, 999999999, 'FAILED')");
    }

    @Test
    void bankTransactions_ShouldEnforceDistinctAccountsAndSuccessAccountNullability() {
        Customer c = saveCustomer("Transfer Rule User", "trfrule@example.com");
        Account a1 = saveAccount(c.getId(), new BigDecimal("1000.00"), AccountStatus.ACTIVE);

        assertThrowsNativeConstraint("23514",
                "INSERT INTO bank_transactions (transaction_id, transaction_type, amount, source_account_id, destination_account_id, status) " +
                "VALUES ('DB-CHK-SELF', 'TRANSFER', 25.00, " + a1.getId() + ", " + a1.getId() + ", 'SUCCESS')");

        assertThrowsNativeConstraint("23514",
                "INSERT INTO bank_transactions (transaction_id, transaction_type, amount, source_account_id, destination_account_id, status) " +
                "VALUES ('DB-CHK-SUCC-DEP', 'DEPOSIT', 25.00, NULL, NULL, 'SUCCESS')");
    }

    @Test
    void auditAndFailedTransactionTables_ShouldEnforceCheckAndUniqueConstraints() {
        Customer c = saveCustomer("Audit Constraint User", "auditcheck@example.com");
        Account a1 = saveAccount(c.getId(), new BigDecimal("100.00"), AccountStatus.ACTIVE);

        BankTransaction failedTx = inNewTransaction(() -> {
            BankTransaction tx = new BankTransaction();
            tx.setTransactionId("DB-CHK-AUDIT-1");
            tx.setTransactionType(TransactionType.WITHDRAWAL);
            tx.setAmount(new BigDecimal("500.00"));
            tx.setSourceAccount(entityManager.getReference(Account.class, a1.getId()));
            tx.setStatus(TransactionStatus.FAILED);
            tx.setFailureReason("Insufficient funds");
            return bankTransactionRepository.saveAndFlush(tx);
        });

        assertThrows(DataIntegrityViolationException.class, () -> inNewTransaction(() -> {
            TransactionAudit badAudit = new TransactionAudit();
            badAudit.setBankTransaction(entityManager.getReference(BankTransaction.class, failedTx.getId()));
            badAudit.setTransactionId("DB-CHK-AUDIT-1");
            badAudit.setThreadName("test-worker-1");
            badAudit.setDurationMs(-1L);
            badAudit.setEventStatus(TransactionStatus.FAILED);
            return transactionAuditRepository.saveAndFlush(badAudit);
        }));

        inNewTransaction(() -> {
            FailedTransaction f1 = new FailedTransaction();
            f1.setBankTransaction(entityManager.getReference(BankTransaction.class, failedTx.getId()));
            f1.setTransactionId("DB-CHK-AUDIT-1");
            f1.setErrorCategory("INSUFFICIENT_BALANCE");
            f1.setFailureReason("Insufficient funds");
            return failedTransactionRepository.saveAndFlush(f1);
        });

        assertThrows(DataIntegrityViolationException.class, () -> inNewTransaction(() -> {
            FailedTransaction f2 = new FailedTransaction();
            f2.setBankTransaction(entityManager.getReference(BankTransaction.class, failedTx.getId()));
            f2.setTransactionId("DB-CHK-AUDIT-1");
            f2.setErrorCategory("INSUFFICIENT_BALANCE");
            f2.setFailureReason("Duplicate failure row");
            return failedTransactionRepository.saveAndFlush(f2);
        }));
    }

    private ConstraintViolationException assertThrowsNativeConstraint(String expectedSqlState, String sql) {
        ConstraintViolationException ex = assertThrows(ConstraintViolationException.class,
                () -> requiresNewTx.executeWithoutResult(status -> {
                    entityManager.createNativeQuery(sql).executeUpdate();
                    entityManager.flush();
                }));
        assertEquals(expectedSqlState, ex.getSQLState());
        return ex;
    }

    private <T> T inNewTransaction(Supplier<T> action) {
        return requiresNewTx.execute(status -> action.get());
    }

    private Customer saveCustomer(String name, String email) {
        return inNewTransaction(() -> {
            Customer customer = new Customer();
            customer.setFullName(name);
            customer.setEmail(email);
            customer.setPhone("9876543210");
            return customerRepository.saveAndFlush(customer);
        });
    }

    private Account saveAccount(Long customerId, BigDecimal balance, AccountStatus status) {
        return inNewTransaction(() -> {
            Long seq = accountRepository.getNextAccountNumberSequence();
            Account account = new Account();
            account.setAccountNumber("NG" + seq);
            account.setCustomer(entityManager.getReference(Customer.class, customerId));
            account.setAccountType(AccountType.SAVINGS);
            account.setBalance(balance);
            account.setStatus(status);
            return accountRepository.saveAndFlush(account);
        });
    }
}
