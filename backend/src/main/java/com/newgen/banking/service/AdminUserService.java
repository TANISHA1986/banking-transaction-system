package com.newgen.banking.service;

import com.newgen.banking.dto.CreateUserRequest;
import com.newgen.banking.dto.UserSummaryDto;
import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.entity.UserRole;
import com.newgen.banking.exception.CustomerNotFoundException;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.exception.InvalidTransactionException;
import com.newgen.banking.exception.ResourceNotFoundException;
import com.newgen.banking.repository.BankUserRepository;
import com.newgen.banking.repository.CustomerRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

/**
 * Administrative service allowing {@code ADMIN} users to create and manage {@code OPERATOR},
 * {@code CUSTOMER}, and {@code ADMIN} user accounts without exposing credential hashes.
 */
@Service
public class AdminUserService {

    private static final Logger log = LoggerFactory.getLogger(AdminUserService.class);

    private final BankUserRepository bankUserRepository;
    private final CustomerRepository customerRepository;
    private final PasswordEncoder passwordEncoder;

    public AdminUserService(
            BankUserRepository bankUserRepository,
            CustomerRepository customerRepository,
            PasswordEncoder passwordEncoder) {
        this.bankUserRepository = bankUserRepository;
        this.customerRepository = customerRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional(readOnly = true)
    public List<UserSummaryDto> listUsers() {
        return bankUserRepository.findAllByOrderByIdAsc()
                .stream()
                .map(UserSummaryDto::from)
                .toList();
    }

    @Transactional
    public UserSummaryDto createUser(CreateUserRequest request, String actorUsername) {
        if (request.confirmPassword() == null || !request.password().equals(request.confirmPassword())) {
            log.warn("op=ADMIN_CREATE_USER actor={} result=REJECTED reason=PASSWORD_MISMATCH",
                    actorUsername != null ? actorUsername : "system");
            throw new IllegalArgumentException("Passwords do not match.");
        }
        String normalizedUsername = request.username().trim().toLowerCase(Locale.ROOT);
        String normalizedFullName = request.fullName().trim();
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);

        if (bankUserRepository.existsByUsernameIgnoreCase(normalizedUsername)) {
            throw new DuplicateResourceException("Username '" + normalizedUsername + "' already exists");
        }
        if (bankUserRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new DuplicateResourceException("Email '" + normalizedEmail + "' is already registered");
        }

        Customer linkedCustomer = null;
        if (request.role() == UserRole.CUSTOMER) {
            if (request.customerId() == null || request.customerId() <= 0) {
                throw new InvalidTransactionException("Customer ID is required when creating a CUSTOMER user");
            }
            if (bankUserRepository.existsByCustomerId(request.customerId())) {
                throw new DuplicateResourceException(
                        "Customer ID " + request.customerId() + " already has linked portal credentials");
            }
            linkedCustomer = customerRepository.findById(request.customerId())
                    .orElseThrow(() -> new CustomerNotFoundException(
                            "Customer not found with ID: " + request.customerId()));
        } else if (request.customerId() != null) {
            throw new InvalidTransactionException(
                    "Customer ID can only be linked when role is CUSTOMER");
        }

        BankUser user = new BankUser();
        user.setUsername(normalizedUsername);
        user.setFullName(normalizedFullName);
        user.setEmail(normalizedEmail);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setRole(request.role());
        user.setCustomer(linkedCustomer);
        user.setEnabled(true);
        user.setEmailVerified(true);
        user.setTokenVersion(1L);

        BankUser saved = bankUserRepository.save(user);
        log.info("op=ADMIN_CREATE_USER actor={} targetUser={} role={} result=SUCCESS",
                actorUsername, saved.getUsername(), saved.getRole());
        return UserSummaryDto.from(saved);
    }

    @Transactional
    public UserSummaryDto updateUserStatus(Long id, boolean enabled, String actorUsername) {
        if (id == null || id <= 0) {
            throw new IllegalArgumentException("User ID must be a positive number");
        }
        BankUser user = bankUserRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with ID: " + id));

        if (!enabled && actorUsername != null && user.getUsername().equalsIgnoreCase(actorUsername.trim())) {
            throw new InvalidTransactionException("Administrators cannot disable their own active account");
        }

        user.setEnabled(enabled);
        if (!enabled) {
            user.setTokenVersion(user.getTokenVersion() + 1L);
        }

        BankUser saved = bankUserRepository.save(user);
        log.info("op=ADMIN_UPDATE_USER_STATUS actor={} targetUser={} enabled={} result=SUCCESS",
                actorUsername, saved.getUsername(), saved.isEnabled());
        return UserSummaryDto.from(saved);
    }
}
