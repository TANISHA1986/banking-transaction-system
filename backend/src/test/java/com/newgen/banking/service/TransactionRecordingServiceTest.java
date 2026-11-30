package com.newgen.banking.service;

import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.AccountStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.BankTransaction;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.entity.FailedTransaction;
import com.newgen.banking.entity.TransactionAudit;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.exception.DuplicateTransactionException;
import com.newgen.banking.repository.BankTransactionRepository;
import com.newgen.banking.repository.FailedTransactionRepository;
import com.newgen.banking.repository.TransactionAuditRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Method;
import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Unit tests for {@link TransactionRecordingService}.
 */
@ExtendWith(MockitoExtension.class)
class TransactionRecordingServiceTest {

    @Mock
    private BankTransactionRepository bankTransactionRepository;

    @Mock
    private TransactionAuditRepository transactionAuditRepository;

    @Mock
    private FailedTransactionRepository failedTransactionRepository;

    @InjectMocks
    private TransactionRecordingService recordingService;

    @Test
    @DisplayName("recordSuccess saves BankTransaction + TransactionAudit without FailedTransaction")
    void recordSuccess_ShouldPersistTransactionAndAudit() {
        Account source = buildAccount(1L, "NG1000000001");
        Account destination = buildAccount(2L, "NG1000000002");

        when(bankTransactionRepository.save(any(BankTransaction.class))).thenAnswer(invocation -> {
            BankTransaction tx = invocation.getArgument(0);
            tx.setId(50L);
            return tx;
        });

        long startNanos = System.nanoTime() - 2_000_000L;
        BankTransaction saved = recordingService.recordSuccess(
                "TXN-REC-OK",
                TransactionType.TRANSFER,
                new BigDecimal("250.00"),
                source,
                destination,
                "Rent transfer",
                startNanos,
                "Transferred 250.00"
        );

        assertEquals(50L, saved.getId());
        assertEquals("TXN-REC-OK", saved.getTransactionId());
        assertEquals(TransactionStatus.SUCCESS, saved.getStatus());
        assertNull(saved.getFailureReason());

        ArgumentCaptor<TransactionAudit> auditCaptor = ArgumentCaptor.forClass(TransactionAudit.class);
        verify(transactionAuditRepository).save(auditCaptor.capture());
        TransactionAudit audit = auditCaptor.getValue();
        assertEquals(saved, audit.getBankTransaction());
        assertEquals("TXN-REC-OK", audit.getTransactionId());
        assertEquals(TransactionStatus.SUCCESS, audit.getEventStatus());
        assertEquals(Thread.currentThread().getName(), audit.getThreadName());
        assertTrue(audit.getDurationMs() >= 0L);

        verify(failedTransactionRepository, never()).save(any());
    }

    @Test
    @DisplayName("recordFailure saves BankTransaction + TransactionAudit + FailedTransaction")
    void recordFailure_ShouldPersistTransactionAuditAndFailedRecord() {
        Account source = buildAccount(1L, "NG1000000001");

        when(bankTransactionRepository.save(any(BankTransaction.class))).thenAnswer(invocation -> {
            BankTransaction tx = invocation.getArgument(0);
            tx.setId(77L);
            return tx;
        });

        BankTransaction saved = recordingService.recordFailure(
                "TXN-REC-FAIL",
                TransactionType.WITHDRAWAL,
                new BigDecimal("999.00"),
                source,
                null,
                TransactionStatus.FAILED,
                "ATM withdrawal",
                "INSUFFICIENT_BALANCE",
                "Insufficient balance in account NG1000000001",
                System.nanoTime()
        );

        assertEquals(77L, saved.getId());
        assertEquals(TransactionStatus.FAILED, saved.getStatus());

        ArgumentCaptor<TransactionAudit> auditCaptor = ArgumentCaptor.forClass(TransactionAudit.class);
        verify(transactionAuditRepository).save(auditCaptor.capture());
        assertEquals(TransactionStatus.FAILED, auditCaptor.getValue().getEventStatus());

        ArgumentCaptor<FailedTransaction> failedCaptor = ArgumentCaptor.forClass(FailedTransaction.class);
        verify(failedTransactionRepository).save(failedCaptor.capture());
        FailedTransaction failed = failedCaptor.getValue();
        assertEquals(saved, failed.getBankTransaction());
        assertEquals("TXN-REC-FAIL", failed.getTransactionId());
        assertEquals("INSUFFICIENT_BALANCE", failed.getErrorCategory());
        assertEquals("Insufficient balance in account NG1000000001", failed.getFailureReason());
    }

