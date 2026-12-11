package com.newgen.banking.security;

import com.newgen.banking.config.SecurityConfig;
import com.newgen.banking.config.SecurityHeadersFilter;
import com.newgen.banking.config.SecurityProperties;
import com.newgen.banking.config.WebConfig;
import com.newgen.banking.controller.AccountController;
import com.newgen.banking.controller.AdminAccountRequestController;
import com.newgen.banking.controller.AdminUserController;
import com.newgen.banking.controller.AuthController;
import com.newgen.banking.controller.CustomerPortalController;
import com.newgen.banking.controller.DashboardController;
import com.newgen.banking.controller.HealthController;
import com.newgen.banking.controller.SystemController;
import com.newgen.banking.controller.TransactionController;
import com.newgen.banking.dto.AccountOpeningRequestResponse;
import com.newgen.banking.dto.AccountResponse;
import com.newgen.banking.dto.CustomerResponse;
import com.newgen.banking.dto.CustomerSignupRequest;
import com.newgen.banking.dto.DashboardSummaryResponse;
import com.newgen.banking.dto.EmailOtpSendResponse;
import com.newgen.banking.dto.LoginRequest;
import com.newgen.banking.dto.LoginResponse;
import com.newgen.banking.dto.SendEmailOtpRequest;
import com.newgen.banking.dto.SystemMetricsResponse;
import com.newgen.banking.dto.TransactionResponse;
import com.newgen.banking.dto.UserSummaryDto;
import com.newgen.banking.entity.AccountOpeningRequestStatus;
import com.newgen.banking.entity.AccountStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.entity.NotificationStatus;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.entity.UserRole;
import com.newgen.banking.exception.GlobalExceptionHandler;
import com.newgen.banking.service.AccountOpeningRequestService;
import com.newgen.banking.service.AccountService;
import com.newgen.banking.service.AdminUserService;
import com.newgen.banking.service.AuthService;
import com.newgen.banking.service.BatchTransactionService;
import com.newgen.banking.service.CustomerPortalService;
import com.newgen.banking.service.DashboardService;
import com.newgen.banking.service.EmailVerificationService;
import com.newgen.banking.service.SystemMetricsService;
import com.newgen.banking.service.TransactionService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.InvalidDataAccessResourceUsageException;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest({
        AuthController.class,
        AdminAccountRequestController.class,
        AdminUserController.class,
        CustomerPortalController.class,
        AccountController.class,
        SystemController.class,
        TransactionController.class,
        DashboardController.class,
        HealthController.class
})
@Import({
        SecurityConfig.class,
        WebConfig.class,
        SecurityHeadersFilter.class,
        SecurityAuthenticationEntryPoint.class,
        SecurityAccessDeniedHandler.class,
        GlobalExceptionHandler.class,
        JwtService.class,
        TestSecurityMockMvcConfig.class
})
@ActiveProfiles("test")
class SecurityAuthorizationWebMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @MockitoBean
    private BankUserDetailsService userDetailsService;

    @MockitoBean
    private AuthService authService;

    @MockitoBean
    private AdminUserService adminUserService;

    @MockitoBean
    private AccountService accountService;

    @MockitoBean
    private SystemMetricsService systemMetricsService;

    @MockitoBean
    private TransactionService transactionService;

    @MockitoBean
    private BatchTransactionService batchTransactionService;

    @MockitoBean
    private DashboardService dashboardService;

    @MockitoBean
    private CustomerPortalService customerPortalService;

    @MockitoBean
    private AccountOpeningRequestService accountOpeningRequestService;

    @MockitoBean
    private EmailVerificationService emailVerificationService;

    @Test
    void login_ShouldReturnJwtAndRejectInvalidPassword() throws Exception {
        UserSummaryDto adminSummary = new UserSummaryDto(
                1L, "admin", "Admin User", "admin@bankcore.local", UserRole.ADMIN, true, LocalDateTime.now());
        when(authService.login(any(LoginRequest.class)))
                .thenReturn(new LoginResponse("jwt.sample.token", "Bearer", Instant.now().plusSeconds(3600), adminSummary));

        mockMvc.perform(post("/api/auth/login")
                        .header("Origin", "http://localhost:5173")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "admin",
                                  "password": "ValidPassword#1"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.user.role").value("ADMIN"));

        when(authService.login(any(LoginRequest.class)))
                .thenThrow(new BadCredentialsException("Invalid username or password"));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "admin",
                                  "password": "WrongPassword"
                                }
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    void protectedEndpoints_ShouldRejectMissingInvalidExpiredAndRevokedTokensWith401() throws Exception {
        mockMvc.perform(get("/api/dashboard/summary"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));

        mockMvc.perform(post("/api/transactions/deposit")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/dashboard/summary")
                        .header("Authorization", "Bearer malformed.jwt.token"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Invalid authentication token"));

        // Expired token
        SecurityProperties expProps = new SecurityProperties();
        expProps.getJwt().setExpirationMs(5L);
        MockEnvironment testEnv = new MockEnvironment();
        testEnv.setActiveProfiles("test");
        JwtService shortLivedJwtService = new JwtService(expProps, testEnv);
        BankUser admin = buildUser(1L, "admin", UserRole.ADMIN, 1L, true);
        String expiredToken = shortLivedJwtService.generateToken(admin);
        Thread.sleep(20L);

        mockMvc.perform(get("/api/dashboard/summary")
                        .header("Authorization", "Bearer " + expiredToken))
                .andExpect(status().isUnauthorized());

        // Revoked token (tokenVersion mismatch after logout)
        BankUser loggedOutAdmin = buildUser(1L, "admin", UserRole.ADMIN, 2L, true);
        when(userDetailsService.loadUserByUsername("admin")).thenReturn(new BankUserDetails(loggedOutAdmin));
        String oldVersionToken = jwtService.generateToken(buildUser(1L, "admin", UserRole.ADMIN, 1L, true));

        mockMvc.perform(get("/api/dashboard/summary")
                        .header("Authorization", "Bearer " + oldVersionToken))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Session has been logged out or invalidated"));
    }

    @Test
    void operatorRole_ShouldAccessOperationsAndReceive403OnAdminOnlyEndpoints() throws Exception {
        BankUser operator = buildUser(2L, "operator1", UserRole.OPERATOR, 1L, true);
        when(userDetailsService.loadUserByUsername("operator1")).thenReturn(new BankUserDetails(operator));
        String opToken = jwtService.generateToken(operator);

        when(dashboardService.getSummary(null, null)).thenReturn(new DashboardSummaryResponse(
                1, 1, 1, 0, 0, 1, 1, 0, 0,
                BigDecimal.TEN, BigDecimal.ZERO, BigDecimal.ZERO,
                List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), 0L));
        when(transactionService.deposit(any())).thenReturn(new TransactionResponse(
                1L, "TXN-OP-1", TransactionType.DEPOSIT, new BigDecimal("100.00"),
                null, null, 1L, "NG1000000001", TransactionStatus.SUCCESS,
                "Operator deposit", null, LocalDateTime.now()));

        // Permitted operational endpoints
        mockMvc.perform(get("/api/dashboard/summary")
                        .header("Authorization", "Bearer " + opToken))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/transactions/deposit")
                        .header("Authorization", "Bearer " + opToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "accountId": 1,
                                  "amount": 100.00,
                                  "description": "Operator deposit"
                                }
                                """))
                .andExpect(status().isCreated());

        // Forbidden ADMIN-only endpoints
        mockMvc.perform(get("/api/admin/users")
                        .header("Authorization", "Bearer " + opToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));

        mockMvc.perform(get("/api/system/metrics")
                        .header("Authorization", "Bearer " + opToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));

        mockMvc.perform(patch("/api/accounts/1/status")
                        .header("Authorization", "Bearer " + opToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"FROZEN\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));
    }

    @Test
    void adminRole_ShouldAccessAdminOnlyEndpoints() throws Exception {
        BankUser admin = buildUser(1L, "admin", UserRole.ADMIN, 1L, true);
        when(userDetailsService.loadUserByUsername("admin")).thenReturn(new BankUserDetails(admin));
        String adminToken = jwtService.generateToken(admin);

        when(adminUserService.listUsers()).thenReturn(List.of());
        when(systemMetricsService.getMetrics()).thenReturn(new SystemMetricsResponse(
                "BankCore", "UP", LocalDateTime.now(), "23.0.2",
                new SystemMetricsResponse.WorkerPoolMetrics(true, 5, 20, 5, 0, 0, 500, 500, 10L, 0L),
                new SystemMetricsResponse.HikariMetrics("Pool", 1, 9, 10, 0, 30)));
        when(accountService.updateAccountStatus(eq(1L), eq(AccountStatus.FROZEN)))
                .thenReturn(new AccountResponse(1L, "NG1000000001", 1L, "Customer",
                        AccountType.SAVINGS, BigDecimal.TEN, AccountStatus.FROZEN,
                        LocalDateTime.now(), LocalDateTime.now()));

        mockMvc.perform(get("/api/admin/users")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/system/metrics")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.applicationName").value("BankCore"));

        mockMvc.perform(patch("/api/accounts/1/status")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"FROZEN\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("FROZEN"));
    }

    @Test
    void healthEndpoint_ShouldRemainPublicWithSecurityHeaders_AndNoSignupRouteExists() throws Exception {
        mockMvc.perform(get("/api/v1/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.application").value("BankCore"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("X-Frame-Options", "DENY"));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(username = "integration-admin", roles = "ADMIN")
    void withMockUserAdmin_ShouldPassThroughRealSecurityFilterChain() throws Exception {
        when(adminUserService.listUsers()).thenReturn(List.of());

        mockMvc.perform(get("/api/admin/users"))
                .andExpect(status().isOk());
    }

    @Test
    @WithMockUser(username = "integration-operator", roles = "OPERATOR")
    void withMockUserOperator_ShouldStillBeRejectedWith403OnAdminEndpoint() throws Exception {
        mockMvc.perform(get("/api/admin/users"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Forbidden"));
    }

    @Test
    void security401And403Responses_ShouldIncludeCorsAllowOriginHeader() throws Exception {
        mockMvc.perform(get("/api/dashboard/summary")
                        .header("Origin", "http://localhost:5173"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
                .andExpect(jsonPath("$.status").value(401));

        BankUser customerUser = buildCustomerUser(21L, "portal.cust", 77L, 1L);
        when(userDetailsService.loadUserByUsername("portal.cust"))
                .thenReturn(new BankUserDetails(customerUser));
        String customerToken = jwtService.generateToken(customerUser);

        mockMvc.perform(get("/api/dashboard/summary")
                        .header("Origin", "http://localhost:5173")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isForbidden())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
                .andExpect(jsonPath("$.status").value(403));
    }

    @Test
    void customerRoleAndSignup_ShouldAllowSelfServiceAndBlockAdminOperations() throws Exception {
        UserSummaryDto custSummary = new UserSummaryDto(
                21L, "portal.cust", "Portal Customer", "portal@example.com",
                UserRole.CUSTOMER, true, 77L, LocalDateTime.now());
        when(authService.customerSignup(any(CustomerSignupRequest.class)))
                .thenReturn(new LoginResponse("cust.jwt", "Bearer", Instant.now().plusSeconds(3600), custSummary));

        mockMvc.perform(post("/api/auth/customer/signup")
                        .header("Origin", "http://localhost:5173")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "portal.cust",
                                  "fullName": "Portal Customer",
                                  "email": "portal@example.com",
                                  "phone": "9876543210",
                                  "password": "CustomerPass#2026",
                                  "confirmPassword": "CustomerPass#2026",
                                  "verificationToken": "tok-verified-1"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
                .andExpect(jsonPath("$.user.role").value("CUSTOMER"))
                .andExpect(jsonPath("$.user.customerId").value(77));

        BankUser customerUser = buildCustomerUser(21L, "portal.cust", 77L, 1L);
        when(userDetailsService.loadUserByUsername("portal.cust"))
                .thenReturn(new BankUserDetails(customerUser));
        String customerToken = jwtService.generateToken(customerUser);

        when(customerPortalService.getProfile(77L))
                .thenReturn(new CustomerResponse(77L, "Portal Customer", "portal@example.com",
                        "9876543210", LocalDateTime.now()));
        when(customerPortalService.getOwnAccounts(77L)).thenReturn(List.of());

        mockMvc.perform(get("/api/customer/profile")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(77));

        mockMvc.perform(get("/api/customer/accounts")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk());

        // CUSTOMER must receive 403 on admin/staff/global endpoints
        mockMvc.perform(get("/api/admin/users")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/system/metrics")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/dashboard/summary")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/accounts")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/transactions/batch")
                        .header("Authorization", "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"batchId\":\"B1\",\"transactions\":[]}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/account-requests/1/approve")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/account-requests/1/reject")
                        .header("Authorization", "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"rejectionReason\":\"Unauthorized attempt\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void customerAccountRequests_ShouldReturnListOrEmptyArray_AndEnforceRoleAndErrorHandling() throws Exception {
        BankUser customerUser = buildCustomerUser(21L, "portal.cust", 77L, 1L);
        when(userDetailsService.loadUserByUsername("portal.cust"))
                .thenReturn(new BankUserDetails(customerUser));
        String customerToken = jwtService.generateToken(customerUser);

        // 1. Populated account opening requests bound strictly to customerId=77
        AccountOpeningRequestResponse sampleRequest = new AccountOpeningRequestResponse(
                10L, "REQ-WEB-10", 77L, "Portal Customer", "portal@example.com",
                AccountType.SAVINGS, BigDecimal.ZERO, AccountOpeningRequestStatus.PENDING,
                null, LocalDateTime.now(), null, null, null, null, null,
                NotificationStatus.NOT_APPLICABLE, null, null
        );
        when(accountOpeningRequestService.getOwnRequests(77L)).thenReturn(List.of(sampleRequest));

        mockMvc.perform(get("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].requestId").value("REQ-WEB-10"))
                .andExpect(jsonPath("$[0].customerId").value(77))
                .andExpect(jsonPath("$[0].status").value("PENDING"));

        // 2. Empty requests returns 200 OK [] rather than HTTP 500
        when(accountOpeningRequestService.getOwnRequests(77L)).thenReturn(List.of());
        mockMvc.perform(get("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$.length()").value(0));

        // 3. Unauthenticated caller receives 401
        mockMvc.perform(get("/api/customer/account-requests"))
                .andExpect(status().isUnauthorized());

        // 4. ADMIN caller is restricted from customer self-service endpoint (403)
        BankUser admin = buildUser(1L, "admin", UserRole.ADMIN, 1L, true);
        when(userDetailsService.loadUserByUsername("admin")).thenReturn(new BankUserDetails(admin));
        String adminToken = jwtService.generateToken(admin);
        mockMvc.perform(get("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isForbidden());

        // 5. Customer user missing linked customerId receives 403 Forbidden
        BankUser unlinkedCustomer = buildUser(22L, "unlinked.cust", UserRole.CUSTOMER, 1L, true);
        when(userDetailsService.loadUserByUsername("unlinked.cust"))
                .thenReturn(new BankUserDetails(unlinkedCustomer));
        String unlinkedToken = jwtService.generateToken(unlinkedCustomer);
        mockMvc.perform(get("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + unlinkedToken))
                .andExpect(status().isForbidden());

        // 6. Underlying database failure returns structured 500 rather than hiding exception
        when(accountOpeningRequestService.getOwnRequests(77L))
                .thenThrow(new InvalidDataAccessResourceUsageException("relation \"account_opening_requests\" does not exist"));
        mockMvc.perform(get("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.status").value(500));

        // 7. Unverified CUSTOMER JWT must be rejected with 401 on protected customer endpoints
        BankUser unverifiedCust = buildCustomerUser(25L, "unverified.cust", 88L, 1L);
        unverifiedCust.setEmailVerified(false);
        when(userDetailsService.loadUserByUsername("unverified.cust"))
                .thenReturn(new BankUserDetails(unverifiedCust));
        String unverifiedToken = jwtService.generateToken(unverifiedCust);
        mockMvc.perform(get("/api/customer/account-requests")
                        .header("Authorization", "Bearer " + unverifiedToken))
                .andExpect(status().isUnauthorized());

        // 8. Email OTP send endpoint must reject malformed email addresses (400 Bad Request)
        for (String badEmail : new String[]{"tanisha@", "tanisha.com", "tanisha@gmail", "@gmail.com"}) {
            mockMvc.perform(post("/api/auth/customer/email-otp/send")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\":\"" + badEmail + "\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.validationErrors.email").value("Enter a valid email address"));
        }

        when(emailVerificationService.sendSignupOtp(any(SendEmailOtpRequest.class)))
                .thenReturn(new EmailOtpSendResponse("Verification code sent.", "t***@example.com", 600L, 60L));
        mockMvc.perform(post("/api/auth/customer/email-otp/send")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"tanisha@example.com\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.expiresInSeconds").value(600));
    }

    private BankUser buildCustomerUser(Long id, String username, Long customerId, long tokenVersion) {
        Customer c = new Customer();
        c.setId(customerId);
        BankUser user = buildUser(id, username, UserRole.CUSTOMER, tokenVersion, true);
        user.setCustomer(c);
        return user;
    }

    private BankUser buildUser(Long id, String username, UserRole role, long tokenVersion, boolean enabled) {
        BankUser user = new BankUser();
        user.setId(id);
        user.setUsername(username);
        user.setFullName("BankCore Test User");
        user.setEmail(username + "@bankcore.local");
        user.setPasswordHash("bcrypt-hash");
        user.setRole(role);
        user.setTokenVersion(tokenVersion);
        user.setEnabled(enabled);
        user.setEmailVerified(true);
        return user;
    }
}
