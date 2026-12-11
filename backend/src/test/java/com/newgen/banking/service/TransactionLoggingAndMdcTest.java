package com.newgen.banking.service;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.newgen.banking.dto.BatchTransactionItem;
import com.newgen.banking.dto.BatchTransactionRequest;
import com.newgen.banking.dto.ChangePasswordRequest;
import com.newgen.banking.dto.CustomerSignupRequest;
import com.newgen.banking.dto.DepositRequest;
import com.newgen.banking.dto.WithdrawalRequest;
import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.AccountStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.BankTransaction;
import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.entity.UserRole;
import com.newgen.banking.exception.DuplicateTransactionException;
import com.newgen.banking.exception.InsufficientBalanceException;
import com.newgen.banking.executor.TransactionExecutorProperties;
import com.newgen.banking.executor.TransactionThreadPoolExecutor;
import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.BankTransactionRepository;
import com.newgen.banking.repository.BankUserRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.repository.FailedTransactionRepository;
import com.newgen.banking.repository.TransactionAuditRepository;
import com.newgen.banking.security.JwtService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * Verifies structured transaction lifecycle logs, worker MDC cleanup without leakage,
 * and sensitive-credential exclusion across auth and transaction logs.
 */
@ExtendWith(MockitoExtension.class)
class TransactionLoggingAndMdcTest {

    @Mock private AccountRepository accountRepository;
    @Mock private BankTransactionRepository bankTransactionRepository;
    @Mock private TransactionAuditRepository auditRepository;
    @Mock private FailedTransactionRepository failedRepository;
    @Mock private BankUserRepository bankUserRepository;
    @Mock private CustomerRepository customerRepository;
    @Mock private AuthenticationManager authenticationManager;
    @Mock private JwtService jwtService;
    @Mock private EmailVerificationService emailVerificationService;

