package com.newgen.banking.service;

import com.newgen.banking.dto.AuditEventDto;
import com.newgen.banking.dto.FailedTransactionDetailResponse;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.dto.TransactionDetailResponse;
import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.BankTransaction;
import com.newgen.banking.entity.FailedTransaction;
import com.newgen.banking.entity.TransactionAudit;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.exception.InvalidTransactionException;
import com.newgen.banking.exception.ResourceNotFoundException;
import com.newgen.banking.exception.TransactionNotFoundException;
import com.newgen.banking.repository.BankTransactionRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.repository.FailedTransactionRepository;
import com.newgen.banking.repository.TransactionAuditRepository;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Read-only query service powering transaction exploration, audit inspection,
 * customer transaction history, and failed transaction investigation.
 */
@Service
public class TransactionQueryService {

    private static final int MAX_PAGE_SIZE = 100;
    private static final List<String> STANDARD_FAILURE_CATEGORIES = List.of(
            "INSUFFICIENT_BALANCE",
            "ACCOUNT_NOT_FOUND",
            "INACTIVE_ACCOUNT",
            "INVALID_TRANSACTION",
            "DUPLICATE_TRANSACTION"
    );
    private static final Set<String> ALLOWED_SORT_FIELDS =
            Set.of("id", "amount", "status", "transactionType", "createdAt");

    private final BankTransactionRepository bankTransactionRepository;
    private final TransactionAuditRepository transactionAuditRepository;
    private final FailedTransactionRepository failedTransactionRepository;
    private final CustomerRepository customerRepository;

    public TransactionQueryService(
            BankTransactionRepository bankTransactionRepository,
            TransactionAuditRepository transactionAuditRepository,
            FailedTransactionRepository failedTransactionRepository,
            CustomerRepository customerRepository) {
        this.bankTransactionRepository = bankTransactionRepository;
        this.transactionAuditRepository = transactionAuditRepository;
        this.failedTransactionRepository = failedTransactionRepository;
        this.customerRepository = customerRepository;
    }

    @Transactional(readOnly = true)
    public PagedResponse<TransactionDetailResponse> searchTransactions(
            int page,
            int size,
            String sortBy,
            String sortDir,
            String search,
            TransactionType type,
            TransactionStatus status,
            Long accountId,
            Long customerId,
            LocalDate fromDate,
            LocalDate toDate) {

        validatePagination(page, size, sortBy, ALLOWED_SORT_FIELDS);
        if (accountId != null && accountId <= 0) {
            throw new InvalidTransactionException("Account ID must be a positive number");
        }
        if (customerId != null && customerId <= 0) {
            throw new IllegalArgumentException("Customer ID must be a positive number");
        }
        if (fromDate != null && toDate != null && fromDate.isAfter(toDate)) {
            throw new InvalidTransactionException("'from' date must not be after 'to' date");
        }

        Sort.Direction direction = "asc".equalsIgnoreCase(sortDir)
                ? Sort.Direction.ASC
                : Sort.Direction.DESC;
        Pageable pageable = PageRequest.of(page, size,
                Sort.by(direction, sortBy).and(Sort.by(direction, "id")));

        Specification<BankTransaction> spec = buildTransactionSpec(
                search, type, status, accountId, customerId, fromDate, toDate);
        Page<BankTransaction> txPage = bankTransactionRepository.findAll(spec, pageable);
        List<BankTransaction> items = txPage.getContent();

        if (items.isEmpty()) {
            return PagedResponse.from(txPage.map(tx -> TransactionDetailResponse.from(tx, null, null, List.of())));
        }

        List<Long> txIds = items.stream().map(BankTransaction::getId).toList();
        Map<Long, AuditEventDto> latestAuditByTxId = loadLatestAuditMap(txIds);
        Map<Long, String> errorCategoryByTxId = loadErrorCategoryMap(txIds);

        Page<TransactionDetailResponse> mapped = txPage.map(tx -> TransactionDetailResponse.from(
                tx,
                errorCategoryByTxId.get(tx.getId()),
                latestAuditByTxId.get(tx.getId()),
                List.of()
        ));
        return PagedResponse.from(mapped);
    }

