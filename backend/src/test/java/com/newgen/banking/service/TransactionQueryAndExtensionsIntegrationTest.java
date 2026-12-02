package com.newgen.banking.service;

import com.newgen.banking.dto.AccountRequest;
import com.newgen.banking.dto.AccountResponse;
import com.newgen.banking.dto.CustomerRequest;
import com.newgen.banking.dto.CustomerResponse;
import com.newgen.banking.dto.DepositRequest;
import com.newgen.banking.dto.FailedTransactionDetailResponse;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.dto.TransactionDetailResponse;
import com.newgen.banking.dto.TransferRequest;
import com.newgen.banking.dto.WithdrawalRequest;
import com.newgen.banking.entity.AccountStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.TransactionStatus;
import com.newgen.banking.entity.TransactionType;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.exception.InactiveAccountException;
import com.newgen.banking.exception.InsufficientBalanceException;
import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.BankTransactionRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.repository.FailedTransactionRepository;
import com.newgen.banking.repository.TransactionAuditRepository;
import com.newgen.banking.security.TestSecurityMockMvcConfig;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.sql.Connection;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * PostgreSQL integration tests verifying {@link TransactionQueryService},
 * {@link CustomerService} update/search, and {@link AccountService} filtering
 * exclusively against {@code banking_test_db}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestSecurityMockMvcConfig.class)
