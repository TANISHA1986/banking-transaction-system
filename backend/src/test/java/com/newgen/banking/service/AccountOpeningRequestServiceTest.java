package com.newgen.banking.service;

import com.newgen.banking.config.MailProperties;
import com.newgen.banking.dto.AccountOpeningRequestResponse;
import com.newgen.banking.dto.AccountRequest;
import com.newgen.banking.dto.AccountResponse;
import com.newgen.banking.dto.CustomerOpenAccountRequest;
import com.newgen.banking.dto.RejectAccountRequestPayload;
import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.AccountOpeningRequest;
import com.newgen.banking.entity.AccountOpeningRequestStatus;
import com.newgen.banking.entity.AccountStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.entity.NotificationStatus;
import com.newgen.banking.entity.UserRole;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.repository.AccountOpeningRequestRepository;
import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.BankUserRepository;
import com.newgen.banking.repository.CustomerRepository;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.PlatformTransactionManager;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AccountOpeningRequestServiceTest {

    @Mock private AccountOpeningRequestRepository requestRepository;
    @Mock private CustomerRepository customerRepository;
    @Mock private AccountRepository accountRepository;
    @Mock private BankUserRepository bankUserRepository;
    @Mock private AccountService accountService;
    @Mock private JavaMailSender javaMailSender;

    private AccountOpeningRequestService service;

    @BeforeEach
    void setUp() {
        @SuppressWarnings("unchecked")
        ObjectProvider<JavaMailSender> mailProvider = mock(ObjectProvider.class);
        lenient().when(mailProvider.getIfAvailable()).thenReturn(javaMailSender);
        lenient().when(javaMailSender.createMimeMessage())
                .thenAnswer(inv -> new MimeMessage((Session) null));

        MailProperties mailProperties = new MailProperties();
        mailProperties.setEnabled(true);
        mailProperties.setFrom("noreply@bankcore.local");

        AccountOpeningEmailService emailService =
                new AccountOpeningEmailService(mailProvider, mailProperties, "noreply@bankcore.local");

        PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
        service = new AccountOpeningRequestService(
                requestRepository,
                customerRepository,
                accountRepository,
                bankUserRepository,
                accountService,
                emailService,
                txManager
        );
    }

    @Test
    void submitRequest_ShouldPersistPendingWithoutCreatingAccountAndPreventDuplicatePending() {
        Customer customer = buildCustomer(15L, "Aarav Sharma", "aarav@example.com");
        when(customerRepository.findById(15L)).thenReturn(Optional.of(customer));
        when(requestRepository.existsByCustomerIdAndAccountTypeAndStatus(
                15L, AccountType.SAVINGS, AccountOpeningRequestStatus.PENDING)).thenReturn(false);
        when(requestRepository.saveAndFlush(any(AccountOpeningRequest.class))).thenAnswer(inv -> {
            AccountOpeningRequest req = inv.getArgument(0);
            req.setId(50L);
            req.setRequestedAt(LocalDateTime.now());
            return req;
        });

        AccountOpeningRequestResponse created = service.submitRequest(
                15L, new CustomerOpenAccountRequest(AccountType.SAVINGS, new BigDecimal("2500.00")));

        assertEquals(AccountOpeningRequestStatus.PENDING, created.status());
        assertTrue(created.requestId().startsWith("REQ-"));
        assertNull(created.createdAccountId());
        verifyNoInteractions(accountService);

        when(requestRepository.existsByCustomerIdAndAccountTypeAndStatus(
                15L, AccountType.SAVINGS, AccountOpeningRequestStatus.PENDING)).thenReturn(true);
        assertThrows(DuplicateResourceException.class, () ->
                service.submitRequest(15L, new CustomerOpenAccountRequest(AccountType.SAVINGS, BigDecimal.ZERO)));
    }

    @Test
    void approveRequest_ShouldCreateAccountAndSendApprovalEmail() throws Exception {
        Customer customer = buildCustomer(15L, "Aarav Sharma", "aarav@example.com");
        BankUser admin = buildUser(1L, "root.admin", UserRole.ADMIN);
        AccountOpeningRequest pending = buildPendingRequest(70L, "REQ-APP-001", customer, AccountType.SAVINGS);
        Account createdEntity = new Account();
        createdEntity.setId(101L);
        createdEntity.setAccountNumber("NG1000000101");

        when(bankUserRepository.findByUsernameIgnoreCase("root.admin")).thenReturn(Optional.of(admin));
        when(requestRepository.findByIdForUpdate(70L)).thenReturn(Optional.of(pending));
        when(requestRepository.findWithDetailsById(70L)).thenReturn(Optional.of(pending));
        when(accountService.createAccount(any(AccountRequest.class))).thenReturn(
                new AccountResponse(101L, "NG1000000101", 15L, "Aarav Sharma",
                        AccountType.SAVINGS, new BigDecimal("2500.00"), AccountStatus.ACTIVE,
                        LocalDateTime.now(), LocalDateTime.now()));
        when(accountRepository.getReferenceById(101L)).thenReturn(createdEntity);
        when(requestRepository.saveAndFlush(any(AccountOpeningRequest.class))).thenAnswer(inv -> inv.getArgument(0));

        AccountOpeningRequestResponse approved = service.approveRequest(70L, "root.admin");

        assertEquals(AccountOpeningRequestStatus.APPROVED, approved.status());
        assertEquals("NG1000000101", approved.createdAccountNumber());
        assertEquals(NotificationStatus.SENT, approved.notificationStatus());
        assertNotNull(approved.reviewedAt());

        ArgumentCaptor<MimeMessage> mailCaptor = ArgumentCaptor.forClass(MimeMessage.class);
        verify(javaMailSender).send(mailCaptor.capture());
        MimeMessage email = mailCaptor.getValue();
        assertEquals(AccountOpeningEmailService.APPROVAL_SUBJECT, email.getSubject());
        assertEquals("aarav@example.com", email.getAllRecipients()[0].toString());
        String content = extractMessageText(email);
        assertTrue(content.contains("Aarav Sharma"));
        assertTrue(content.contains("REQ-APP-001"));
        assertTrue(content.contains("NG1000000101"));
        assertTrue(content.contains("APPROVED"));
    }

    @Test
    void approveRequest_ShouldKeepApprovedAccountEvenWhenSmtpFailsAndSanitizeError() {
        Customer customer = buildCustomer(15L, "Aarav Sharma", "aarav@example.com");
        BankUser admin = buildUser(1L, "root.admin", UserRole.ADMIN);
        AccountOpeningRequest pending = buildPendingRequest(71L, "REQ-SMTP-FAIL", customer, AccountType.CURRENT);
        Account createdEntity = new Account();
        createdEntity.setId(102L);
        createdEntity.setAccountNumber("NG1000000102");

        when(bankUserRepository.findByUsernameIgnoreCase("root.admin")).thenReturn(Optional.of(admin));
        when(requestRepository.findByIdForUpdate(71L)).thenReturn(Optional.of(pending));
        when(requestRepository.findWithDetailsById(71L)).thenReturn(Optional.of(pending));
        when(accountService.createAccount(any(AccountRequest.class))).thenReturn(
                new AccountResponse(102L, "NG1000000102", 15L, "Aarav Sharma",
                        AccountType.CURRENT, BigDecimal.ZERO, AccountStatus.ACTIVE,
                        LocalDateTime.now(), LocalDateTime.now()));
        when(accountRepository.getReferenceById(102L)).thenReturn(createdEntity);
        when(requestRepository.saveAndFlush(any(AccountOpeningRequest.class))).thenAnswer(inv -> inv.getArgument(0));
        doThrow(new MailSendException("SMTP timeout internal-secret-host"))
                .when(javaMailSender).send(any(MimeMessage.class));

        AccountOpeningRequestResponse approved = service.approveRequest(71L, "root.admin");

        assertEquals(AccountOpeningRequestStatus.APPROVED, approved.status());
        assertEquals(102L, approved.createdAccountId());
        assertEquals(NotificationStatus.FAILED, approved.notificationStatus());
        assertFalse(approved.notificationError().contains("internal-secret-host"));
    }

    @Test
    void rejectRequest_ShouldNotCreateAccountSendRejectionEmailAndBlockOperatorRole() throws Exception {
        Customer customer = buildCustomer(15L, "Aarav Sharma", "aarav@example.com");
        BankUser admin = buildUser(1L, "root.admin", UserRole.ADMIN);
        BankUser operator = buildUser(2L, "teller.op", UserRole.OPERATOR);
        AccountOpeningRequest pending = buildPendingRequest(72L, "REQ-REJ-001", customer, AccountType.CURRENT);

        when(bankUserRepository.findByUsernameIgnoreCase("teller.op")).thenReturn(Optional.of(operator));
        assertThrows(AccessDeniedException.class, () ->
                service.rejectRequest(72L, new RejectAccountRequestPayload("KYC missing"), "teller.op"));

        when(bankUserRepository.findByUsernameIgnoreCase("root.admin")).thenReturn(Optional.of(admin));
        when(requestRepository.findByIdForUpdate(72L)).thenReturn(Optional.of(pending));
        when(requestRepository.findWithDetailsById(72L)).thenReturn(Optional.of(pending));
        when(requestRepository.saveAndFlush(any(AccountOpeningRequest.class))).thenAnswer(inv -> inv.getArgument(0));

        AccountOpeningRequestResponse rejected = service.rejectRequest(
                72L, new RejectAccountRequestPayload("KYC verification incomplete"), "root.admin");

        assertEquals(AccountOpeningRequestStatus.REJECTED, rejected.status());
        assertEquals("KYC verification incomplete", rejected.rejectionReason());
        assertNull(rejected.createdAccountId());
        assertEquals(NotificationStatus.SENT, rejected.notificationStatus());
        verify(accountService, never()).createAccount(any());

        ArgumentCaptor<MimeMessage> mailCaptor = ArgumentCaptor.forClass(MimeMessage.class);
        verify(javaMailSender).send(mailCaptor.capture());
        assertEquals(AccountOpeningEmailService.REJECTION_SUBJECT, mailCaptor.getValue().getSubject());
        assertEquals("aarav@example.com", mailCaptor.getValue().getAllRecipients()[0].toString());
        String content = extractMessageText(mailCaptor.getValue());
        assertTrue(content.contains("Aarav Sharma"));
        assertTrue(content.contains("REQ-REJ-001"));
        assertTrue(content.contains("KYC verification incomplete"));
        assertTrue(content.contains("REJECTED"));
    }

    @Test
    void approveAndRetry_ShouldNotSendEmailWhenDbFailsOrNotificationAlreadySent() {
        Customer customer = buildCustomer(15L, "Aarav Sharma", "aarav@example.com");
        BankUser admin = buildUser(1L, "root.admin", UserRole.ADMIN);
        AccountOpeningRequest alreadyApproved = buildPendingRequest(75L, "REQ-SENT-75", customer, AccountType.SAVINGS);
        alreadyApproved.setStatus(AccountOpeningRequestStatus.APPROVED);
        alreadyApproved.setNotificationStatus(NotificationStatus.SENT);

        when(bankUserRepository.findByUsernameIgnoreCase("root.admin")).thenReturn(Optional.of(admin));
        when(requestRepository.findByIdForUpdate(75L)).thenReturn(Optional.of(alreadyApproved));

        // Repeated approval throws DuplicateResourceException and sends zero emails
        assertThrows(DuplicateResourceException.class, () -> service.approveRequest(75L, "root.admin"));
        // Repeated retry-notification when SENT throws DuplicateResourceException and sends zero duplicate emails
        assertThrows(DuplicateResourceException.class, () -> service.retryNotification(75L, "root.admin"));
        verify(javaMailSender, never()).send(any(MimeMessage.class));
    }

    @Test
    void retryNotification_ShouldDeliverFailedNotificationWithoutRecreatingAccountAndBlockSecondRetry() throws Exception {
        Customer customer = buildCustomer(12L, "Tanisha", "tanisha@example.com");
        BankUser admin = buildUser(1L, "root.admin", UserRole.ADMIN);
        Account existingAccount = new Account();
        existingAccount.setId(18L);
        existingAccount.setAccountNumber("NG1000000018");

        AccountOpeningRequest failedEmailApprovedReq = buildPendingRequest(
                18L, "REQ-D1E5634E4B92", customer, AccountType.CURRENT);
        failedEmailApprovedReq.setStatus(AccountOpeningRequestStatus.APPROVED);
        failedEmailApprovedReq.setCreatedAccount(existingAccount);
        failedEmailApprovedReq.setReviewedBy(admin);
        failedEmailApprovedReq.setReviewedAt(LocalDateTime.now().minusMinutes(2));
        failedEmailApprovedReq.setNotificationStatus(NotificationStatus.FAILED);
        failedEmailApprovedReq.setNotificationError("SMTP authentication failed");

        when(bankUserRepository.findByUsernameIgnoreCase("root.admin")).thenReturn(Optional.of(admin));
        when(requestRepository.findByIdForUpdate(18L)).thenReturn(Optional.of(failedEmailApprovedReq));
        when(requestRepository.findWithDetailsById(18L)).thenReturn(Optional.of(failedEmailApprovedReq));
        when(requestRepository.saveAndFlush(any(AccountOpeningRequest.class))).thenAnswer(inv -> inv.getArgument(0));

        AccountOpeningRequestResponse retried = service.retryNotification(18L, "root.admin");

        assertEquals(AccountOpeningRequestStatus.APPROVED, retried.status());
        assertEquals("NG1000000018", retried.createdAccountNumber());
        assertEquals(NotificationStatus.SENT, retried.notificationStatus());
        verifyNoInteractions(accountService);

        ArgumentCaptor<MimeMessage> mailCaptor = ArgumentCaptor.forClass(MimeMessage.class);
        verify(javaMailSender).send(mailCaptor.capture());
        assertEquals("tanisha@example.com", mailCaptor.getValue().getAllRecipients()[0].toString());
        String text = extractMessageText(mailCaptor.getValue());
        assertTrue(text.contains("REQ-D1E5634E4B92"));
        assertTrue(text.contains("NG1000000018"));

        // Second retry once SENT must be blocked without sending a duplicate email
        assertThrows(DuplicateResourceException.class, () -> service.retryNotification(18L, "root.admin"));
        verify(javaMailSender).send(any(MimeMessage.class));
    }

    @Test
    void getOwnRequest_ShouldBlockForeignCustomerAccess() {
        Customer owner = buildCustomer(15L, "Owner", "owner@example.com");
        AccountOpeningRequest req = buildPendingRequest(80L, "REQ-OWN-80", owner, AccountType.SAVINGS);
        when(requestRepository.findWithDetailsByRequestId("REQ-OWN-80")).thenReturn(Optional.of(req));

        assertThrows(AccessDeniedException.class, () -> service.getOwnRequest(99L, "REQ-OWN-80"));
    }

    @Test
    void getOwnRequests_ShouldReturnEmptyListWhenNoneAndRejectMissingCustomerId() {
        when(requestRepository.findByCustomerIdOrderByRequestedAtDesc(15L)).thenReturn(List.of());

        List<AccountOpeningRequestResponse> results = service.getOwnRequests(15L);
        assertTrue(results.isEmpty());

        assertThrows(AccessDeniedException.class, () -> service.getOwnRequests(null));
        assertThrows(AccessDeniedException.class, () -> service.getOwnRequests(0L));
    }

    private Customer buildCustomer(Long id, String name, String email) {
        Customer c = new Customer();
        c.setId(id);
        c.setFullName(name);
        c.setEmail(email);
        return c;
    }

    private BankUser buildUser(Long id, String username, UserRole role) {
        BankUser u = new BankUser();
        u.setId(id);
        u.setUsername(username);
        u.setRole(role);
        u.setEnabled(true);
        return u;
    }

    private AccountOpeningRequest buildPendingRequest(
            Long id, String requestId, Customer customer, AccountType type) {
        AccountOpeningRequest r = new AccountOpeningRequest();
        r.setId(id);
        r.setRequestId(requestId);
        r.setCustomer(customer);
        r.setAccountType(type);
        r.setInitialBalance(new BigDecimal("2500.00"));
        r.setStatus(AccountOpeningRequestStatus.PENDING);
        r.setRequestedAt(LocalDateTime.now());
        return r;
    }

    private String extractMessageText(MimeMessage message) throws Exception {
        message.saveChanges();
        return extractContentRecursive(message.getContent());
    }

    private String extractContentRecursive(Object content) throws Exception {
        if (content instanceof jakarta.mail.Multipart multipart) {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < multipart.getCount(); i++) {
                sb.append(extractContentRecursive(multipart.getBodyPart(i).getContent())).append('\n');
            }
            return sb.toString();
        }
        return String.valueOf(content);
    }
}
