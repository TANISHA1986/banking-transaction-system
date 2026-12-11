package com.newgen.banking.repository;

import com.newgen.banking.entity.EmailVerification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface EmailVerificationRepository extends JpaRepository<EmailVerification, Long> {

    Optional<EmailVerification> findByEmailIgnoreCase(String email);

    Optional<EmailVerification> findByVerificationToken(String verificationToken);
}
