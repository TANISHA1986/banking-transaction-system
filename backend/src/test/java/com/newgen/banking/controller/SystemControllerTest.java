package com.newgen.banking.controller;

import com.newgen.banking.dto.SystemMetricsResponse;
import com.newgen.banking.dto.SystemMetricsResponse.HikariMetrics;
import com.newgen.banking.dto.SystemMetricsResponse.WorkerPoolMetrics;
import com.newgen.banking.exception.GlobalExceptionHandler;
import com.newgen.banking.service.SystemMetricsService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDateTime;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(SystemController.class)
@Import(GlobalExceptionHandler.class)
class SystemControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private SystemMetricsService systemMetricsService;

    @Test
    void getMetrics_ShouldReturnSanitizedPoolAndHikariTelemetry() throws Exception {
        SystemMetricsResponse metrics = new SystemMetricsResponse(
                "BankCore",
                "UP",
                LocalDateTime.of(2026, 12, 1, 10, 45),
                "23.0.2",
                new WorkerPoolMetrics(true, 8, 16, 8, 1, 0, 200, 200, 42L, 0L),
                new HikariMetrics("BankingHikariPool", 1, 9, 10, 0, 20)
        );
        when(systemMetricsService.getMetrics()).thenReturn(metrics);

        mockMvc.perform(get("/api/system/metrics"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.applicationName").value("BankCore"))
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.workerPool.corePoolSize").value(8))
                .andExpect(jsonPath("$.connectionPool.poolName").value("BankingHikariPool"));
    }
}
