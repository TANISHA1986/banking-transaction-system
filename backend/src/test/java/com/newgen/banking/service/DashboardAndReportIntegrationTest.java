package com.newgen.banking.service;

import com.newgen.banking.dto.AccountRequest;
import com.newgen.banking.dto.AccountResponse;
import com.newgen.banking.dto.CustomerRequest;
import com.newgen.banking.dto.CustomerResponse;
import com.newgen.banking.dto.DashboardSummaryResponse;
import com.newgen.banking.dto.DepositRequest;
import com.newgen.banking.dto.ReportDtos.CustomerHistoryRow;
import com.newgen.banking.dto.ReportDtos.DailyVolumeRow;
import com.newgen.banking.dto.ReportDtos.FailedByReasonRow;
import com.newgen.banking.dto.ReportDtos.HighActivityAccountRow;
import com.newgen.banking.dto.ReportDtos.TopAccountVolumeRow;
import com.newgen.banking.dto.TransferRequest;
import com.newgen.banking.dto.WithdrawalRequest;
import com.newgen.banking.entity.AccountStatus;
import com.newgen.banking.entity.AccountType;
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
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.sql.Connection;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * PostgreSQL integration tests verifying {@link DashboardService} and {@link ReportService}
 * (including native analytical SQL queries) exclusively against {@code banking_test_db}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestSecurityMockMvcConfig.class)
