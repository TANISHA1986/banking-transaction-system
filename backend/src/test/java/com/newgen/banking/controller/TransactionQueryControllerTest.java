package com.newgen.banking.controller;

import com.newgen.banking.dto.AuditEventDto;
import com.newgen.banking.dto.FailedTransactionDetailResponse;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.dto.TransactionDetailResponse;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.exception.GlobalExceptionHandler;
import com.newgen.banking.exception.ResourceNotFoundException;
import com.newgen.banking.exception.TransactionNotFoundException;
import com.newgen.banking.service.TransactionQueryService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(TransactionQueryController.class)
@Import(GlobalExceptionHandler.class)
class TransactionQueryControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private TransactionQueryService transactionQueryService;

    @Test
    void searchTransactions_ShouldReturnPagedDetails() throws Exception {
        TransactionDetailResponse item = new TransactionDetailResponse(
                1L, "TXN-101", TransactionType.DEPOSIT, new BigDecimal("2500.00"),
                null, null, 2L, "NG1000000002", TransactionStatus.SUCCESS,
                "Salary credit", null, null, 12L, "txn-worker-1",
                LocalDateTime.of(2026, 12, 1, 9, 30), List.of());

        PagedResponse<TransactionDetailResponse> page = new PagedResponse<>(
                List.of(item), 0, 20, 1, 1, true, true);

        when(transactionQueryService.searchTransactions(
                0, 20, "createdAt", "desc", "TXN-101", TransactionType.DEPOSIT,
                TransactionStatus.SUCCESS, 2L, null,
                LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 1)))
                .thenReturn(page);

        mockMvc.perform(get("/api/transactions")
                        .param("search", "TXN-101")
                        .param("type", "DEPOSIT")
                        .param("status", "SUCCESS")
                        .param("accountId", "2")
                        .param("fromDate", "2026-12-01")
                        .param("toDate", "2026-12-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].transactionId").value("TXN-101"))
                .andExpect(jsonPath("$.content[0].threadName").value("txn-worker-1"));
    }

    @Test
    void getTransactionDetails_ShouldReturnAudits() throws Exception {
        AuditEventDto audit = new AuditEventDto(
                10L, LocalDateTime.of(2026, 12, 1, 9, 35),
                "txn-worker-2", 9L, TransactionStatus.SUCCESS, "Completed");
        TransactionDetailResponse detail = new TransactionDetailResponse(
                10L, "TXN-202", TransactionType.TRANSFER, new BigDecimal("1000.00"),
                1L, "NG1000000001", 2L, "NG1000000002", TransactionStatus.SUCCESS,
                "Transfer", null, null, 9L, "txn-worker-2",
                LocalDateTime.of(2026, 12, 1, 9, 35), List.of(audit));

        when(transactionQueryService.getTransactionDetails("TXN-202")).thenReturn(detail);

        mockMvc.perform(get("/api/transactions/TXN-202/details"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactionId").value("TXN-202"))
                .andExpect(jsonPath("$.audits[0].eventStatus").value("SUCCESS"));
    }

    @Test
    void getTransactionDetails_ShouldReturn404_WhenMissing() throws Exception {
        when(transactionQueryService.getTransactionDetails("TXN-NOPE"))
                .thenThrow(new TransactionNotFoundException("Transaction not found with ID: TXN-NOPE"));

        mockMvc.perform(get("/api/transactions/TXN-NOPE/details"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void searchFailedTransactions_ShouldReturnPagedFailures() throws Exception {
        FailedTransactionDetailResponse failure = new FailedTransactionDetailResponse(
                5L, "TXN-F1", TransactionType.WITHDRAWAL, new BigDecimal("50000.00"),
                TransactionStatus.FAILED, 1L, "NG1000000001", null, null,
                "INSUFFICIENT_BALANCE", "Insufficient funds", "txn-worker-4", 8L,
                LocalDateTime.of(2026, 12, 1, 10, 0));

        when(transactionQueryService.searchFailedTransactions(0, 20, "desc", "INSUFFICIENT_BALANCE", null, null, null))
                .thenReturn(new PagedResponse<>(List.of(failure), 0, 20, 1, 1, true, true));

        mockMvc.perform(get("/api/transactions/failed")
                        .param("errorCategory", "INSUFFICIENT_BALANCE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].errorCategory").value("INSUFFICIENT_BALANCE"));
    }

    @Test
    void getTransactionsByCustomerId_ShouldReturn404_WhenCustomerMissing() throws Exception {
        when(transactionQueryService.getTransactionsByCustomerId(88L, 0, 20, "createdAt", "desc"))
                .thenThrow(new ResourceNotFoundException("Customer not found with ID: 88"));

        mockMvc.perform(get("/api/transactions/customer/88"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }
}
