package com.newgen.banking.service;

import com.newgen.banking.dto.AccountRequest;
import com.newgen.banking.dto.AccountResponse;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.AccountStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.exception.AccountNotFoundException;
import com.newgen.banking.exception.CustomerNotFoundException;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.CustomerRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Service layer for bank account creation and retrieval business rules.
 */
@Service
public class AccountService {

    private static final Logger log = LoggerFactory.getLogger(AccountService.class);
    private static final String ACCOUNT_NUMBER_PREFIX = "NG";
    private static final int MAX_SEQUENCE_ATTEMPTS = 5;
    private static final int MAX_PAGE_SIZE = 100;
    private static final Set<String> ALLOWED_SORT_FIELDS = Set.of(
            "id", "accountNumber", "accountType", "balance", "status", "createdAt", "updatedAt"
    );

    private final AccountRepository accountRepository;
    private final CustomerRepository customerRepository;

    public AccountService(AccountRepository accountRepository, CustomerRepository customerRepository) {
        this.accountRepository = accountRepository;
        this.customerRepository = customerRepository;
    }

    @Transactional
    public AccountResponse createAccount(AccountRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Account request must not be null");
        }
        validatePositiveId(request.customerId(), "Customer ID");
        if (request.accountType() == null) {
            throw new IllegalArgumentException("Account type is required");
        }

        Customer customer = customerRepository.findById(request.customerId())
                .orElseThrow(() -> new CustomerNotFoundException(
                        "Customer not found with ID: " + request.customerId()
                ));

        BigDecimal initialBalance = normalizeInitialBalance(request.initialBalance());
        String accountNumber = generateUniqueAccountNumber();

        Account account = new Account();
        account.setAccountNumber(accountNumber);
        account.setCustomer(customer);
        account.setAccountType(request.accountType());
        account.setBalance(initialBalance);
        account.setStatus(AccountStatus.ACTIVE);