@WithMockUser(username = "integration-admin", roles = "ADMIN")
class DashboardAndReportIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private DataSource dataSource;
    @Autowired private DashboardService dashboardService;
    @Autowired private ReportService reportService;
    @Autowired private CustomerService customerService;
    @Autowired private AccountService accountService;
    @Autowired private TransactionService transactionService;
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
    void dashboardSummary_ShouldReturnZeroedMetricsWhenDatabaseIsEmpty() {
        DashboardSummaryResponse summary = dashboardService.getSummary(null, null);

        assertEquals(0L, summary.totalCustomers());
        assertEquals(0L, summary.totalAccounts());
        assertEquals(0L, summary.totalTransactions());
        assertEquals(0, BigDecimal.ZERO.compareTo(summary.totalDepositAmount()));
        assertTrue(summary.dailyTrends().isEmpty());
        assertTrue(summary.recentTransactions().isEmpty());
        assertTrue(summary.recentFailures().isEmpty());
        assertTrue(summary.topActiveAccounts().isEmpty());
    }

    @Test
    void dashboardAndAllFiveReports_ShouldExecuteAccuratelyAgainstPostgresql() throws Exception {
        CustomerResponse cust1 = customerService.createCustomer(
                new CustomerRequest("Aarav Sharma", "aarav.dash@example.com", "9876543210"));
        CustomerResponse cust2 = customerService.createCustomer(
                new CustomerRequest("Priya Patel", "priya.dash@example.com", "9876543211"));

        AccountResponse acc1 = accountService.createAccount(
                new AccountRequest(cust1.id(), AccountType.SAVINGS, new BigDecimal("10000.00")));
        AccountResponse acc2 = accountService.createAccount(
                new AccountRequest(cust1.id(), AccountType.CURRENT, new BigDecimal("5000.00")));
        AccountResponse acc3 = accountService.createAccount(
                new AccountRequest(cust2.id(), AccountType.SAVINGS, new BigDecimal("2000.00")));
        AccountResponse frozenAcc = accountService.createAccount(
                new AccountRequest(cust2.id(), AccountType.SAVINGS, new BigDecimal("1000.00")));
        accountService.updateAccountStatus(frozenAcc.id(), AccountStatus.FROZEN);

        // Execute real committed operations
        transactionService.deposit(new DepositRequest("INT-DEP-1", acc1.id(), new BigDecimal("4000.00"), "Salary"));
        transactionService.withdraw(new WithdrawalRequest("INT-WDR-1", acc1.id(), new BigDecimal("1500.00"), "ATM"));
        // Intra-customer transfer (cust1: acc1 -> acc2)
        transactionService.transfer(new TransferRequest("INT-TRF-1", acc1.id(), acc2.id(), new BigDecimal("2000.00"), "Internal sweep"));
        // Inter-customer transfer (cust1 -> cust2)
        transactionService.transfer(new TransferRequest("INT-TRF-2", acc2.id(), acc3.id(), new BigDecimal("1000.00"), "Vendor payment"));

        // Trigger two INSUFFICIENT_BALANCE failures and one INACTIVE_ACCOUNT failure for grouping verification
        assertThrows(InsufficientBalanceException.class, () ->
                transactionService.withdraw(new WithdrawalRequest("INT-FAIL-1", acc3.id(), new BigDecimal("99000.00"), "Overdraw 1")));
        assertThrows(InsufficientBalanceException.class, () ->
                transactionService.withdraw(new WithdrawalRequest("INT-FAIL-2", acc1.id(), new BigDecimal("99500.00"), "Overdraw 2")));
        assertThrows(InactiveAccountException.class, () ->
                transactionService.deposit(new DepositRequest("INT-REJ-1", frozenAcc.id(), new BigDecimal("500.00"), "Frozen deposit")));

        // Verify Dashboard summary via HTTP & Service including category-wise grouped failures
        LocalDate today = LocalDate.now();
        mockMvc.perform(get("/api/dashboard/summary")
                        .param("fromDate", today.toString())
                        .param("toDate", today.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCustomers").value(2))
                .andExpect(jsonPath("$.totalAccounts").value(4))
                .andExpect(jsonPath("$.activeAccounts").value(3))
                .andExpect(jsonPath("$.frozenAccounts").value(1))
                .andExpect(jsonPath("$.totalTransactions").value(7))
                .andExpect(jsonPath("$.successfulTransactions").value(4))
                .andExpect(jsonPath("$.failedTransactions").value(2))
                .andExpect(jsonPath("$.rejectedTransactions").value(1))
                .andExpect(jsonPath("$.totalFailedCategoryCount").value(3))
                .andExpect(jsonPath("$.failedCategories[0].errorCategory").value("INSUFFICIENT_BALANCE"))
                .andExpect(jsonPath("$.failedCategories[0].transactionCount").value(2))
                .andExpect(jsonPath("$.failedCategories[1].errorCategory").value("INACTIVE_ACCOUNT"))
                .andExpect(jsonPath("$.failedCategories[1].transactionCount").value(1))
                .andExpect(jsonPath("$.totalDepositAmount").value(4000.00))
                .andExpect(jsonPath("$.totalWithdrawalAmount").value(1500.00))
                .andExpect(jsonPath("$.totalTransferAmount").value(3000.00));

        // Verify /api/reports/failed-by-category endpoint and date-filter exclusion
        mockMvc.perform(get("/api/reports/failed-by-category")
                        .param("fromDate", today.toString())
                        .param("toDate", today.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalFailedTransactions").value(3))
                .andExpect(jsonPath("$.categories.length()").value(2));

        mockMvc.perform(get("/api/reports/failed-by-category")
                        .param("fromDate", today.plusDays(10).toString())
                        .param("toDate", today.plusDays(11).toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalFailedTransactions").value(0))
                .andExpect(jsonPath("$.categories.length()").value(0));

        // Future window returns zero transactions while retaining customer/account counts
        DashboardSummaryResponse futureSummary = dashboardService.getSummary(today.plusDays(5), today.plusDays(6));
        assertEquals(2L, futureSummary.totalCustomers());
        assertEquals(0L, futureSummary.totalTransactions());
        assertEquals(0L, futureSummary.totalFailedCategoryCount());
        assertTrue(futureSummary.failedCategories().isEmpty());

        // Report 1: Top accounts by volume
        List<TopAccountVolumeRow> topAccounts = reportService.getTopAccountsByVolume(5);
        assertEquals(3, topAccounts.size());
        assertEquals(acc1.accountNumber(), topAccounts.get(0).accountNumber());
        assertEquals(3L, topAccounts.get(0).totalTransactions());

        // Report 2: Failed transactions grouped by reason
        List<FailedByReasonRow> failedRows = reportService.getFailedTransactionsByReason();
        assertEquals(3, failedRows.size());

        // Report 3: Daily volume by type
        List<DailyVolumeRow> dailyRows = reportService.getDailyVolumeByType(today, today);
        assertEquals(3, dailyRows.size());

        // Report 4: High activity accounts (> 2 successful transactions -> acc1 has 3) + custom validation
        List<HighActivityAccountRow> highActivity = reportService.getAccountsWithMoreThanNTransactions(2);
        assertEquals(1, highActivity.size());
        assertEquals(acc1.accountNumber(), highActivity.get(0).accountNumber());
        assertEquals(3L, highActivity.get(0).transactionCount());

        mockMvc.perform(get("/api/reports/high-activity-accounts").param("minTxCount", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
        mockMvc.perform(get("/api/reports/high-activity-accounts").param("minTxCount", "0"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/reports/high-activity-accounts").param("minTxCount", "-3"))
                .andExpect(status().isBadRequest());

        // Report 5: Customer history — intra-customer transfer INT-TRF-1 must appear ONCE (deduped via UNION)
        List<CustomerHistoryRow> cust1History = reportService.getCustomerTransactionHistory(cust1.id());
        assertEquals(4, cust1History.size());
        assertEquals(1L, cust1History.stream().filter(r -> "INT-TRF-1".equals(r.transactionId())).count());

        List<CustomerHistoryRow> cust2History = reportService.getCustomerTransactionHistory(cust2.id());
        assertEquals(3, cust2History.size());
        CustomerHistoryRow failedRow = cust2History.stream()
                .filter(r -> "INT-FAIL-1".equals(r.transactionId()))
                .findFirst()
                .orElseThrow();
        assertEquals("INSUFFICIENT_BALANCE", failedRow.failureCategory());

        mockMvc.perform(get("/api/reports/top-accounts").param("limit", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].accountNumber").value(acc1.accountNumber()));

        mockMvc.perform(get("/api/reports/customer-history/" + cust1.id()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(4));
    }
}
