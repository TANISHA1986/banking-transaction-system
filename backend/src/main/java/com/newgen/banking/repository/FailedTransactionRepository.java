package com.newgen.banking.repository;

import com.newgen.banking.entity.FailedTransaction;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface FailedTransactionRepository
        extends JpaRepository<FailedTransaction, Long>, JpaSpecificationExecutor<FailedTransaction> {

    @Override
    @EntityGraph(attributePaths = {
            "bankTransaction",
            "bankTransaction.sourceAccount",
            "bankTransaction.destinationAccount"
    })
    Page<FailedTransaction> findAll(Specification<FailedTransaction> spec, Pageable pageable);

    Optional<FailedTransaction> findByTransactionId(String transactionId);

    List<FailedTransaction> findByBankTransactionIdIn(Collection<Long> bankTransactionIds);
}
