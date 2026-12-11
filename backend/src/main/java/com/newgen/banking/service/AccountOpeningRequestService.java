package com.newgen.banking.service;

import com.newgen.banking.dto.AccountOpeningRequestResponse;
import com.newgen.banking.dto.AccountRequest;
import com.newgen.banking.dto.AccountResponse;
import com.newgen.banking.dto.CustomerOpenAccountRequest;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.dto.RejectAccountRequestPayload;
import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.AccountOpeningRequest;
import com.newgen.banking.entity.AccountOpeningRequestStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.entity.NotificationStatus;
import com.newgen.banking.entity.UserRole;
import com.newgen.banking.exception.CustomerNotFoundException;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.exception.ResourceNotFoundException;
import com.newgen.banking.repository.AccountOpeningRequestRepository;
import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.BankUserRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.service.AccountOpeningEmailService.NotificationResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * Coordinates the Customer Account Opening Request and Administrator Approval workflow.
 * Guarantees atomic bank account creation on approval, pessimistic locking against duplicate
 * simultaneous approvals, strict customer ownership, and non-blocking SMTP notification delivery.
 */
@Service
public class AccountOpeningRequestService {

    private static final Logger log = LoggerFactory.getLogger(AccountOpeningRequestService.class);
    private static final int MAX_PAGE_SIZE = 100;

    private final AccountOpeningRequestRepository requestRepository;
    private final CustomerRepository customerRepository;
    private final AccountRepository accountRepository;
    private final BankUserRepository bankUserRepository;
    private final AccountService accountService;
    private final AccountOpeningEmailService emailService;
    private final TransactionTemplate transactionTemplate;

    public AccountOpeningRequestService(
            AccountOpeningRequestRepository requestRepository,
            CustomerRepository customerRepository,
            AccountRepository accountRepository,
            BankUserRepository bankUserRepository,
            AccountService accountService,
            AccountOpeningEmailService emailService,
            PlatformTransactionManager transactionManager) {
        this.requestRepository = requestRepository;
        this.customerRepository = customerRepository;
        this.accountRepository = accountRepository;
        this.bankUserRepository = bankUserRepository;
        this.accountService = accountService;
        this.emailService = emailService;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
    }

    @Transactional(rollbackFor = Exception.class)
    public AccountOpeningRequestResponse submitRequest(Long customerId, CustomerOpenAccountRequest payload) {
        if (customerId == null || customerId <= 0) {
            throw new AccessDeniedException("Authenticated user is not linked to a customer profile");
        }
        if (payload == null || payload.accountType() == null) {
            throw new IllegalArgumentException("Account type is required");
        }

        Customer customer = customerRepository.findById(customerId)
                .orElseThrow(() -> new CustomerNotFoundException("Customer not found with ID: " + customerId));

        if (requestRepository.existsByCustomerIdAndAccountTypeAndStatus(
                customerId, payload.accountType(), AccountOpeningRequestStatus.PENDING)) {
            throw new DuplicateResourceException(
                    "You already have a PENDING " + payload.accountType()
                            + " account opening request awaiting administrator approval");
        }

        BigDecimal initialBalance = normalizeInitialBalance(payload.initialBalance());
        String requestId = "REQ-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase();

        AccountOpeningRequest entity = new AccountOpeningRequest();
        entity.setRequestId(requestId);
        entity.setCustomer(customer);
        entity.setAccountType(payload.accountType());
        entity.setInitialBalance(initialBalance);
        entity.setStatus(AccountOpeningRequestStatus.PENDING);
        entity.setNotificationStatus(NotificationStatus.NOT_APPLICABLE);

        try {
            String prevTxId = MDC.get("txId");
            String prevOp = MDC.get("op");
            String prevAcct = MDC.get("acct");
            MDC.put("txId", requestId);
            MDC.put("op", "SUBMIT_ACCOUNT_REQUEST");
            MDC.put("acct", "CUST-" + customer.getId());
            try {
                AccountOpeningRequest saved = requestRepository.saveAndFlush(entity);
                log.info("op=SUBMIT_ACCOUNT_REQUEST requestId={} customerId={} accountType={} status=PENDING",
                        saved.getRequestId(), customer.getId(), saved.getAccountType());
                return AccountOpeningRequestResponse.from(saved);
            } finally {
                restoreMdc(prevTxId, prevOp, prevAcct);
            }
        } catch (DataIntegrityViolationException ex) {
            throw new DuplicateResourceException(
                    "You already have a PENDING " + payload.accountType()
                            + " account opening request awaiting administrator approval");
        }
    }

