package com.newgen.banking.service;

import com.newgen.banking.entity.AccountOpeningRequestStatus;
import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.EmailVerification;
import com.newgen.banking.entity.NotificationStatus;
import com.newgen.banking.entity.UserRole;
import com.newgen.banking.repository.AccountOpeningRequestRepository;
import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.BankTransactionRepository;
import com.newgen.banking.repository.BankUserRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.repository.EmailVerificationRepository;
import com.newgen.banking.repository.FailedTransactionRepository;
import com.newgen.banking.repository.TransactionAuditRepository;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import javax.sql.DataSource;
import java.sql.Connection;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Full-stack PostgreSQL integration & concurrency test verifying Feature 3 (Confirm Password)
 * and Feature 4 (Customer Account Opening Request -> Admin Approval/Rejection + Email + Locking)
 * exclusively against {@code banking_test_db}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AccountOpeningWorkflowIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private DataSource dataSource;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private BankUserRepository bankUserRepository;
    @Autowired private CustomerRepository customerRepository;
    @Autowired private AccountRepository accountRepository;
    @Autowired private AccountOpeningRequestRepository requestRepository;
    @Autowired private BankTransactionRepository bankTransactionRepository;
    @Autowired private TransactionAuditRepository transactionAuditRepository;
    @Autowired private FailedTransactionRepository failedTransactionRepository;
    @Autowired private EmailVerificationRepository emailVerificationRepository;
    @Autowired private TransactionTemplate transactionTemplate;

    @MockitoBean
    private JavaMailSender javaMailSender;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void verifyTestDbAndClean() throws Exception {
        try (Connection conn = dataSource.getConnection()) {
            String url = conn.getMetaData().getURL();
            assertTrue(url.contains("banking_test_db"),
                    "Workflow tests must run exclusively against banking_test_db, found: " + url);
        }
        lenient().when(javaMailSender.createMimeMessage())
                .thenAnswer(inv -> new MimeMessage((Session) null));
        cleanAllTables();
    }

    @AfterEach
    void tearDownClean() {
        cleanAllTables();
    }

    private void cleanAllTables() {
        transactionTemplate.executeWithoutResult(status -> {
            transactionAuditRepository.deleteAllInBatch();
            failedTransactionRepository.deleteAllInBatch();
            bankTransactionRepository.deleteAllInBatch();
            requestRepository.deleteAllInBatch();
            accountRepository.deleteAllInBatch();
            bankUserRepository.deleteAllInBatch();
            customerRepository.deleteAllInBatch();
            emailVerificationRepository.deleteAllInBatch();
        });
    }

    private String seedVerifiedToken(String email) {
        EmailVerification ev = new EmailVerification();
        ev.setEmail(email);
        ev.setOtpHash(passwordEncoder.encode("000000"));
        ev.setExpiresAt(LocalDateTime.now().plusMinutes(10));
        ev.setLastSentAt(LocalDateTime.now());
        ev.setVerified(true);
        ev.setVerifiedAt(LocalDateTime.now());
        String token = UUID.randomUUID().toString();
        ev.setVerificationToken(token);
        ev.setVerificationExpiresAt(LocalDateTime.now().plusMinutes(30));
        emailVerificationRepository.saveAndFlush(ev);
        return token;
    }

    private String seedAndLoginStaff(String username, UserRole role) throws Exception {
        BankUser user = new BankUser();
        user.setUsername(username);
        user.setFullName(role.name() + " User");
        user.setEmail(username + "@bankcore.local");
        user.setPasswordHash(passwordEncoder.encode("StaffSecret#2026"));
        user.setRole(role);
        user.setEnabled(true);
        user.setEmailVerified(true);
        user.setTokenVersion(1L);
        bankUserRepository.saveAndFlush(user);

        MvcResult login = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + username + "\",\"password\":\"StaffSecret#2026\"}"))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(login.getResponse().getContentAsString()).get("token").asText();
    }

    @Test
    void fullApprovalRejectionEmailAndRetryFlow_ShouldEnforceWorkflowAndSecurity() throws Exception {
        String adminToken = seedAndLoginStaff("wf.admin", UserRole.ADMIN);
        String operatorToken = seedAndLoginStaff("wf.operator", UserRole.OPERATOR);

        // 1. Customer signup succeeds with verified email & matching confirmPassword and creates NO bank account
        String rohanVerifyToken = seedVerifiedToken("rohan.verma@example.com");
        MvcResult signupRes = mockMvc.perform(post("/api/auth/customer/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "rohan.cust",
                                  "fullName": "Rohan Verma",
                                  "email": "rohan.verma@example.com",
                                  "phone": "9876501234",
                                  "password": "RohanSecret#2026",
                                  "confirmPassword": "RohanSecret#2026",
                                  "verificationToken": "%s"
                                }
                                """.formatted(rohanVerifyToken)))
                .andExpect(status().isCreated())
                .andReturn();
        String customerToken = objectMapper.readTree(signupRes.getResponse().getContentAsString()).get("token").asText();
        assertEquals(0L, accountRepository.count());

        // 2. Customer submits SAVINGS request -> PENDING, zero accounts created
        MvcResult submitSavings = mockMvc.perform(post("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accountType\":\"SAVINGS\",\"initialBalance\":5000.00}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andReturn();
        long savingsReqId = objectMapper.readTree(submitSavings.getResponse().getContentAsString()).get("id").asLong();
        String savingsReqCode = objectMapper.readTree(submitSavings.getResponse().getContentAsString()).get("requestId").asText();
        assertEquals(0L, accountRepository.count());

        // Duplicate PENDING request for same customer + accountType blocked with 409
        mockMvc.perform(post("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accountType\":\"SAVINGS\",\"initialBalance\":1000.00}"))
                .andExpect(status().isConflict());

        // Non-ADMIN roles cannot approve or reject requests
        mockMvc.perform(post("/api/admin/account-requests/" + savingsReqId + "/approve")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/account-requests/" + savingsReqId + "/approve")
                        .header("Authorization", "Bearer " + operatorToken))
                .andExpect(status().isForbidden());

        // 3. ADMIN approves SAVINGS request -> creates 1 ACTIVE account & sends approval email
        mockMvc.perform(post("/api/admin/account-requests/" + savingsReqId + "/approve")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.createdAccountNumber").isNotEmpty())
                .andExpect(jsonPath("$.notificationStatus").value("SENT"));
        assertEquals(1L, accountRepository.count());

        ArgumentCaptor<MimeMessage> mailCaptor = ArgumentCaptor.forClass(MimeMessage.class);
        verify(javaMailSender, times(1)).send(mailCaptor.capture());
        assertEquals(AccountOpeningEmailService.APPROVAL_SUBJECT, mailCaptor.getValue().getSubject());
        assertEquals("rohan.verma@example.com", mailCaptor.getValue().getAllRecipients()[0].toString());
        assertTrue(extractMessageText(mailCaptor.getValue()).contains(savingsReqCode));

        // 4. Customer submits CURRENT request; SMTP fails during rejection -> status remains REJECTED & retry succeeds
        MvcResult submitCurrent = mockMvc.perform(post("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accountType\":\"CURRENT\",\"initialBalance\":2000.00}"))
                .andExpect(status().isCreated())
                .andReturn();
        long currentReqId = objectMapper.readTree(submitCurrent.getResponse().getContentAsString()).get("id").asLong();

        doThrow(new MailSendException("Simulated SMTP outage")).when(javaMailSender).send(any(MimeMessage.class));
        mockMvc.perform(post("/api/admin/account-requests/" + currentReqId + "/reject")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"rejectionReason\":\"Additional business KYC required\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("REJECTED"))
                .andExpect(jsonPath("$.rejectionReason").value("Additional business KYC required"))
                .andExpect(jsonPath("$.notificationStatus").value("FAILED"));

        // Still strictly 1 account (rejection created NO account)
        assertEquals(1L, accountRepository.count());

        // Customer sees rejection status & reason on dashboard endpoint
        mockMvc.perform(get("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("REJECTED"))
                .andExpect(jsonPath("$[0].rejectionReason").value("Additional business KYC required"));

        // Retry notification recovers cleanly once SMTP comes back
        doNothing().when(javaMailSender).send(any(MimeMessage.class));
        mockMvc.perform(post("/api/admin/account-requests/" + currentReqId + "/retry-notification")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.notificationStatus").value(NotificationStatus.SENT.name()));
    }

    @Test
    void concurrentAdminApprovals_ShouldCreateStrictlyOneBankAccount() throws Exception {
        String adminToken = seedAndLoginStaff("race.admin", UserRole.ADMIN);

        String raceVerifyToken = seedVerifiedToken("race.cust@example.com");
        MvcResult signupRes = mockMvc.perform(post("/api/auth/customer/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "race.cust",
                                  "fullName": "Race Customer",
                                  "email": "race.cust@example.com",
                                  "phone": "9876540000",
                                  "password": "RaceSecret#2026",
                                  "confirmPassword": "RaceSecret#2026",
                                  "verificationToken": "%s"
                                }
                                """.formatted(raceVerifyToken)))
                .andExpect(status().isCreated())
                .andReturn();
        String customerToken = objectMapper.readTree(signupRes.getResponse().getContentAsString()).get("token").asText();

        MvcResult reqRes = mockMvc.perform(post("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accountType\":\"SAVINGS\",\"initialBalance\":1500.00}"))
                .andExpect(status().isCreated())
                .andReturn();
        long reqId = objectMapper.readTree(reqRes.getResponse().getContentAsString()).get("id").asLong();

        CountDownLatch readyLatch = new CountDownLatch(2);
        CountDownLatch startLatch = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);

        List<Callable<Integer>> tasks = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            tasks.add(() -> {
                readyLatch.countDown();
                startLatch.await(10, TimeUnit.SECONDS);
                return mockMvc.perform(post("/api/admin/account-requests/" + reqId + "/approve")
                                .header("Authorization", "Bearer " + adminToken))
                        .andReturn()
                        .getResponse()
                        .getStatus();
            });
        }

        List<Future<Integer>> futures = new ArrayList<>();
        for (Callable<Integer> t : tasks) {
            futures.add(pool.submit(t));
        }
        assertTrue(readyLatch.await(10, TimeUnit.SECONDS));
        startLatch.countDown();

        List<Integer> statuses = new ArrayList<>();
        for (Future<Integer> f : futures) {
            statuses.add(f.get(15, TimeUnit.SECONDS));
        }
        pool.shutdownNow();

        long okCount = statuses.stream().filter(s -> s == 200).count();
        long conflictCount = statuses.stream().filter(s -> s == 409).count();

        assertEquals(1L, okCount, "Exactly one concurrent approval must succeed; statuses=" + statuses);
        assertEquals(1L, conflictCount, "Second concurrent approval must fail with 409; statuses=" + statuses);
        assertEquals(1L, accountRepository.count(), "Strictly one bank account must exist");
        assertEquals(AccountOpeningRequestStatus.APPROVED, requestRepository.findById(reqId).orElseThrow().getStatus());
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