        Account savedAccount = accountRepository.save(account);
        log.info("op=CREATE_ACCOUNT accountId={} accountNumber={} customerId={} accountType={} result=SUCCESS",
                savedAccount.getId(), savedAccount.getAccountNumber(), customer.getId(), savedAccount.getAccountType());
        return AccountResponse.from(savedAccount);
    }

    @Transactional
    public AccountResponse updateAccountStatus(Long id, AccountStatus newStatus) {
        validatePositiveId(id, "Account ID");
        if (newStatus == null) {
            throw new IllegalArgumentException("Account status is required");
        }
        Account account = accountRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AccountNotFoundException("Account not found with ID: " + id));
        account.setStatus(newStatus);
        Account saved = accountRepository.save(account);
        log.info("op=UPDATE_ACCOUNT_STATUS accountId={} accountNumber={} status={} result=SUCCESS",
                saved.getId(), saved.getAccountNumber(), saved.getStatus());
        return AccountResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public AccountResponse getAccountById(Long id) {
        validatePositiveId(id, "Account ID");
        log.debug("op=GET_ACCOUNT accountId={}", id);
        Account account = accountRepository.findWithCustomerById(id)
                .orElseThrow(() -> new AccountNotFoundException("Account not found with ID: " + id));
        return AccountResponse.from(account);
    }

    @Transactional(readOnly = true)
    public AccountResponse getAccountByAccountNumber(String accountNumber) {
        if (accountNumber == null || accountNumber.isBlank()) {
            throw new IllegalArgumentException("Account number is required");
        }
        String normalizedNumber = accountNumber.trim().toUpperCase(Locale.ROOT);
        Account account = accountRepository.findByAccountNumber(normalizedNumber)
                .orElseThrow(() -> new AccountNotFoundException(
                        "Account not found with account number: " + normalizedNumber
                ));
        return AccountResponse.from(account);
    }

    @Transactional(readOnly = true)
    public PagedResponse<AccountResponse> getAllAccounts(int page, int size, String sortBy, String sortDir) {
        Pageable pageable = buildPageable(page, size, sortBy, sortDir);
        Page<AccountResponse> accountPage = accountRepository.findAll(pageable)
                .map(AccountResponse::from);
        return PagedResponse.from(accountPage);
    }

    @Transactional(readOnly = true)
    public PagedResponse<AccountResponse> getAllAccounts(
            int page,
            int size,
            String sortBy,
            String sortDir,
            String search,
            AccountStatus status,
            AccountType accountType) {
        if ((search == null || search.isBlank()) && status == null && accountType == null) {
            return getAllAccounts(page, size, sortBy, sortDir);
        }
        Pageable pageable = buildPageable(page, size, sortBy, sortDir);
        Specification<Account> spec = (root, query, cb) -> {
            List<jakarta.persistence.criteria.Predicate> predicates = new ArrayList<>();
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (accountType != null) {
                predicates.add(cb.equal(root.get("accountType"), accountType));
            }
            if (search != null && !search.isBlank()) {
                String pattern = "%" + search.trim().toLowerCase(Locale.ROOT) + "%";
                var customerJoin = root.join("customer", jakarta.persistence.criteria.JoinType.INNER);
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("accountNumber")), pattern),
                        cb.like(cb.lower(customerJoin.get("fullName")), pattern)
                ));
            }
            return cb.and(predicates.toArray(jakarta.persistence.criteria.Predicate[]::new));
        };
        Page<AccountResponse> accountPage = accountRepository.findAll(spec, pageable)
                .map(AccountResponse::from);
        return PagedResponse.from(accountPage);
    }

    private Pageable buildPageable(int page, int size, String sortBy, String sortDir) {
        if (page < 0) {
            throw new IllegalArgumentException("Page index must be 0 or greater");
        }
        if (size < 1 || size > MAX_PAGE_SIZE) {
            throw new IllegalArgumentException("Page size must be between 1 and " + MAX_PAGE_SIZE);
        }
        if (!ALLOWED_SORT_FIELDS.contains(sortBy)) {
            throw new IllegalArgumentException("Invalid sort field: " + sortBy);
        }

        Sort.Direction direction = "desc".equalsIgnoreCase(sortDir)
                ? Sort.Direction.DESC
                : Sort.Direction.ASC;
        return PageRequest.of(page, size, Sort.by(direction, sortBy));
    }

    @Transactional(readOnly = true)
    public List<AccountResponse> getAccountsByCustomerId(Long customerId) {
        validatePositiveId(customerId, "Customer ID");
        if (!customerRepository.existsById(customerId)) {
            throw new CustomerNotFoundException("Customer not found with ID: " + customerId);
        }
        return accountRepository.findByCustomerIdOrderByIdAsc(customerId)
                .stream()
                .map(AccountResponse::from)
                .toList();
    }

    private BigDecimal normalizeInitialBalance(BigDecimal rawBalance) {
        if (rawBalance == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        if (rawBalance.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("Initial balance cannot be negative");
        }
        if (rawBalance.stripTrailingZeros().scale() > 2) {
            throw new IllegalArgumentException("Initial balance cannot have more than 2 decimal places");
        }
        return rawBalance.setScale(2, RoundingMode.HALF_UP);
    }

    private String generateUniqueAccountNumber() {
        for (int attempt = 0; attempt < MAX_SEQUENCE_ATTEMPTS; attempt++) {
            Long sequence = accountRepository.getNextAccountNumberSequence();
            if (sequence == null || sequence <= 0) {
                throw new IllegalStateException("Failed to generate account number sequence");
            }
            String candidate = ACCOUNT_NUMBER_PREFIX + sequence;
            if (!accountRepository.existsByAccountNumber(candidate)) {
                return candidate;
            }
        }
        throw new DuplicateResourceException("Unable to allocate a unique account number");
    }

    private void validatePositiveId(Long id, String label) {
        if (id == null || id <= 0) {
            throw new IllegalArgumentException(label + " must be a positive number");
        }
    }
}
