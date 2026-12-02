package com.newgen.banking.service;

import com.newgen.banking.dto.FailedTransactionDetailResponse;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.dto.TransactionDetailResponse;
import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.BankTransaction;
import com.newgen.banking.entity.FailedTransaction;
import com.newgen.banking.entity.TransactionAudit;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.exception.InvalidTransactionException;
import com.newgen.banking.exception.ResourceNotFoundException;
import com.newgen.banking.exception.TransactionNotFoundException;
import com.newgen.banking.repository.BankTransactionRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.repository.FailedTransactionRepository;
import com.newgen.banking.repository.TransactionAuditRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TransactionQueryServiceTest {

    @Mock
    private BankTransactionRepository bankTransactionRepository;

    @Mock
    private TransactionAuditRepository transactionAuditRepository;

    @Mock
    private FailedTransactionRepository failedTransactionRepository;

    @Mock
    private CustomerRepository customerRepository;

    @InjectMocks
    private TransactionQueryService transactionQueryService;

    @Test
    @SuppressWarnings("unchecked")
    void searchTransactions_ShouldEnrichWithLatestAuditAndFailureCategory() {
        BankTransaction tx = buildTransaction(10L, "TXN-100", TransactionType.WITHDRAWAL, TransactionStatus.FAILED);
        TransactionAudit audit = new TransactionAudit();
        audit.setId(1L);
        audit.setBankTransaction(tx);
        audit.setTransactionId("TXN-100");
        audit.setEventStatus(TransactionStatus.FAILED);
        audit.setEventDetails("Insufficient funds");
        audit.setThreadName("txn-worker-3");
        audit.setDurationMs(14L);
        audit.setEventTimestamp(LocalDateTime.of(2026, 12, 1, 9, 0));

        FailedTransaction failed = new FailedTransaction();
        failed.setId(7L);
        failed.setBankTransaction(tx);
        failed.setTransactionId("TXN-100");
        failed.setErrorCategory("INSUFFICIENT_BALANCE");
        failed.setFailureReason("Insufficient balance");

        when(bankTransactionRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(tx)));
        when(transactionAuditRepository.findByBankTransactionIdInOrderByEventTimestampDescIdDesc(anyList()))
                .thenReturn(List.of(audit));
        when(failedTransactionRepository.findByBankTransactionIdIn(anyList()))
                .thenReturn(List.of(failed));

        PagedResponse<TransactionDetailResponse> page = transactionQueryService.searchTransactions(
                0, 20, "createdAt", "desc", null, null, null, null, null, null, null);

        assertEquals(1, page.content().size());
        TransactionDetailResponse item = page.content().get(0);
        assertEquals("TXN-100", item.transactionId());
        assertEquals("INSUFFICIENT_BALANCE", item.errorCategory());
        assertEquals("txn-worker-3", item.threadName());
        assertEquals(14L, item.durationMs());
    }

    @Test
    void searchTransactions_ShouldRejectInvertedDateRange() {
        assertThrows(InvalidTransactionException.class, () ->
                transactionQueryService.searchTransactions(
                        0, 20, "createdAt", "desc", null, null, null, null, null,
                        LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 1)));
    }

    @Test
    void getTransactionDetails_ShouldThrowNotFound_WhenMissing() {
        when(bankTransactionRepository.findByTransactionId("TXN-MISSING")).thenReturn(Optional.empty());

        assertThrows(TransactionNotFoundException.class, () ->
                transactionQueryService.getTransactionDetails("TXN-MISSING"));
    }

    @Test
    void getTransactionsByCustomerId_ShouldThrowNotFound_WhenCustomerMissing() {
        when(customerRepository.existsById(77L)).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () ->
                transactionQueryService.getTransactionsByCustomerId(77L, 0, 20, "createdAt", "desc"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void searchFailedTransactions_ShouldReturnMappedFailureDetails() {
        BankTransaction tx = buildTransaction(15L, "TXN-FAIL-1", TransactionType.TRANSFER, TransactionStatus.FAILED);
        FailedTransaction ft = new FailedTransaction();
        ft.setId(9L);
        ft.setBankTransaction(tx);
        ft.setTransactionId("TXN-FAIL-1");
        ft.setErrorCategory("INACTIVE_ACCOUNT");
        ft.setFailureReason("Account is frozen");
        ft.setFailedAt(LocalDateTime.of(2026, 12, 1, 9, 5));

        when(failedTransactionRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(ft)));
        when(transactionAuditRepository.findByBankTransactionIdInOrderByEventTimestampDescIdDesc(anyList()))
                .thenReturn(List.of());

        PagedResponse<FailedTransactionDetailResponse> page = transactionQueryService.searchFailedTransactions(
                0, 20, "desc", "INACTIVE_ACCOUNT", null, null, null);

        assertEquals(1, page.content().size());
        assertEquals("INACTIVE_ACCOUNT", page.content().get(0).errorCategory());
        assertEquals("TXN-FAIL-1", page.content().get(0).transactionId());
    }

    private BankTransaction buildTransaction(
            Long id, String txnId, TransactionType type, TransactionStatus status) {
        Account src = new Account();
        src.setId(1L);
        src.setAccountNumber("NG1000000001");

        BankTransaction tx = new BankTransaction();
        tx.setId(id);
        tx.setTransactionId(txnId);
        tx.setTransactionType(type);
        tx.setStatus(status);
        tx.setAmount(new BigDecimal("500.00"));
        tx.setSourceAccount(src);
        tx.setCreatedAt(LocalDateTime.of(2026, 12, 1, 9, 0));
        return tx;
    }
}
