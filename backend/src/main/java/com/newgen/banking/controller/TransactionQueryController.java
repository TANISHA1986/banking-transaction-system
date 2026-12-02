package com.newgen.banking.controller;

import com.newgen.banking.dto.FailedTransactionDetailResponse;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.dto.TransactionDetailResponse;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.service.TransactionQueryService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

/**
 * Read-only REST endpoints for transaction search, detailed audit inspection,
 * customer transaction feeds, and failed-transaction investigation.
 */
@RestController
@RequestMapping("/api/transactions")
public class TransactionQueryController {

    private final TransactionQueryService transactionQueryService;

    public TransactionQueryController(TransactionQueryService transactionQueryService) {
        this.transactionQueryService = transactionQueryService;
    }

    @GetMapping
    public ResponseEntity<PagedResponse<TransactionDetailResponse>> searchTransactions(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) TransactionType type,
            @RequestParam(required = false) TransactionStatus status,
            @RequestParam(required = false) Long accountId,
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate) {
        return ResponseEntity.ok(transactionQueryService.searchTransactions(
                page, size, sortBy, sortDir, search, type, status, accountId, customerId, fromDate, toDate));
    }

    @GetMapping("/failed")
    public ResponseEntity<PagedResponse<FailedTransactionDetailResponse>> searchFailedTransactions(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "desc") String sortDir,
            @RequestParam(required = false) String errorCategory,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate) {
        return ResponseEntity.ok(transactionQueryService.searchFailedTransactions(
                page, size, sortDir, errorCategory, search, fromDate, toDate));
    }

    @GetMapping("/{transactionId}/details")
    public ResponseEntity<TransactionDetailResponse> getTransactionDetails(
            @PathVariable String transactionId) {
        return ResponseEntity.ok(transactionQueryService.getTransactionDetails(transactionId));
    }

    @GetMapping("/customer/{customerId}")
    public ResponseEntity<PagedResponse<TransactionDetailResponse>> getTransactionsByCustomerId(
            @PathVariable Long customerId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir) {
        return ResponseEntity.ok(transactionQueryService.getTransactionsByCustomerId(
                customerId, page, size, sortBy, sortDir));
    }
}
