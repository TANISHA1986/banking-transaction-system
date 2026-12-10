package com.newgen.banking.controller;

import com.newgen.banking.dto.ReportDtos.CustomerHistoryRow;
import com.newgen.banking.dto.ReportDtos.DailyVolumeRow;
import com.newgen.banking.dto.ReportDtos.FailedByCategoryRow;
import com.newgen.banking.dto.ReportDtos.FailedByReasonRow;
import com.newgen.banking.dto.ReportDtos.FailedCategoryAnalyticsResponse;
import com.newgen.banking.dto.ReportDtos.HighActivityAccountRow;
import com.newgen.banking.dto.ReportDtos.TopAccountVolumeRow;
import com.newgen.banking.exception.GlobalExceptionHandler;
import com.newgen.banking.exception.ResourceNotFoundException;
import com.newgen.banking.service.ReportService;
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

@WebMvcTest(ReportController.class)
@Import(GlobalExceptionHandler.class)
class ReportControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ReportService reportService;

    @Test
    void getTopAccounts_ShouldReturnRows() throws Exception {
        when(reportService.getTopAccountsByVolume(5)).thenReturn(List.of(
                new TopAccountVolumeRow(1L, "NG1000000001", "SAVINGS", "ACTIVE", "Aarav Sharma",
                        new BigDecimal("15000.00"), 12L, new BigDecimal("72000.00"))
        ));

        mockMvc.perform(get("/api/reports/top-accounts").param("limit", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].accountNumber").value("NG1000000001"))
                .andExpect(jsonPath("$[0].totalTransactions").value(12));
    }

    @Test
    void getFailedByReason_ShouldReturnAggregatedReasons() throws Exception {
        when(reportService.getFailedTransactionsByReason()).thenReturn(List.of(
                new FailedByReasonRow("INSUFFICIENT_BALANCE", "Insufficient funds", "FAILED",
                        4L, new BigDecimal("22000.00"), new BigDecimal("80.00"),
                        LocalDateTime.of(2026, 12, 1, 8, 0),
                        LocalDateTime.of(2026, 12, 1, 9, 0))
        ));

        mockMvc.perform(get("/api/reports/failed-by-reason"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].errorCategory").value("INSUFFICIENT_BALANCE"))
                .andExpect(jsonPath("$[0].failureCount").value(4));
    }

    @Test
    void getFailedByCategory_ShouldReturnUniqueCategoriesAndTotalCount() throws Exception {
        when(reportService.getFailedTransactionsByCategory(null, null)).thenReturn(
                new FailedCategoryAnalyticsResponse(5L, List.of(
                        new FailedByCategoryRow("INSUFFICIENT_BALANCE", 3L,
                                new BigDecimal("15000.00"), new BigDecimal("60.00")),
                        new FailedByCategoryRow("ACCOUNT_NOT_FOUND", 2L,
                                new BigDecimal("4000.00"), new BigDecimal("40.00"))
                ))
        );

        mockMvc.perform(get("/api/reports/failed-by-category"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalFailedTransactions").value(5))
                .andExpect(jsonPath("$.categories[0].errorCategory").value("INSUFFICIENT_BALANCE"))
                .andExpect(jsonPath("$.categories[0].transactionCount").value(3));

        LocalDate from = LocalDate.of(2026, 12, 1);
        LocalDate to = LocalDate.of(2026, 12, 10);
        when(reportService.getFailedTransactionsByCategory(from, to))
                .thenReturn(new FailedCategoryAnalyticsResponse(0L, List.of()));
        mockMvc.perform(get("/api/reports/failed-by-category")
                        .param("fromDate", "2026-12-01")
                        .param("toDate", "2026-12-10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalFailedTransactions").value(0))
                .andExpect(jsonPath("$.categories.length()").value(0));
    }

    @Test
    void getDailyVolume_ShouldForwardOptionalDates() throws Exception {
        LocalDate date = LocalDate.of(2026, 12, 1);
        when(reportService.getDailyVolumeByType(date, date)).thenReturn(List.of(
                new DailyVolumeRow(date, "DEPOSIT", 6L, new BigDecimal("30000.00"),
                        new BigDecimal("5000.00"), new BigDecimal("1000.00"), new BigDecimal("10000.00"))
        ));

        mockMvc.perform(get("/api/reports/daily-volume")
                        .param("fromDate", "2026-12-01")
                        .param("toDate", "2026-12-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].transactionType").value("DEPOSIT"))
                .andExpect(jsonPath("$[0].transactionCount").value(6));
    }

    @Test
    void getHighActivityAccounts_ShouldReturnMatchingAccounts() throws Exception {
        when(reportService.getAccountsWithMoreThanNTransactions(10)).thenReturn(List.of(
                new HighActivityAccountRow(1L, "NG1000000001", "SAVINGS", "Aarav Sharma",
                        "aarav@example.com", new BigDecimal("15000.00"), 12L, new BigDecimal("72000.00"))
        ));

        mockMvc.perform(get("/api/reports/high-activity-accounts").param("minTxCount", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].transactionCount").value(12));
    }

    @Test
    void getCustomerHistory_ShouldReturnRowsAndHandleNotFound() throws Exception {
        when(reportService.getCustomerTransactionHistory(1L)).thenReturn(List.of(
                new CustomerHistoryRow(1L, "Aarav Sharma", "TXN-1", "DEPOSIT",
                        new BigDecimal("5000.00"), "SUCCESS", null, "NG1000000001",
                        "Initial deposit", null, null, "txn-worker-1", 10L,
                        LocalDateTime.of(2026, 12, 1, 9, 0))
        ));
        when(reportService.getCustomerTransactionHistory(999L))
                .thenThrow(new ResourceNotFoundException("Customer not found with ID: 999"));

        mockMvc.perform(get("/api/reports/customer-history/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].transactionId").value("TXN-1"));

        mockMvc.perform(get("/api/reports/customer-history/999"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }
}