    @Transactional(readOnly = true)
    public TransactionDetailResponse getTransactionDetails(String transactionId) {
        if (transactionId == null || transactionId.isBlank()) {
            throw new InvalidTransactionException("Transaction ID is required");
        }
        String normalized = transactionId.trim();
        BankTransaction tx = bankTransactionRepository.findByTransactionId(normalized)
                .orElseThrow(() -> new TransactionNotFoundException(
                        "Transaction not found with ID: " + normalized));

        List<AuditEventDto> audits = transactionAuditRepository
                .findByTransactionIdOrderByEventTimestampAsc(normalized)
                .stream()
                .map(AuditEventDto::from)
                .toList();

        AuditEventDto latestAudit = audits.isEmpty() ? null : audits.get(audits.size() - 1);
        String errorCategory = failedTransactionRepository.findByTransactionId(normalized)
                .map(FailedTransaction::getErrorCategory)
                .orElse(null);

        return TransactionDetailResponse.from(tx, errorCategory, latestAudit, audits);
    }

    @Transactional(readOnly = true)
    public PagedResponse<TransactionDetailResponse> getTransactionsByCustomerId(
            Long customerId,
            int page,
            int size,
            String sortBy,
            String sortDir) {
        if (customerId == null || customerId <= 0) {
            throw new IllegalArgumentException("Customer ID must be a positive number");
        }
        if (!customerRepository.existsById(customerId)) {
            throw new ResourceNotFoundException("Customer not found with ID: " + customerId);
        }
        return searchTransactions(page, size, sortBy, sortDir, null, null, null, null, customerId, null, null);
    }

