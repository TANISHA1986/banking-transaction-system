package com.newgen.banking.service;

import com.newgen.banking.dto.AccountRequest;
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
import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.BankTransaction;
import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.BankTransactionRepository;
import com.newgen.banking.repository.BankUserRepository;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Locale;

/**
 * Ownership-enforced self-service facade for {@code CUSTOMER} users.
 * Every operation binds strictly to the authenticated customer's linked {@code customerId}
 * and verifies resource ownership before delegating to core banking services.
 */
@Service
public class CustomerPortalService {

    private final BankUserRepository bankUserRepository;
    private final AccountRepository accountRepository;
    private final BankTransactionRepository bankTransactionRepository;
    private final CustomerService customerService;
    private final AccountService accountService;
    private final TransactionService transactionService;
    private final TransactionQueryService transactionQueryService;

    public CustomerPortalService(
            BankUserRepository bankUserRepository,
            AccountRepository accountRepository,
            BankTransactionRepository bankTransactionRepository,
            CustomerService customerService,
            AccountService accountService,
            TransactionService transactionService,
            TransactionQueryService transactionQueryService) {
        this.bankUserRepository = bankUserRepository;
        this.accountRepository = accountRepository;
        this.bankTransactionRepository = bankTransactionRepository;
        this.customerService = customerService;
        this.accountService = accountService;
        this.transactionService = transactionService;
        this.transactionQueryService = transactionQueryService;
    }

    @Transactional(readOnly = true)
    public CustomerResponse getProfile(Long customerId) {
        return customerService.getCustomerById(requireCustomerId(customerId));
    }

    @Transactional(rollbackFor = Exception.class)
    public CustomerResponse updateProfile(Long customerId, String username, CustomerRequest request) {
        Long ownedCustomerId = requireCustomerId(customerId);
        BankUser user = bankUserRepository.findByUsernameIgnoreCase(username)
                .orElseThrow(() -> new AccessDeniedException("Authenticated user not found"));

        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        if (!normalizedEmail.equalsIgnoreCase(user.getEmail())
                && bankUserRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new DuplicateResourceException("Email '" + normalizedEmail + "' is already registered");
        }

        CustomerResponse updated = customerService.updateCustomer(ownedCustomerId, request);
        user.setFullName(updated.fullName());
        user.setEmail(normalizedEmail);
        bankUserRepository.save(user);
        return updated;
    }

    @Transactional(readOnly = true)
    public List<AccountResponse> getOwnAccounts(Long customerId) {
        return accountService.getAccountsByCustomerId(requireCustomerId(customerId));
    }

    @Transactional(readOnly = true)
    public AccountResponse getOwnAccount(Long customerId, Long accountId) {
        Account account = requireOwnedAccount(accountId, customerId);
        return AccountResponse.from(account);
    }

    public AccountResponse openOwnAccount(Long customerId, CustomerOpenAccountRequest request) {
        requireCustomerId(customerId);
        throw new AccessDeniedException(
                "Direct bank account creation is disabled for customer accounts. Please submit an account opening request for administrator approval.");
    }

    @Transactional(readOnly = true)
    public PagedResponse<TransactionDetailResponse> getOwnTransactions(
            Long customerId,
            int page,
            int size,
            String sortBy,
            String sortDir,
            String search,
            TransactionType type,
            TransactionStatus status,
            Long accountId,
            LocalDate fromDate,
            LocalDate toDate) {
        Long ownedCustomerId = requireCustomerId(customerId);
        if (accountId != null) {
            requireOwnedAccount(accountId, ownedCustomerId);
        }
        return transactionQueryService.searchTransactions(
                page, size, sortBy, sortDir, search, type, status, accountId, ownedCustomerId, fromDate, toDate);
    }

    @Transactional(readOnly = true)
    public TransactionDetailResponse getOwnTransactionDetails(Long customerId, String transactionId) {
        Long ownedCustomerId = requireCustomerId(customerId);
        if (transactionId == null || transactionId.isBlank()) {
            throw new AccessDeniedException("Transaction ID is required");
        }
        BankTransaction tx = bankTransactionRepository
                .findWithAccountsAndCustomersByTransactionId(transactionId.trim())
                .orElseThrow(() -> new AccessDeniedException("You do not have access to this transaction"));

        boolean ownsSource = tx.getSourceAccount() != null
                && tx.getSourceAccount().getCustomer() != null
                && ownedCustomerId.equals(tx.getSourceAccount().getCustomer().getId());
        boolean ownsDestination = tx.getDestinationAccount() != null
                && tx.getDestinationAccount().getCustomer() != null
                && ownedCustomerId.equals(tx.getDestinationAccount().getCustomer().getId());

        if (!ownsSource && !ownsDestination) {
            throw new AccessDeniedException("You do not have access to this transaction");
        }
        return transactionQueryService.getTransactionDetails(tx.getTransactionId());
    }

    public TransactionResponse depositToOwnAccount(Long customerId, DepositRequest request) {
        requireOwnedAccount(request != null ? request.accountId() : null, customerId);
        return transactionService.deposit(request);
    }

    public TransactionResponse withdrawFromOwnAccount(Long customerId, WithdrawalRequest request) {
        requireOwnedAccount(request != null ? request.accountId() : null, customerId);
        return transactionService.withdraw(request);
    }

    public TransactionResponse transferFromOwnAccount(Long customerId, TransferRequest request) {
        requireOwnedAccount(request != null ? request.sourceAccountId() : null, customerId);
        return transactionService.transfer(request);
    }

    private Long requireCustomerId(Long customerId) {
        if (customerId == null || customerId <= 0) {
            throw new AccessDeniedException("Authenticated user is not linked to a customer profile");
        }
        return customerId;
    }

    private Account requireOwnedAccount(Long accountId, Long customerId) {
        Long ownedCustomerId = requireCustomerId(customerId);
        if (accountId == null || accountId <= 0) {
            throw new AccessDeniedException("Account ownership verification failed");
        }
        Account account = accountRepository.findWithCustomerById(accountId)
                .orElseThrow(() -> new AccessDeniedException("You do not have access to this account"));
        if (account.getCustomer() == null || !ownedCustomerId.equals(account.getCustomer().getId())) {
            throw new AccessDeniedException("You do not have access to this account");
        }
        return account;
    }
}