@WithMockUser(username = "integration-admin", roles = "ADMIN")
class TransactionQueryAndExtensionsIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private DataSource dataSource;
    @Autowired private CustomerService customerService;
    @Autowired private AccountService accountService;
    @Autowired private TransactionService transactionService;
    @Autowired private TransactionQueryService transactionQueryService;
    @Autowired private TransactionAuditRepository transactionAuditRepository;
    @Autowired private FailedTransactionRepository failedTransactionRepository;
    @Autowired private BankTransactionRepository bankTransactionRepository;
    @Autowired private AccountRepository accountRepository;
    @Autowired private CustomerRepository customerRepository;
    @Autowired private TransactionTemplate transactionTemplate;

    @BeforeEach
    void verifyTestDbAndClean() throws Exception {
        try (Connection conn = dataSource.getConnection()) {
            String url = conn.getMetaData().getURL();
            assertTrue(url.contains("banking_test_db"),
                    "Integration tests must run exclusively on banking_test_db, found: " + url);
        }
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
            accountRepository.deleteAllInBatch();
            customerRepository.deleteAllInBatch();
        });
    }

    @Test
    void customerUpdateAndSearch_ShouldPersistAndFilterInPostgresql() throws Exception {
        CustomerResponse c1 = customerService.createCustomer(
                new CustomerRequest("Rohan Verma", "rohan.verma@example.com", "9811111111"));
        CustomerResponse c2 = customerService.createCustomer(
                new CustomerRequest("Ananya Iyer", "ananya.iyer@example.com", "9822222222"));

        // Update c1 with normalized fields via HTTP PUT
        mockMvc.perform(put("/api/customers/" + c1.id())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "  Rohan K. Verma ",
                                  "email": "ROHAN.K@Example.COM",
                                  "phone": "9899999999"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Rohan K. Verma"))
                .andExpect(jsonPath("$.email").value("rohan.k@example.com"));

        // Updating c1 with c2's email must throw 409 conflict
        assertThrows(DuplicateResourceException.class, () ->
                customerService.updateCustomer(c1.id(),
                        new CustomerRequest("Rohan K. Verma", "ananya.iyer@example.com", "9899999999")));

        // Search by name, email, and numeric ID
        assertEquals(1, customerService.getCustomers(0, 10, "id", "asc", "rohan.k").content().size());
        assertEquals(1, customerService.getCustomers(0, 10, "id", "asc", "Ananya").content().size());
        assertEquals(c2.id(), customerService.getCustomers(0, 10, "id", "asc", String.valueOf(c2.id()))
                .content().get(0).id());

        mockMvc.perform(get("/api/customers/paged").param("search", "ananya"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].email").value("ananya.iyer@example.com"));
    }

    @Test
    void accountFiltering_ShouldFilterBySearchStatusAndTypeInPostgresql() throws Exception {
        CustomerResponse c1 = customerService.createCustomer(
                new CustomerRequest("Meera Nair", "meera.filter@example.com", "9833333333"));
        CustomerResponse c2 = customerService.createCustomer(
                new CustomerRequest("Kabir Rao", "kabir.filter@example.com", "9844444444"));

        AccountResponse a1 = accountService.createAccount(
                new AccountRequest(c1.id(), AccountType.SAVINGS, new BigDecimal("5000.00")));
        AccountResponse a2 = accountService.createAccount(
                new AccountRequest(c1.id(), AccountType.CURRENT, new BigDecimal("12000.00")));
        AccountResponse a3 = accountService.createAccount(
                new AccountRequest(c2.id(), AccountType.CURRENT, new BigDecimal("9000.00")));

        accountService.updateAccountStatus(a2.id(), AccountStatus.FROZEN);
        accountService.updateAccountStatus(a3.id(), AccountStatus.INACTIVE);

        PagedResponse<AccountResponse> frozenCurrent = accountService.getAllAccounts(
                0, 20, "id", "asc", "Meera", AccountStatus.FROZEN, AccountType.CURRENT);
        assertEquals(1, frozenCurrent.totalElements());
        assertEquals(a2.accountNumber(), frozenCurrent.content().get(0).accountNumber());

        PagedResponse<AccountResponse> byNumber = accountService.getAllAccounts(
                0, 20, "id", "asc", a1.accountNumber(), null, null);
        assertEquals(1, byNumber.totalElements());

        mockMvc.perform(get("/api/accounts")
                        .param("search", "Kabir")
                        .param("status", "INACTIVE")
                        .param("accountType", "CURRENT"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].accountNumber").value(a3.accountNumber()));
    }

    @Test
    void transactionQueryService_ShouldFilterSearchInspectAuditsAndFailuresInPostgresql() throws Exception {
        CustomerResponse cust1 = customerService.createCustomer(
                new CustomerRequest("Dev Malhotra", "dev.qry@example.com", "9855555555"));
        CustomerResponse cust2 = customerService.createCustomer(
                new CustomerRequest("Neha Joshi", "neha.qry@example.com", "9866666666"));

        AccountResponse acc1 = accountService.createAccount(
                new AccountRequest(cust1.id(), AccountType.SAVINGS, new BigDecimal("10000.00")));
        AccountResponse acc2 = accountService.createAccount(
                new AccountRequest(cust2.id(), AccountType.SAVINGS, new BigDecimal("3000.00")));
        AccountResponse inactiveAcc = accountService.createAccount(
                new AccountRequest(cust2.id(), AccountType.CURRENT, new BigDecimal("100.00")));
        accountService.updateAccountStatus(inactiveAcc.id(), AccountStatus.INACTIVE);

        transactionService.deposit(new DepositRequest("QRY-DEP-1", acc1.id(), new BigDecimal("2500.00"), "Bonus credit"));
        transactionService.transfer(new TransferRequest("QRY-TRF-1", acc1.id(), acc2.id(), new BigDecimal("1200.00"), "Rent"));

        assertThrows(InsufficientBalanceException.class, () ->
                transactionService.withdraw(new WithdrawalRequest("QRY-FAIL-1", acc2.id(), new BigDecimal("50000.00"), "Overdraw")));
        assertThrows(InactiveAccountException.class, () ->
                transactionService.deposit(new DepositRequest("QRY-REJ-1", inactiveAcc.id(), new BigDecimal("500.00"), "Closed credit")));

        LocalDate today = LocalDate.now();
        PagedResponse<TransactionDetailResponse> transfers = transactionQueryService.searchTransactions(
                0, 20, "createdAt", "desc", "Rent", TransactionType.TRANSFER, TransactionStatus.SUCCESS,
                acc1.id(), cust1.id(), today, today);
        assertEquals(1, transfers.totalElements());
        assertEquals("QRY-TRF-1", transfers.content().get(0).transactionId());
        assertNotNull(transfers.content().get(0).threadName());

        TransactionDetailResponse failDetail = transactionQueryService.getTransactionDetails("QRY-FAIL-1");
        assertEquals("INSUFFICIENT_BALANCE", failDetail.errorCategory());
        assertFalse(failDetail.audits().isEmpty());

        PagedResponse<TransactionDetailResponse> cust2Txs =
                transactionQueryService.getTransactionsByCustomerId(cust2.id(), 0, 20, "createdAt", "desc");
        assertEquals(3, cust2Txs.totalElements());

        PagedResponse<FailedTransactionDetailResponse> failedOnly = transactionQueryService.searchFailedTransactions(
                0, 20, "desc", "INSUFFICIENT_BALANCE", "QRY-FAIL", today, today);
        assertEquals(1, failedOnly.totalElements());
        assertEquals("QRY-FAIL-1", failedOnly.content().get(0).transactionId());

        mockMvc.perform(get("/api/transactions/QRY-FAIL-1/details"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.errorCategory").value("INSUFFICIENT_BALANCE"))
                .andExpect(jsonPath("$.audits.length()").value(1));

        mockMvc.perform(get("/api/transactions/failed")
                        .param("errorCategory", "INACTIVE_ACCOUNT"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].transactionId").value("QRY-REJ-1"));
    }
}