    @Transactional(readOnly = true)
    public List<AccountOpeningRequestResponse> getOwnRequests(Long customerId) {
        if (customerId == null || customerId <= 0) {
            throw new AccessDeniedException("Authenticated user is not linked to a customer profile");
        }
        return requestRepository.findByCustomerIdOrderByRequestedAtDesc(customerId).stream()
                .map(AccountOpeningRequestResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public AccountOpeningRequestResponse getOwnRequest(Long customerId, String requestId) {
        if (customerId == null || customerId <= 0) {
            throw new AccessDeniedException("Authenticated user is not linked to a customer profile");
        }
        if (requestId == null || requestId.isBlank()) {
            throw new IllegalArgumentException("Request ID is required");
        }
        AccountOpeningRequest req = requestRepository.findWithDetailsByRequestId(requestId.trim())
                .orElseThrow(() -> new AccessDeniedException("You do not have access to this account opening request"));

        if (req.getCustomer() == null || !customerId.equals(req.getCustomer().getId())) {
            throw new AccessDeniedException("You do not have access to this account opening request");
        }
        return AccountOpeningRequestResponse.from(req);
    }

    @Transactional(readOnly = true)
    public PagedResponse<AccountOpeningRequestResponse> getRequestsForAdmin(
            AccountOpeningRequestStatus status,
            int page,
            int size) {
        if (page < 0) {
            throw new IllegalArgumentException("Page index must be 0 or greater");
        }
        if (size < 1 || size > MAX_PAGE_SIZE) {
            throw new IllegalArgumentException("Page size must be between 1 and " + MAX_PAGE_SIZE);
        }
        Pageable pageable = PageRequest.of(page, size);
        Page<AccountOpeningRequest> resultPage = status != null
                ? requestRepository.findByStatusOrderByRequestedAtDesc(status, pageable)
                : requestRepository.findAllByOrderByRequestedAtDesc(pageable);
        return PagedResponse.from(resultPage.map(AccountOpeningRequestResponse::from));
    }

    public AccountOpeningRequestResponse approveRequest(Long id, String adminUsername) {
        validatePositiveId(id);

        AccountOpeningRequestResponse approvedSnapshot = transactionTemplate.execute(status -> {
            BankUser admin = requireAdminUser(adminUsername);
            AccountOpeningRequest req = requestRepository.findByIdForUpdate(id)
                    .orElseThrow(() -> new ResourceNotFoundException(
                            "Account opening request not found with ID: " + id));

            if (req.getStatus() != AccountOpeningRequestStatus.PENDING) {
                throw new DuplicateResourceException(
                        "Account opening request '" + req.getRequestId()
                                + "' has already been " + req.getStatus().name().toLowerCase());
            }

            Customer customer = req.getCustomer();
            AccountResponse createdAccount = accountService.createAccount(
                    new AccountRequest(customer.getId(), req.getAccountType(), req.getInitialBalance()));
            Account accountRef = accountRepository.getReferenceById(createdAccount.id());

            LocalDateTime reviewedAt = LocalDateTime.now();
            req.setStatus(AccountOpeningRequestStatus.APPROVED);
            req.setCreatedAccount(accountRef);
            req.setReviewedBy(admin);
            req.setReviewedAt(reviewedAt);
            req.setRejectionReason(null);
            req.setNotificationStatus(NotificationStatus.PENDING);
            req.setNotificationError(null);
            req.setNotificationSentAt(null);
            AccountOpeningRequest saved = requestRepository.saveAndFlush(req);

            log.info("op=APPROVE_ACCOUNT_REQUEST requestId={} customerId={} accountId={} accountNumber={} adminId={} status=APPROVED",
                    saved.getRequestId(), customer.getId(), createdAccount.id(), createdAccount.accountNumber(), admin.getId());

            return new AccountOpeningRequestResponse(
                    saved.getId(),
                    saved.getRequestId(),
                    customer.getId(),
                    customer.getFullName(),
                    customer.getEmail(),
                    saved.getAccountType(),
                    saved.getInitialBalance(),
                    saved.getStatus(),
                    null,
                    saved.getRequestedAt(),
                    reviewedAt,
                    admin.getId(),
                    admin.getUsername(),
                    createdAccount.id(),
                    createdAccount.accountNumber(),
                    NotificationStatus.PENDING,
                    null,
                    null
            );
        });

        NotificationResult outcome = emailService.sendApprovalEmail(
                approvedSnapshot.customerEmail(),
                approvedSnapshot.customerName(),
                approvedSnapshot.requestId(),
                approvedSnapshot.createdAccountNumber(),
                approvedSnapshot.accountType(),
                approvedSnapshot.reviewedAt()
        );

        return persistNotificationOutcome(approvedSnapshot.id(), outcome);
    }

    public AccountOpeningRequestResponse rejectRequest(
            Long id,
            RejectAccountRequestPayload payload,
            String adminUsername) {
        validatePositiveId(id);
        if (payload == null || payload.rejectionReason() == null || payload.rejectionReason().trim().isEmpty()) {
            throw new IllegalArgumentException("Rejection reason is required");
        }
        String trimmedReason = payload.rejectionReason().trim();

        AccountOpeningRequestResponse rejectedSnapshot = transactionTemplate.execute(status -> {
            BankUser admin = requireAdminUser(adminUsername);
            AccountOpeningRequest req = requestRepository.findByIdForUpdate(id)
                    .orElseThrow(() -> new ResourceNotFoundException(
                            "Account opening request not found with ID: " + id));

            if (req.getStatus() != AccountOpeningRequestStatus.PENDING) {
                throw new DuplicateResourceException(
                        "Account opening request '" + req.getRequestId()
                                + "' has already been " + req.getStatus().name().toLowerCase());
            }

            Customer customer = req.getCustomer();
            LocalDateTime reviewedAt = LocalDateTime.now();
            req.setStatus(AccountOpeningRequestStatus.REJECTED);
            req.setRejectionReason(trimmedReason);
            req.setCreatedAccount(null);
            req.setReviewedBy(admin);
            req.setReviewedAt(reviewedAt);
            req.setNotificationStatus(NotificationStatus.PENDING);
            req.setNotificationError(null);
            req.setNotificationSentAt(null);
            AccountOpeningRequest saved = requestRepository.saveAndFlush(req);

            log.info("op=REJECT_ACCOUNT_REQUEST requestId={} customerId={} adminId={} status=REJECTED",
                    saved.getRequestId(), customer.getId(), admin.getId());

            return AccountOpeningRequestResponse.from(saved);
        });

        NotificationResult outcome = emailService.sendRejectionEmail(
                rejectedSnapshot.customerEmail(),
                rejectedSnapshot.customerName(),
                rejectedSnapshot.requestId(),
                rejectedSnapshot.rejectionReason(),
                rejectedSnapshot.reviewedAt()
        );

        return persistNotificationOutcome(rejectedSnapshot.id(), outcome);
    }

    public AccountOpeningRequestResponse retryNotification(Long id, String adminUsername) {
        validatePositiveId(id);
        AccountOpeningRequestResponse snapshot = transactionTemplate.execute(status -> {
            requireAdminUser(adminUsername);
            AccountOpeningRequest req = requestRepository.findByIdForUpdate(id)
                    .orElseThrow(() -> new ResourceNotFoundException(
                            "Account opening request not found with ID: " + id));
            if (req.getStatus() == AccountOpeningRequestStatus.PENDING) {
                throw new IllegalArgumentException(
                        "Cannot send decision email while request is still PENDING");
            }
            if (req.getNotificationStatus() == NotificationStatus.SENT) {
                throw new DuplicateResourceException(
                        "Notification email has already been sent for request '" + req.getRequestId() + "'");
            }
            return AccountOpeningRequestResponse.from(req);
        });

        NotificationResult outcome;
        if (snapshot.status() == AccountOpeningRequestStatus.APPROVED) {
            outcome = emailService.sendApprovalEmail(
                    snapshot.customerEmail(),
                    snapshot.customerName(),
                    snapshot.requestId(),
                    snapshot.createdAccountNumber(),
                    snapshot.accountType(),
                    snapshot.reviewedAt()
            );
        } else {
            outcome = emailService.sendRejectionEmail(
                    snapshot.customerEmail(),
                    snapshot.customerName(),
                    snapshot.requestId(),
                    snapshot.rejectionReason(),
                    snapshot.reviewedAt()
            );
        }
        return persistNotificationOutcome(snapshot.id(), outcome);
    }

    private AccountOpeningRequestResponse persistNotificationOutcome(Long id, NotificationResult outcome) {
        return transactionTemplate.execute(status -> {
            AccountOpeningRequest req = requestRepository.findWithDetailsById(id)
                    .orElseThrow(() -> new ResourceNotFoundException(
                            "Account opening request not found with ID: " + id));
            req.setNotificationStatus(outcome.status());
            req.setNotificationError(outcome.errorSummary());
            req.setNotificationSentAt(outcome.sentAt());
            AccountOpeningRequest updated = requestRepository.saveAndFlush(req);
            return AccountOpeningRequestResponse.from(updated);
        });
    }

    private BankUser requireAdminUser(String adminUsername) {
        if (adminUsername == null || adminUsername.isBlank()) {
            throw new AccessDeniedException("Administrator identity is required");
        }
        BankUser admin = bankUserRepository.findByUsernameIgnoreCase(adminUsername.trim())
                .orElseThrow(() -> new AccessDeniedException("Administrator account not found"));
        if (admin.getRole() != UserRole.ADMIN || !admin.isEnabled()) {
            throw new AccessDeniedException("Only active ADMIN users may approve or reject requests");
        }
        return admin;
    }

    private static BigDecimal normalizeInitialBalance(BigDecimal initialBalance) {
        if (initialBalance == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        if (initialBalance.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("Initial balance cannot be negative");
        }
        return initialBalance.setScale(2, RoundingMode.HALF_UP);
    }

    private static void validatePositiveId(Long id) {
        if (id == null || id <= 0) {
            throw new IllegalArgumentException("Request ID must be a positive number");
        }
    }

    private static void restoreMdc(String prevTxId, String prevOp, String prevAcct) {
        restoreKey("txId", prevTxId);
        restoreKey("op", prevOp);
        restoreKey("acct", prevAcct);
    }

    private static void restoreKey(String key, String previousValue) {
        if (previousValue == null) {
            MDC.remove(key);
        } else {
            MDC.put(key, previousValue);
        }
    }
}
