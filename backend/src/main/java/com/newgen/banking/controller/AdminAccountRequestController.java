package com.newgen.banking.controller;

import com.newgen.banking.dto.AccountOpeningRequestResponse;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.dto.RejectAccountRequestPayload;
import com.newgen.banking.entity.AccountOpeningRequestStatus;
import com.newgen.banking.service.AccountOpeningRequestService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Administrator-only endpoints for reviewing, approving, rejecting, and retrying email
 * notifications on customer bank account opening requests.
 */
@RestController
@RequestMapping("/api/admin/account-requests")
@PreAuthorize("hasRole('ADMIN')")
public class AdminAccountRequestController {

    private final AccountOpeningRequestService accountOpeningRequestService;

    public AdminAccountRequestController(AccountOpeningRequestService accountOpeningRequestService) {
        this.accountOpeningRequestService = accountOpeningRequestService;
    }

    @GetMapping
    public ResponseEntity<PagedResponse<AccountOpeningRequestResponse>> getAccountRequests(
            @RequestParam(required = false) AccountOpeningRequestStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(accountOpeningRequestService.getRequestsForAdmin(status, page, size));
    }

    @PostMapping("/{id}/approve")
    public ResponseEntity<AccountOpeningRequestResponse> approveRequest(
            Authentication authentication,
            @PathVariable Long id) {
        return ResponseEntity.ok(accountOpeningRequestService.approveRequest(id, authentication.getName()));
    }

    @PostMapping("/{id}/reject")
    public ResponseEntity<AccountOpeningRequestResponse> rejectRequest(
            Authentication authentication,
            @PathVariable Long id,
            @Valid @RequestBody RejectAccountRequestPayload payload) {
        return ResponseEntity.ok(accountOpeningRequestService.rejectRequest(id, payload, authentication.getName()));
    }

    @PostMapping("/{id}/retry-notification")
    public ResponseEntity<AccountOpeningRequestResponse> retryNotification(
            Authentication authentication,
            @PathVariable Long id) {
        return ResponseEntity.ok(accountOpeningRequestService.retryNotification(id, authentication.getName()));
    }
}
