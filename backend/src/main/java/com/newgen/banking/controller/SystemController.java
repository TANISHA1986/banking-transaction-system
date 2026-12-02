package com.newgen.banking.controller;

import com.newgen.banking.dto.SystemMetricsResponse;
import com.newgen.banking.service.SystemMetricsService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST endpoint providing sanitized worker thread pool and HikariCP metrics.
 */
@RestController
@RequestMapping("/api/system")
@PreAuthorize("hasRole('ADMIN')")
public class SystemController {

    private final SystemMetricsService systemMetricsService;

    public SystemController(SystemMetricsService systemMetricsService) {
        this.systemMetricsService = systemMetricsService;
    }

    @GetMapping("/metrics")
    public ResponseEntity<SystemMetricsResponse> getMetrics() {
        return ResponseEntity.ok(systemMetricsService.getMetrics());
    }
}
