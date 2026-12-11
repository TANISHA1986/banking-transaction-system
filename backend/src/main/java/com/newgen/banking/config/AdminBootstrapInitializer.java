package com.newgen.banking.config;

import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.UserRole;
import com.newgen.banking.repository.BankUserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

/**
 * Bootstraps the initial ADMIN account strictly from environment variables when no ADMIN exists.
 * Never creates or falls back to hardcoded default credentials.
 */
@Component
public class AdminBootstrapInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminBootstrapInitializer.class);

    private final BankUserRepository bankUserRepository;
    private final PasswordEncoder passwordEncoder;
    private final SecurityProperties securityProperties;

    public AdminBootstrapInitializer(
            BankUserRepository bankUserRepository,
            PasswordEncoder passwordEncoder,
            SecurityProperties securityProperties) {
        this.bankUserRepository = bankUserRepository;
        this.passwordEncoder = passwordEncoder;
        this.securityProperties = securityProperties;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (bankUserRepository.existsByRole(UserRole.ADMIN)) {
            log.debug("op=BOOTSTRAP_ADMIN result=SKIPPED reason=ADMIN_ALREADY_EXISTS");
            return;
        }

        SecurityProperties.Bootstrap bootstrap = securityProperties.getBootstrap();
        String rawUsername = bootstrap.getAdminUsername();
        String rawPassword = bootstrap.getAdminPassword();
        String rawEmail = bootstrap.getAdminEmail();
        String rawFullName = bootstrap.getAdminFullName();

        if (rawUsername == null || rawUsername.isBlank() || rawPassword == null || rawPassword.isBlank()) {
            log.warn("op=BOOTSTRAP_ADMIN result=SKIPPED reason=ENV_CREDENTIALS_NOT_SET");
            return;
        }

        String normalizedUsername = rawUsername.trim().toLowerCase(Locale.ROOT);
        if (rawPassword.length() < 8) {
            throw new IllegalStateException("BANKCORE_ADMIN_PASSWORD must be at least 8 characters long");
        }
        if (bankUserRepository.existsByUsernameIgnoreCase(normalizedUsername)) {
            log.debug("op=BOOTSTRAP_ADMIN username={} result=SKIPPED reason=USERNAME_EXISTS", normalizedUsername);
            return;
        }

        String email = (rawEmail != null && !rawEmail.isBlank())
                ? rawEmail.trim().toLowerCase(Locale.ROOT)
                : normalizedUsername + "@bankcore.local";

        BankUser admin = new BankUser();
        admin.setUsername(normalizedUsername);
        admin.setFullName((rawFullName != null && !rawFullName.isBlank())
                ? rawFullName.trim()
                : "BankCore Administrator");
        admin.setEmail(email);
        admin.setPasswordHash(passwordEncoder.encode(rawPassword));
        admin.setRole(UserRole.ADMIN);
        admin.setEnabled(true);
        admin.setEmailVerified(true);
        admin.setTokenVersion(1L);

        bankUserRepository.save(admin);
        log.info("op=BOOTSTRAP_ADMIN username={} role=ADMIN result=CREATED", normalizedUsername);
    }
}
