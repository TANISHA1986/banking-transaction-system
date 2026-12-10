package com.newgen.banking.controller;

import com.newgen.banking.dto.DashboardSummaryResponse;
import com.newgen.banking.dto.DashboardSummaryResponse.DailyTrendPoint;
import com.newgen.banking.dto.DashboardSummaryResponse.FailedCategorySummaryItem;
import com.newgen.banking.dto.DashboardSummaryResponse.TypeDistributionItem;
import com.newgen.banking.exception.GlobalExceptionHandler;
import com.newgen.banking.service.DashboardService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(DashboardController.class)
@Import(GlobalExceptionHandler.class)
class DashboardControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private DashboardService dashboardService;

    @Test
    void getSummary_ShouldReturnAggregatedDashboardPayload() throws Exception {
        DashboardSummaryResponse response = new DashboardSummaryResponse(
                5, 7, 5, 1, 1, 20, 16, 3, 1,
                new BigDecimal("120000.00"),
                new BigDecimal("40000.00"),
                new BigDecimal("25000.00"),
                List.of(new DailyTrendPoint(LocalDate.of(2026, 12, 1), 20, 16, 4,
                        new BigDecimal("120000.00"), new BigDecimal("40000.00"), new BigDecimal("25000.00"))),
                List.of(new TypeDistributionItem("DEPOSIT", 10, new BigDecimal("120000.00"))),
                List.of(),
                List.of(),
                List.of(),
                List.of(new FailedCategorySummaryItem("INSUFFICIENT_BALANCE", 3L,
                        new BigDecimal("15000.00"), new BigDecimal("100.00"))),
                3L
        );
        when(dashboardService.getSummary(null, null)).thenReturn(response);

        mockMvc.perform(get("/api/dashboard/summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCustomers").value(5))
                .andExpect(jsonPath("$.totalAccounts").value(7))
                .andExpect(jsonPath("$.successfulTransactions").value(16))
                .andExpect(jsonPath("$.dailyTrends[0].totalCount").value(20));
    }

    @Test
    void getSummary_ShouldReturn400_WhenDateRangeInverted() throws Exception {
        LocalDate from = LocalDate.of(2026, 12, 10);
        LocalDate to = LocalDate.of(2026, 12, 1);
        when(dashboardService.getSummary(from, to))
                .thenThrow(new IllegalArgumentException("'from' date must not be after 'to' date"));

        mockMvc.perform(get("/api/dashboard/summary")
                        .param("fromDate", "2026-12-10")
                        .param("toDate", "2026-12-01"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }
}
