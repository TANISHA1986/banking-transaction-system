package com.newgen.banking.controller;

import com.newgen.banking.dto.ReportDtos.CustomerHistoryRow;
import com.newgen.banking.dto.ReportDtos.DailyVolumeRow;
import com.newgen.banking.dto.ReportDtos.FailedByReasonRow;
import com.newgen.banking.dto.ReportDtos.FailedCategoryAnalyticsResponse;
import com.newgen.banking.dto.ReportDtos.HighActivityAccountRow;
import com.newgen.banking.dto.ReportDtos.TopAccountVolumeRow;
import com.newgen.banking.service.ReportService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * REST endpoints exposing the five assignment SQL analytical reports.
 */
@RestController
@RequestMapping("/api/reports")
public class ReportController {

    private final ReportService reportService;

    public ReportController(ReportService reportService) {
        this.reportService = reportService;
    }

    @GetMapping("/top-accounts")
    public ResponseEntity<List<TopAccountVolumeRow>> getTopAccountsByVolume(
            @RequestParam(defaultValue = "10") int limit) {
        return ResponseEntity.ok(reportService.getTopAccountsByVolume(limit));
    }

    @GetMapping("/failed-by-reason")
    public ResponseEntity<List<FailedByReasonRow>> getFailedTransactionsByReason() {
        return ResponseEntity.ok(reportService.getFailedTransactionsByReason());
    }

    @GetMapping("/failed-by-category")
    public ResponseEntity<FailedCategoryAnalyticsResponse> getFailedTransactionsByCategory(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate) {
        return ResponseEntity.ok(reportService.getFailedTransactionsByCategory(fromDate, toDate));
    }

    @GetMapping("/daily-volume")
    public ResponseEntity<List<DailyVolumeRow>> getDailyVolumeByType(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate) {
        return ResponseEntity.ok(reportService.getDailyVolumeByType(fromDate, toDate));
    }

    @GetMapping("/high-activity-accounts")
    public ResponseEntity<List<HighActivityAccountRow>> getHighActivityAccounts(
            @RequestParam(defaultValue = "10") Integer minTxCount) {
        if (minTxCount == null) {
            throw new IllegalArgumentException("Minimum successful transactions threshold is required");
        }
        return ResponseEntity.ok(reportService.getAccountsWithMoreThanNTransactions(minTxCount));
    }

    @GetMapping("/customer-history/{customerId}")
    public ResponseEntity<List<CustomerHistoryRow>> getCustomerHistory(
            @PathVariable Long customerId) {
        return ResponseEntity.ok(reportService.getCustomerTransactionHistory(customerId));
    }
}
