package com.newgen.banking.repository;

import com.newgen.banking.entity.AccountOpeningRequest;
import com.newgen.banking.entity.AccountOpeningRequestStatus;
import com.newgen.banking.entity.AccountType;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface AccountOpeningRequestRepository extends JpaRepository<AccountOpeningRequest, Long> {

    @EntityGraph(attributePaths = {"customer", "reviewedBy", "createdAccount"})
    List<AccountOpeningRequest> findByCustomerIdOrderByRequestedAtDesc(Long customerId);

    @EntityGraph(attributePaths = {"customer", "reviewedBy", "createdAccount"})
    Optional<AccountOpeningRequest> findWithDetailsByRequestId(String requestId);

    @EntityGraph(attributePaths = {"customer", "reviewedBy", "createdAccount"})
    Optional<AccountOpeningRequest> findWithDetailsById(Long id);

    @EntityGraph(attributePaths = {"customer", "reviewedBy", "createdAccount"})
    Page<AccountOpeningRequest> findByStatusOrderByRequestedAtDesc(
            AccountOpeningRequestStatus status,
            Pageable pageable
    );

    @EntityGraph(attributePaths = {"customer", "reviewedBy", "createdAccount"})
    Page<AccountOpeningRequest> findAllByOrderByRequestedAtDesc(Pageable pageable);

    boolean existsByCustomerIdAndAccountTypeAndStatus(
            Long customerId,
            AccountType accountType,
            AccountOpeningRequestStatus status
    );

    long countByStatus(AccountOpeningRequestStatus status);

    /**
     * Acquires a pessimistic PostgreSQL row lock ({@code SELECT ... FOR UPDATE}) on the request
     * row so concurrent admin approval/rejection clicks cannot both transition PENDING or create
     * duplicate bank accounts.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM AccountOpeningRequest r WHERE r.id = :id")
    Optional<AccountOpeningRequest> findByIdForUpdate(@Param("id") Long id);
}
