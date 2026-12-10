package com.newgen.banking.security;

import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.UserRole;
import com.newgen.banking.repository.AccountOpeningRequestRepository;
import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.BankTransactionRepository;
import com.newgen.banking.repository.BankUserRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.repository.FailedTransactionRepository;
import com.newgen.banking.repository.TransactionAuditRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.sql.DataSource;
import java.sql.Connection;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Full-stack PostgreSQL security integration test against {@code banking_test_db}
 * covering real BCrypt login, JWT issuance, ADMIN creating OPERATOR, RBAC 403/200 enforcement,
 * protected banking flows, and server-side logout token-version invalidation.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthAndRbacIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private DataSource dataSource;
    @Autowired private BankUserRepository bankUserRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private TransactionAuditRepository transactionAuditRepository;
    @Autowired private FailedTransactionRepository failedTransactionRepository;
    @Autowired private BankTransactionRepository bankTransactionRepository;
    @Autowired private AccountRepository accountRepository;
    @Autowired private AccountOpeningRequestRepository accountOpeningRequestRepository;
    @Autowired private CustomerRepository customerRepository;
    @Autowired private TransactionTemplate transactionTemplate;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void verifyTestDbAndClean() {
        cleanAllTables();
    }

    @AfterEach
    void tearDownClean() {
        cleanAllTables();
    }

    private void cleanAllTables() {
        verifyBankingTestDatabase();
        transactionTemplate.executeWithoutResult(status -> {
            // Child-to-parent FK deletion order:
            // transaction_audits / failed_transactions -> bank_transactions -> account_opening_requests -> accounts -> bank_users -> customers
            transactionAuditRepository.deleteAllInBatch();
            failedTransactionRepository.deleteAllInBatch();
            bankTransactionRepository.deleteAllInBatch();
            accountOpeningRequestRepository.deleteAllInBatch();
            accountRepository.deleteAllInBatch();
            bankUserRepository.deleteAllInBatch();
            customerRepository.deleteAllInBatch();
        });
    }

    private void verifyBankingTestDatabase() {
        try (Connection conn = dataSource.getConnection()) {
            String url = conn.getMetaData().getURL();
            assertTrue(url.contains("banking_test_db"),
                    "Auth integration tests must run exclusively on banking_test_db, found: " + url);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to verify banking_test_db datasource before cleanup", ex);
        }
    }

    @Test
    void fullAuthRbacAndLogoutFlow_ShouldEnforceJwtAndRolesAgainstPostgresql() throws Exception {
        // Seed initial ADMIN directly into banking_test_db with BCrypt
        BankUser admin = new BankUser();
        admin.setUsername("root.admin");
        admin.setFullName("Root Admin");
        admin.setEmail("root.admin@bankcore.local");
        admin.setPasswordHash(passwordEncoder.encode("AdminSecret#2026"));
        admin.setRole(UserRole.ADMIN);
        admin.setEnabled(true);
        admin.setTokenVersion(1L);
        bankUserRepository.saveAndFlush(admin);

        // 1. Invalid password rejected with 401
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"root.admin\",\"password\":\"WrongPass\"}"))
                .andExpect(status().isUnauthorized());

        // 2. Successful ADMIN login
        MvcResult adminLogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"root.admin\",\"password\":\"AdminSecret#2026\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.role").value("ADMIN"))
                .andReturn();

        JsonNode adminJson = objectMapper.readTree(adminLogin.getResponse().getContentAsString());
        String adminToken = adminJson.get("token").asText();
        assertFalse(adminLogin.getResponse().getContentAsString().contains("passwordHash"));

        // 3. ADMIN creates OPERATOR user (no public signup); mismatched confirmPassword rejected
        mockMvc.perform(post("/api/admin/users")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "teller.mismatch",
                                  "fullName": "Mismatch Teller",
                                  "email": "mismatch@bankcore.local",
                                  "password": "OperatorSecret#2026",
                                  "confirmPassword": "DifferentSecret#2026",
                                  "role": "OPERATOR"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Passwords do not match."));

        mockMvc.perform(post("/api/admin/users")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "teller.one",
                                  "fullName": "Teller One",
                                  "email": "teller.one@bankcore.local",
                                  "password": "OperatorSecret#2026",
                                  "confirmPassword": "OperatorSecret#2026",
                                  "role": "OPERATOR"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("teller.one"))
                .andExpect(jsonPath("$.role").value("OPERATOR"));

        // 4. OPERATOR logs in
        MvcResult opLogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"teller.one\",\"password\":\"OperatorSecret#2026\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.role").value("OPERATOR"))
                .andReturn();
        String opToken = objectMapper.readTree(opLogin.getResponse().getContentAsString()).get("token").asText();

        // 5. OPERATOR can run banking customer/account/deposit flows
        MvcResult custRes = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + opToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Auth Customer",
                                  "email": "auth.customer@example.com",
                                  "phone": "9876543210"
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        long customerId = objectMapper.readTree(custRes.getResponse().getContentAsString()).get("id").asLong();

        MvcResult acctRes = mockMvc.perform(post("/api/accounts")
                        .header("Authorization", "Bearer " + opToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "customerId": %d,
                                  "accountType": "SAVINGS",
                                  "initialBalance": 1000.00
                                }
                                """.formatted(customerId)))
                .andExpect(status().isCreated())
                .andReturn();
        long accountId = objectMapper.readTree(acctRes.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(post("/api/transactions/deposit")
                        .header("Authorization", "Bearer " + opToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "transactionId": "AUTH-DEP-1",
                                  "accountId": %d,
                                  "amount": 500.00,
                                  "description": "Authorized deposit"
                                }
                                """.formatted(accountId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("SUCCESS"));

        // 6. OPERATOR receives 403 Forbidden on ADMIN-only endpoints
        mockMvc.perform(get("/api/admin/users")
                        .header("Authorization", "Bearer " + opToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/system/metrics")
                        .header("Authorization", "Bearer " + opToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/accounts/" + accountId + "/status")
                        .header("Authorization", "Bearer " + opToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"FROZEN\"}"))
                .andExpect(status().isForbidden());

        // 7. ADMIN succeeds on ADMIN-only endpoint
        mockMvc.perform(patch("/api/accounts/" + accountId + "/status")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"FROZEN\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("FROZEN"));

        // 8. Logout invalidates token immediately (revoked JWT returns 401)
        mockMvc.perform(post("/api/auth/logout")
                        .header("Authorization", "Bearer " + opToken))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/auth/validate")
                        .header("Authorization", "Bearer " + opToken))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void customerSignupOwnershipAndCors_ShouldEnforceIsolationAgainstPostgresql() throws Exception {
        // 1. Unauthenticated /api/dashboard/summary returns 401 WITH CORS header for localhost:5173
        mockMvc.perform(get("/api/dashboard/summary")
                        .header("Origin", "http://localhost:5173"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));

        // 2. Seed an ADMIN so admin approval can authorize customer account requests
        BankUser admin = new BankUser();
        admin.setUsername("isolation.admin");
        admin.setFullName("Isolation Admin");
        admin.setEmail("isolation.admin@bankcore.local");
        admin.setPasswordHash(passwordEncoder.encode("AdminSecret#2026"));
        admin.setRole(UserRole.ADMIN);
        admin.setEnabled(true);
        admin.setTokenVersion(1L);
        bankUserRepository.saveAndFlush(admin);

        MvcResult adminLogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"isolation.admin\",\"password\":\"AdminSecret#2026\"}"))
                .andExpect(status().isOk())
                .andReturn();
        String adminToken = objectMapper.readTree(adminLogin.getResponse().getContentAsString()).get("token").asText();

        // Mismatched confirmPassword is rejected with 400
        mockMvc.perform(post("/api/auth/customer/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "mismatch.cust",
                                  "fullName": "Mismatch Customer",
                                  "email": "mismatch@example.com",
                                  "phone": "9876543210",
                                  "password": "AliceSecret#2026",
                                  "confirmPassword": "DifferentSecret#2026"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Passwords do not match."));

        // Customer A signs up publicly with matching confirmPassword
        MvcResult custASignup = mockMvc.perform(post("/api/auth/customer/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "alice.cust",
                                  "fullName": "Alice Customer",
                                  "email": "alice.customer@example.com",
                                  "phone": "9876543211",
                                  "password": "AliceSecret#2026",
                                  "confirmPassword": "AliceSecret#2026"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.user.role").value("CUSTOMER"))
                .andExpect(jsonPath("$.user.customerId").isNumber())
                .andReturn();
        JsonNode aliceJson = objectMapper.readTree(custASignup.getResponse().getContentAsString());
        String aliceToken = aliceJson.get("token").asText();
        long aliceCustomerId = aliceJson.get("user").get("customerId").asLong();

        // 3. Duplicate signup with Alice's email is rejected (409) to prevent account takeover
        mockMvc.perform(post("/api/auth/customer/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "alice.attacker",
                                  "fullName": "Attacker",
                                  "email": "alice.customer@example.com",
                                  "phone": "9999999999",
                                  "password": "EvilSecret#2026",
                                  "confirmPassword": "EvilSecret#2026"
                                }
                                """))
                .andExpect(status().isConflict());

        // 4. Direct self-creation POST /api/customer/accounts is blocked; Alice submits account opening request (PENDING)
        mockMvc.perform(post("/api/customer/accounts")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accountType\":\"SAVINGS\",\"initialBalance\":2000.00}"))
                .andExpect(status().isForbidden());

        MvcResult aliceReqRes = mockMvc.perform(post("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accountType\":\"SAVINGS\",\"initialBalance\":2000.00}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andReturn();
        long aliceReqId = objectMapper.readTree(aliceReqRes.getResponse().getContentAsString()).get("id").asLong();

        MvcResult aliceApprovedRes = mockMvc.perform(post("/api/admin/account-requests/" + aliceReqId + "/approve")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"))
                .andReturn();
        long aliceAccountId = objectMapper.readTree(aliceApprovedRes.getResponse().getContentAsString())
                .get("createdAccountId").asLong();

        // 5. Customer B signs up, submits account request, and Admin approves
        MvcResult custBSignup = mockMvc.perform(post("/api/auth/customer/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "bob.cust",
                                  "fullName": "Bob Customer",
                                  "email": "bob.customer@example.com",
                                  "phone": "9876543212",
                                  "password": "BobSecret#2026",
                                  "confirmPassword": "BobSecret#2026"
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        String bobToken = objectMapper.readTree(custBSignup.getResponse().getContentAsString()).get("token").asText();

        MvcResult bobReqRes = mockMvc.perform(post("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + bobToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accountType\":\"CURRENT\",\"initialBalance\":500.00}"))
                .andExpect(status().isCreated())
                .andReturn();
        long bobReqId = objectMapper.readTree(bobReqRes.getResponse().getContentAsString()).get("id").asLong();

        MvcResult bobApprovedRes = mockMvc.perform(post("/api/admin/account-requests/" + bobReqId + "/approve")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn();
        long bobAccountId = objectMapper.readTree(bobApprovedRes.getResponse().getContentAsString())
                .get("createdAccountId").asLong();

        // 6. Cross-customer IDOR & Admin route attempts by Bob are strictly rejected with 403 + CORS header
        mockMvc.perform(get("/api/customer/accounts/" + aliceAccountId)
                        .header("Origin", "http://localhost:5173")
                        .header("Authorization", "Bearer " + bobToken))
                .andExpect(status().isForbidden())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));

        mockMvc.perform(post("/api/customer/transactions/withdraw")
                        .header("Authorization", "Bearer " + bobToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "transactionId": "BOB-STEAL-1",
                                  "accountId": %d,
                                  "amount": 100.00,
                                  "description": "Unauthorized withdraw"
                                }
                                """.formatted(aliceAccountId)))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/customer/transactions/transfer")
                        .header("Authorization", "Bearer " + bobToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "transactionId": "BOB-STEAL-2",
                                  "sourceAccountId": %d,
                                  "destinationAccountId": %d,
                                  "amount": 100.00,
                                  "description": "Unauthorized transfer"
                                }
                                """.formatted(aliceAccountId, bobAccountId)))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/customers/" + aliceCustomerId)
                        .header("Authorization", "Bearer " + bobToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/dashboard/summary")
                        .header("Authorization", "Bearer " + bobToken))
                .andExpect(status().isForbidden());

        // 7. Alice CAN transfer from own Account A to Bob's Account B and inspect own history
        mockMvc.perform(post("/api/customer/transactions/transfer")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "transactionId": "ALICE-TRF-1",
                                  "sourceAccountId": %d,
                                  "destinationAccountId": %d,
                                  "amount": 250.00,
                                  "description": "Rent"
                                }
                                """.formatted(aliceAccountId, bobAccountId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("SUCCESS"));

        mockMvc.perform(get("/api/customer/transactions/ALICE-TRF-1")
                        .header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactionId").value("ALICE-TRF-1"));
    }
}
