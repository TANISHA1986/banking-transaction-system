package com.newgen.banking.controller;

import com.newgen.banking.dto.AccountOpeningRequestResponse;
import com.newgen.banking.dto.AccountResponse;
import com.newgen.banking.dto.CustomerOpenAccountRequest;
import com.newgen.banking.dto.CustomerRequest;
import com.newgen.banking.dto.CustomerResponse;
import com.newgen.banking.dto.DepositRequest;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.dto.TransactionDetailResponse;
import com.newgen.banking.dto.TransactionResponse;
import com.newgen.banking.dto.TransferRequest;
import com.newgen.banking.dto.WithdrawalRequest;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.security.BankUserDetails;
import com.newgen.banking.service.AccountOpeningRequestService;
import com.newgen.banking.service.CustomerPortalService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * Authenticated customer self-service endpoints strictly isolated to the logged-in
 * customer's own profile, accounts, balances, and transaction history.
 */
@RestController
@RequestMapping("/api/customer")
@PreAuthorize("hasRole('CUSTOMER')")
public class CustomerPortalController {

    private final CustomerPortalService customerPortalService;
    private final AccountOpeningRequestService accountOpeningRequestService;

    public CustomerPortalController(
            CustomerPortalService customerPortalService,
            AccountOpeningRequestService accountOpeningRequestService) {
        this.customerPortalService = customerPortalService;
        this.accountOpeningRequestService = accountOpeningRequestService;
    }

    @GetMapping("/profile")
    public ResponseEntity<CustomerResponse> getProfile(Authentication authentication) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        return ResponseEntity.ok(customerPortalService.getProfile(principal.getCustomerId()));
    }

    @PutMapping("/profile")
    public ResponseEntity<CustomerResponse> updateProfile(
            Authentication authentication,
            @Valid @RequestBody CustomerRequest request) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        return ResponseEntity.ok(customerPortalService.updateProfile(
                principal.getCustomerId(), principal.getUsername(), request));
    }

    @GetMapping("/accounts")
    public ResponseEntity<List<AccountResponse>> getAccounts(Authentication authentication) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        return ResponseEntity.ok(customerPortalService.getOwnAccounts(principal.getCustomerId()));
    }

    @GetMapping("/accounts/{accountId}")
    public ResponseEntity<AccountResponse> getAccountById(
            Authentication authentication,
            @PathVariable Long accountId) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        return ResponseEntity.ok(customerPortalService.getOwnAccount(principal.getCustomerId(), accountId));
    }

    @PostMapping("/accounts")
    public ResponseEntity<AccountResponse> openAccount(
            Authentication authentication,
            @Valid @RequestBody CustomerOpenAccountRequest request) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        AccountResponse created = customerPortalService.openOwnAccount(principal.getCustomerId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PostMapping("/account-requests")
    public ResponseEntity<AccountOpeningRequestResponse> submitAccountOpeningRequest(
            Authentication authentication,
            @Valid @RequestBody CustomerOpenAccountRequest request) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        AccountOpeningRequestResponse created =
                accountOpeningRequestService.submitRequest(principal.getCustomerId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/account-requests")
    public ResponseEntity<List<AccountOpeningRequestResponse>> getOwnAccountOpeningRequests(
            Authentication authentication) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        return ResponseEntity.ok(accountOpeningRequestService.getOwnRequests(principal.getCustomerId()));
    }

    @GetMapping("/account-requests/{requestId}")
    public ResponseEntity<AccountOpeningRequestResponse> getOwnAccountOpeningRequest(
            Authentication authentication,
            @PathVariable String requestId) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        return ResponseEntity.ok(
                accountOpeningRequestService.getOwnRequest(principal.getCustomerId(), requestId));
    }

    @GetMapping("/transactions")
    public ResponseEntity<PagedResponse<TransactionDetailResponse>> getTransactions(
            Authentication authentication,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) TransactionType type,
            @RequestParam(required = false) TransactionStatus status,
            @RequestParam(required = false) Long accountId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        return ResponseEntity.ok(customerPortalService.getOwnTransactions(
                principal.getCustomerId(),
                page, size, sortBy, sortDir, search, type, status, accountId, fromDate, toDate));
    }

    @GetMapping("/transactions/{transactionId}")
    public ResponseEntity<TransactionDetailResponse> getTransactionDetails(
            Authentication authentication,
            @PathVariable String transactionId) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        return ResponseEntity.ok(customerPortalService.getOwnTransactionDetails(
                principal.getCustomerId(), transactionId));
    }

    @PostMapping("/transactions/deposit")
    public ResponseEntity<TransactionResponse> deposit(
            Authentication authentication,
            @Valid @RequestBody DepositRequest request) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        TransactionResponse response = customerPortalService.depositToOwnAccount(principal.getCustomerId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PostMapping("/transactions/withdraw")
    public ResponseEntity<TransactionResponse> withdraw(
            Authentication authentication,
            @Valid @RequestBody WithdrawalRequest request) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        TransactionResponse response = customerPortalService.withdrawFromOwnAccount(principal.getCustomerId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PostMapping("/transactions/transfer")
    public ResponseEntity<TransactionResponse> transfer(
            Authentication authentication,
            @Valid @RequestBody TransferRequest request) {
        BankUserDetails principal = requireCustomerPrincipal(authentication);
        TransactionResponse response = customerPortalService.transferFromOwnAccount(principal.getCustomerId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    private BankUserDetails requireCustomerPrincipal(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof BankUserDetails details)) {
            throw new AccessDeniedException("Customer session context is missing");
        }
        if (details.getCustomerId() == null) {
            throw new AccessDeniedException("Authenticated user is not linked to a customer profile");
        }
        return details;
    }
}