    @Test
    void transactionLifecycle_ShouldEmitStructuredLogsAndRestoreMdcAfterSuccessAndFailure() {
        TransactionRecordingService recorder = new TransactionRecordingService(
                bankTransactionRepository, auditRepository, failedRepository);
        TransactionService service = new TransactionService(accountRepository, bankTransactionRepository, recorder);

        Logger txLogger = (Logger) LoggerFactory.getLogger(TransactionService.class);
        Logger recLogger = (Logger) LoggerFactory.getLogger(TransactionRecordingService.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        txLogger.addAppender(appender);
        recLogger.addAppender(appender);

        MDC.clear();
        try {
            Customer customer = new Customer();
            customer.setId(1L);
            Account account = new Account();
            account.setId(101L);
            account.setAccountNumber("NG1000000101");
            account.setCustomer(customer);
            account.setAccountType(AccountType.SAVINGS);
            account.setStatus(AccountStatus.ACTIVE);
            account.setBalance(new BigDecimal("1000.00"));

            when(bankTransactionRepository.existsByTransactionId("TXN-LOG-1")).thenReturn(false);
            when(bankTransactionRepository.existsByTransactionId("TXN-LOG-FAIL")).thenReturn(false);
            when(bankTransactionRepository.existsByTransactionId("TXN-LOG-DUP")).thenReturn(true);
            when(accountRepository.findByIdForUpdate(101L)).thenReturn(Optional.of(account));
            when(bankTransactionRepository.save(any(BankTransaction.class))).thenAnswer(inv -> {
                BankTransaction bt = inv.getArgument(0);
                bt.setId(1L);
                return bt;
            });

            // 1. Successful deposit
            service.deposit(new DepositRequest("TXN-LOG-1", 101L, new BigDecimal("500.00"), "Log check"));
            assertTrue(MDC.getCopyOfContextMap() == null || MDC.getCopyOfContextMap().isEmpty(),
                    "MDC must be clean after successful transaction");

            // 2. Insufficient balance rollback
            assertThrows(InsufficientBalanceException.class, () ->
                    service.withdraw(new WithdrawalRequest("TXN-LOG-FAIL", 101L, new BigDecimal("9000.00"), "Overdraw")));
            assertTrue(MDC.getCopyOfContextMap() == null || MDC.getCopyOfContextMap().isEmpty(),
                    "MDC must be clean after failed transaction rollback");

            // 3. Duplicate rejection
            assertThrows(DuplicateTransactionException.class, () ->
                    service.deposit(new DepositRequest("TXN-LOG-DUP", 101L, new BigDecimal("100.00"), "Dup")));
            assertTrue(MDC.getCopyOfContextMap() == null || MDC.getCopyOfContextMap().isEmpty(),
                    "MDC must be clean after duplicate rejection");

            List<ILoggingEvent> events = appender.list;
            assertTrue(events.stream().anyMatch(e ->
                    e.getLevel() == Level.INFO
                            && e.getFormattedMessage().contains("Transaction started")
                            && "TXN-LOG-1".equals(e.getMDCPropertyMap().get("txId"))
                            && "DEPOSIT".equals(e.getMDCPropertyMap().get("op"))));
            assertTrue(events.stream().anyMatch(e ->
                    e.getLevel() == Level.INFO
                            && e.getFormattedMessage().contains("Transaction completed successfully")
                            && e.getFormattedMessage().contains("NG1000000101")));
            assertTrue(events.stream().anyMatch(e ->
                    e.getLevel() == Level.WARN
                            && e.getFormattedMessage().contains("errorCategory=INSUFFICIENT_BALANCE")
                            && "TXN-LOG-FAIL".equals(e.getMDCPropertyMap().get("txId"))));
            assertTrue(events.stream().anyMatch(e ->
                    e.getLevel() == Level.WARN
                            && e.getFormattedMessage().contains("DUPLICATE_TRANSACTION")
                            && "TXN-LOG-DUP".equals(e.getMDCPropertyMap().get("txId"))));
        } finally {
            txLogger.detachAppender(appender);
            recLogger.detachAppender(appender);
            MDC.clear();
        }
    }

    @Test
    void batchWorkerExecution_ShouldIsolateAndClearMdcAcrossReusedWorkerThreads() throws Exception {
        TransactionExecutorProperties props = new TransactionExecutorProperties();
        props.setCorePoolSize(1);
        props.setMaxPoolSize(1);
        props.setQueueCapacity(10);
        props.setThreadNamePrefix("mdc-check-worker-");

        TransactionThreadPoolExecutor pool = new TransactionThreadPoolExecutor(props);
        pool.start();

        Logger recLogger = (Logger) LoggerFactory.getLogger(TransactionRecordingService.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        recLogger.addAppender(appender);

        try {
            TransactionRecordingService recorder = new TransactionRecordingService(
                    bankTransactionRepository, auditRepository, failedRepository);
            TransactionService txService = new TransactionService(accountRepository, bankTransactionRepository, recorder);
            BatchTransactionService batchService = new BatchTransactionService(txService, pool);

            Account account = new Account();
            account.setId(5L);
            account.setAccountNumber("NG1000000005");
            account.setStatus(AccountStatus.ACTIVE);
            account.setBalance(new BigDecimal("100.00"));

            when(bankTransactionRepository.existsByTransactionId(any())).thenReturn(false);
            when(accountRepository.findByIdForUpdate(5L)).thenReturn(Optional.of(account));
            when(bankTransactionRepository.save(any(BankTransaction.class))).thenAnswer(inv -> {
                BankTransaction bt = inv.getArgument(0);
                bt.setId(10L);
                return bt;
            });

            batchService.processBatch(new BatchTransactionRequest("BATCH-MDC-1", List.of(
                    new BatchTransactionItem("B-TX-1", TransactionType.DEPOSIT, null, 5L,
                            new BigDecimal("50.00"), "Item 1"),
                    new BatchTransactionItem("B-TX-2", TransactionType.WITHDRAWAL, 5L, null,
                            new BigDecimal("999.00"), "Item 2 fail")
            )));

            // Probe worker thread MDC after tasks finish
            Map<String, String> leftoverMdc = pool.submit(MDC::getCopyOfContextMap).get();
            assertTrue(leftoverMdc == null || leftoverMdc.isEmpty(),
                    "Pooled worker thread must have zero leftover MDC keys: " + leftoverMdc);

            assertTrue(appender.list.stream().anyMatch(e ->
                    "BATCH-MDC-1".equals(e.getMDCPropertyMap().get("batchId"))
                            && "B-TX-1".equals(e.getMDCPropertyMap().get("txId"))));
            assertTrue(appender.list.stream().anyMatch(e ->
                    "BATCH-MDC-1".equals(e.getMDCPropertyMap().get("batchId"))
                            && "B-TX-2".equals(e.getMDCPropertyMap().get("txId"))));
        } finally {
            recLogger.detachAppender(appender);
            pool.stop();
        }
    }

    @Test
    void authLogs_ShouldNeverContainPasswordsConfirmPasswordOrJwtTokens() {
        PasswordEncoder encoder = new BCryptPasswordEncoder();
        AuthService authService = new AuthService(
                authenticationManager, bankUserRepository, customerRepository, encoder, jwtService, emailVerificationService);

        Logger authLogger = (Logger) LoggerFactory.getLogger(AuthService.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        authLogger.addAppender(appender);

        try {
            when(bankUserRepository.existsByUsernameIgnoreCase("log.cust")).thenReturn(false);
            when(bankUserRepository.existsByEmailIgnoreCase("log.cust@example.com")).thenReturn(false);
            when(customerRepository.existsByEmailIgnoreCase("log.cust@example.com")).thenReturn(false);
            when(customerRepository.save(any(Customer.class))).thenAnswer(inv -> {
                Customer c = inv.getArgument(0);
                c.setId(33L);
                return c;
            });
            when(bankUserRepository.save(any(BankUser.class))).thenAnswer(inv -> {
                BankUser u = inv.getArgument(0);
                u.setId(44L);
                return u;
            });
            when(jwtService.generateToken(any(BankUser.class))).thenReturn("SECRET_JWT_TOKEN_VALUE_123");
            when(jwtService.extractExpiration("SECRET_JWT_TOKEN_VALUE_123")).thenReturn(Instant.now().plusSeconds(3600));

            authService.customerSignup(new CustomerSignupRequest(
                    "log.cust", "Log Customer", "log.cust@example.com", "9876543210",
                    "UltraSecretPass#99", "UltraSecretPass#99", "verify-tok-log"));

            BankUser user = new BankUser();
            user.setUsername("log.cust");
            user.setRole(UserRole.CUSTOMER);
            user.setPasswordHash(encoder.encode("UltraSecretPass#99"));
            when(bankUserRepository.findByUsernameIgnoreCase("log.cust")).thenReturn(Optional.of(user));

            authService.changePassword("log.cust",
                    new ChangePasswordRequest("UltraSecretPass#99", "BrandNewPass#77", "BrandNewPass#77"));

            String combinedLogs = appender.list.stream()
                    .map(ILoggingEvent::getFormattedMessage)
                    .reduce("", (a, b) -> a + "\n" + b);

            assertFalse(combinedLogs.contains("UltraSecretPass#99"));
            assertFalse(combinedLogs.contains("BrandNewPass#77"));
            assertFalse(combinedLogs.contains("SECRET_JWT_TOKEN_VALUE_123"));
            assertTrue(combinedLogs.contains("op=AUTH_CUSTOMER_SIGNUP"));
            assertTrue(combinedLogs.contains("op=AUTH_CHANGE_PASSWORD"));
            assertNull(MDC.get("op"));
        } finally {
            authLogger.detachAppender(appender);
            MDC.clear();
        }
    }
}