    @Transactional(readOnly = true)
    public PagedResponse<FailedTransactionDetailResponse> searchFailedTransactions(
            int page,
            int size,
            String sortDir,
            String errorCategory,
            String search,
            LocalDate fromDate,
            LocalDate toDate) {

        validatePagination(page, size, "failedAt", Set.of("failedAt"));
        if (fromDate != null && toDate != null && fromDate.isAfter(toDate)) {
            throw new InvalidTransactionException("'from' date must not be after 'to' date");
        }

        Sort.Direction direction = "asc".equalsIgnoreCase(sortDir)
                ? Sort.Direction.ASC
                : Sort.Direction.DESC;
        Pageable pageable = PageRequest.of(page, size,
                Sort.by(direction, "failedAt").and(Sort.by(direction, "id")));

        Specification<FailedTransaction> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            var btJoin = root.join("bankTransaction", JoinType.INNER);

            if (errorCategory != null && !errorCategory.isBlank()) {
                String normalizedCategory = errorCategory.trim().toUpperCase(Locale.ROOT);
                if ("OTHER".equals(normalizedCategory)) {
                    predicates.add(cb.or(
                            cb.isNull(root.get("errorCategory")),
                            cb.not(cb.upper(cb.trim(root.get("errorCategory"))).in(STANDARD_FAILURE_CATEGORIES))
                    ));
                } else {
                    predicates.add(cb.equal(
                            cb.upper(cb.trim(root.get("errorCategory"))),
                            normalizedCategory));
                }
            }
            if (search != null && !search.isBlank()) {
                String pattern = "%" + search.trim().toLowerCase(Locale.ROOT) + "%";
                var srcJoin = btJoin.join("sourceAccount", JoinType.LEFT);
                var dstJoin = btJoin.join("destinationAccount", JoinType.LEFT);
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("transactionId")), pattern),
                        cb.like(cb.lower(root.get("errorCategory")), pattern),
                        cb.like(cb.lower(root.get("failureReason")), pattern),
                        cb.like(cb.lower(srcJoin.get("accountNumber")), pattern),
                        cb.like(cb.lower(dstJoin.get("accountNumber")), pattern)
                ));
            }
            if (fromDate != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("failedAt"), fromDate.atStartOfDay()));
            }
            if (toDate != null) {
                predicates.add(cb.lessThan(root.get("failedAt"), toDate.plusDays(1).atStartOfDay()));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };

        Page<FailedTransaction> failedPage = failedTransactionRepository.findAll(spec, pageable);
        List<FailedTransaction> entries = failedPage.getContent();
        if (entries.isEmpty()) {
            return PagedResponse.from(failedPage.map(ft -> mapFailedDetail(ft, null)));
        }

        List<Long> bankTxIds = entries.stream()
                .map(ft -> ft.getBankTransaction().getId())
                .toList();
        Map<Long, AuditEventDto> latestAudits = loadLatestAuditMap(bankTxIds);

        return PagedResponse.from(failedPage.map(ft ->
                mapFailedDetail(ft, latestAudits.get(ft.getBankTransaction().getId()))));
    }

    private Specification<BankTransaction> buildTransactionSpec(
            String search,
            TransactionType type,
            TransactionStatus status,
            Long accountId,
            Long customerId,
            LocalDate fromDate,
            LocalDate toDate) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            var srcJoin = root.join("sourceAccount", JoinType.LEFT);
            var dstJoin = root.join("destinationAccount", JoinType.LEFT);

            if (type != null) {
                predicates.add(cb.equal(root.get("transactionType"), type));
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (accountId != null) {
                predicates.add(cb.or(
                        cb.equal(srcJoin.get("id"), accountId),
                        cb.equal(dstJoin.get("id"), accountId)
                ));
            }
            if (customerId != null) {
                var srcCustomer = srcJoin.join("customer", JoinType.LEFT);
                var dstCustomer = dstJoin.join("customer", JoinType.LEFT);
                predicates.add(cb.or(
                        cb.equal(srcCustomer.get("id"), customerId),
                        cb.equal(dstCustomer.get("id"), customerId)
                ));
            }
            if (search != null && !search.isBlank()) {
                String pattern = "%" + search.trim().toLowerCase(Locale.ROOT) + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("transactionId")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("description"), "")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("failureReason"), "")), pattern),
                        cb.like(cb.lower(cb.coalesce(srcJoin.get("accountNumber"), "")), pattern),
                        cb.like(cb.lower(cb.coalesce(dstJoin.get("accountNumber"), "")), pattern)
                ));
            }
            if (fromDate != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), fromDate.atStartOfDay()));
            }
            if (toDate != null) {
                predicates.add(cb.lessThan(root.get("createdAt"), toDate.plusDays(1).atStartOfDay()));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }

    private Map<Long, AuditEventDto> loadLatestAuditMap(List<Long> txIds) {
        Map<Long, AuditEventDto> map = new HashMap<>();
        List<TransactionAudit> audits =
                transactionAuditRepository.findByBankTransactionIdInOrderByEventTimestampDescIdDesc(txIds);
        for (TransactionAudit audit : audits) {
            Long bankTxId = audit.getBankTransaction().getId();
            map.putIfAbsent(bankTxId, AuditEventDto.from(audit));
        }
        return map;
    }

    private Map<Long, String> loadErrorCategoryMap(List<Long> txIds) {
        Map<Long, String> map = new HashMap<>();
        for (FailedTransaction ft : failedTransactionRepository.findByBankTransactionIdIn(txIds)) {
            map.put(ft.getBankTransaction().getId(), ft.getErrorCategory());
        }
        return map;
    }

    private static FailedTransactionDetailResponse mapFailedDetail(FailedTransaction ft, AuditEventDto latestAudit) {
        BankTransaction tx = ft.getBankTransaction();
        Account src = tx.getSourceAccount();
        Account dst = tx.getDestinationAccount();
        return new FailedTransactionDetailResponse(
                ft.getId(),
                ft.getTransactionId(),
                tx.getTransactionType(),
                tx.getAmount(),
                tx.getStatus(),
                src != null ? src.getId() : null,
                src != null ? src.getAccountNumber() : null,
                dst != null ? dst.getId() : null,
                dst != null ? dst.getAccountNumber() : null,
                ft.getErrorCategory(),
                ft.getFailureReason(),
                latestAudit != null ? latestAudit.threadName() : null,
                latestAudit != null ? latestAudit.durationMs() : null,
                ft.getFailedAt()
        );
    }

    private static void validatePagination(int page, int size, String sortBy, Set<String> allowedSort) {
        if (page < 0) {
            throw new IllegalArgumentException("Page index must be 0 or greater");
        }
        if (size < 1 || size > MAX_PAGE_SIZE) {
            throw new IllegalArgumentException("Page size must be between 1 and " + MAX_PAGE_SIZE);
        }
        if (!allowedSort.contains(sortBy)) {
            throw new IllegalArgumentException("Invalid sort field: " + sortBy);
        }
    }
}