    @Test
    @DisplayName("recordSuccess translates nested most-specific duplicate transaction_id violation into DuplicateTransactionException")
    void recordSuccess_ShouldThrowDuplicateTransactionException_WhenNestedUniqueConstraintViolated() {
        Account destination = buildAccount(2L, "NG1000000002");
        Throwable rootPgCause = new RuntimeException(
                "ERROR: duplicate key value violates unique constraint \"uk_bank_transactions_transaction_id\"");
        Throwable hibernateWrapper = new RuntimeException("ConstraintViolationException", rootPgCause);
        DataIntegrityViolationException dive = new DataIntegrityViolationException("could not execute statement", hibernateWrapper);

        when(bankTransactionRepository.save(any(BankTransaction.class))).thenThrow(dive);

        DuplicateTransactionException ex = assertThrows(
                DuplicateTransactionException.class,
                () -> recordingService.recordSuccess(
                        "TXN-DUP-99",
                        TransactionType.DEPOSIT,
                        new BigDecimal("100.00"),
                        null,
                        destination,
                        null,
                        System.nanoTime(),
                        "Deposit"
                )
        );

        assertTrue(ex.getMessage().contains("TXN-DUP-99"));
        verify(transactionAuditRepository, never()).save(any());
        verify(failedTransactionRepository, never()).save(any());
    }

    @Test
    @DisplayName("recordFailure translates duplicate transaction_id violation into DuplicateTransactionException without saving FailedTransaction")
    void recordFailure_ShouldThrowDuplicateTransactionException_WhenDuplicateConstraintViolated() {
        DataIntegrityViolationException dive = new DataIntegrityViolationException(
                "could not execute statement",
                new RuntimeException("Key (transaction_id)=(TXN-DUP-FAIL) already exists.")
        );
        when(bankTransactionRepository.save(any(BankTransaction.class))).thenThrow(dive);

        assertThrows(
                DuplicateTransactionException.class,
                () -> recordingService.recordFailure(
                        "TXN-DUP-FAIL",
                        TransactionType.WITHDRAWAL,
                        new BigDecimal("50.00"),
                        null,
                        null,
                        TransactionStatus.REJECTED,
                        null,
                        "ACCOUNT_NOT_FOUND",
                        "Account not found",
                        System.nanoTime()
                )
        );

        verify(transactionAuditRepository, never()).save(any());
        verify(failedTransactionRepository, never()).save(any());
    }

    @Test
    @DisplayName("Unrelated DataIntegrityViolationException is rethrown directly")
    void recordSuccess_ShouldRethrowDataIntegrityViolationException_WhenUnrelatedConstraintFails() {
        DataIntegrityViolationException fkViolation = new DataIntegrityViolationException(
                "could not execute statement",
                new RuntimeException("violates foreign key constraint \"fk_bank_transactions_dest_account\"")
        );
        when(bankTransactionRepository.save(any(BankTransaction.class))).thenThrow(fkViolation);

        assertThrows(
                DataIntegrityViolationException.class,
                () -> recordingService.recordSuccess(
                        "TXN-FK-ERR",
                        TransactionType.DEPOSIT,
                        new BigDecimal("100.00"),
                        null,
                        null,
                        null,
                        System.nanoTime(),
                        "Deposit"
                )
        );

        verify(transactionAuditRepository, never()).save(any());
    }

    @Test
    @DisplayName("Database access failures propagate so outer transaction rolls back")
    void recordSuccess_ShouldPropagateDatabaseFailure() {
        when(bankTransactionRepository.save(any(BankTransaction.class)))
                .thenThrow(new DataAccessResourceFailureException("PostgreSQL connection lost"));

        assertThrows(
                DataAccessResourceFailureException.class,
                () -> recordingService.recordSuccess(
                        "TXN-DB-DOWN",
                        TransactionType.DEPOSIT,
                        new BigDecimal("100.00"),
                        null,
                        buildAccount(1L, "NG1000000001"),
                        null,
                        System.nanoTime(),
                        "Deposit"
                )
        );

        verify(transactionAuditRepository, never()).save(any());
    }

    @Test
    @DisplayName("Transaction propagation contracts: REQUIRED for success, REQUIRES_NEW for failure")
    void transactionPropagationContracts_ShouldMatchDesign() throws NoSuchMethodException {
        Method recordSuccess = TransactionRecordingService.class.getMethod(
                "recordSuccess",
                String.class, TransactionType.class, BigDecimal.class,
                Account.class, Account.class, String.class, long.class, String.class
        );
        Method recordFailure = TransactionRecordingService.class.getMethod(
                "recordFailure",
                String.class, TransactionType.class, BigDecimal.class,
                Account.class, Account.class, TransactionStatus.class,
                String.class, String.class, String.class, long.class
        );

        Transactional successTx = recordSuccess.getAnnotation(Transactional.class);
        Transactional failureTx = recordFailure.getAnnotation(Transactional.class);

        assertNotNull(successTx);
        assertEquals(Propagation.REQUIRED, successTx.propagation());
        assertNotNull(failureTx);
        assertEquals(Propagation.REQUIRES_NEW, failureTx.propagation());
    }

    private static Account buildAccount(Long id, String accountNumber) {
        Customer customer = new Customer();
        customer.setId(1L);
        customer.setFullName("Test Customer");

        Account account = new Account();
        account.setId(id);
        account.setAccountNumber(accountNumber);
        account.setCustomer(customer);
        account.setAccountType(AccountType.SAVINGS);
        account.setBalance(new BigDecimal("1000.00"));
        account.setStatus(AccountStatus.ACTIVE);
        return account;
    }
}
