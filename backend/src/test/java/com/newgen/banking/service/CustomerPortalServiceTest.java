package com.newgen.banking.service;

import com.newgen.banking.dto.AccountRequest;
import com.newgen.banking.dto.AccountResponse;
import com.newgen.banking.dto.CustomerOpenAccountRequest;
import com.newgen.banking.dto.CustomerRequest;
import com.newgen.banking.dto.CustomerResponse;
import com.newgen.banking.dto.DepositRequest;
import com.newgen.banking.dto.TransactionDetailResponse;
import com.newgen.banking.dto.TransactionResponse;
import com.newgen.banking.dto.TransferRequest;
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
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.BankTransactionRepository;
import com.newgen.banking.repository.BankUserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CustomerPortalServiceTest {

    @Mock private BankUserRepository bankUserRepository;
    @Mock private AccountRepository accountRepository;
    @Mock private BankTransactionRepository bankTransactionRepository;
    @Mock private CustomerService customerService;
    @Mock private AccountService accountService;
    @Mock private TransactionService transactionService;
    @Mock private TransactionQueryService transactionQueryService;

    private CustomerPortalService service;

    @BeforeEach
    void setUp() {
        service = new CustomerPortalService(
                bankUserRepository,
                accountRepository,
                bankTransactionRepository,
                customerService,
                accountService,
                transactionService,
                transactionQueryService
        );
    }

    @Test
    void getAndUpdateProfile_ShouldScopeToLinkedCustomerAndSyncUser() {
        BankUser user = buildUser(10L, "cust.one", "old@example.com");
        CustomerResponse updated = new CustomerResponse(
                10L, "Updated Customer", "new@example.com", "9876543210", LocalDateTime.now());

        when(bankUserRepository.findByUsernameIgnoreCase("cust.one")).thenReturn(Optional.of(user));
        when(bankUserRepository.existsByEmailIgnoreCase("new@example.com")).thenReturn(false);
        when(customerService.updateCustomer(eq(10L), any(CustomerRequest.class))).thenReturn(updated);

        CustomerResponse result = service.updateProfile(
                10L, "cust.one", new CustomerRequest("Updated Customer", "new@example.com", "9876543210"));

        assertEquals("new@example.com", result.email());
        assertEquals("new@example.com", user.getEmail());
        assertEquals("Updated Customer", user.getFullName());
        verify(bankUserRepository).save(user);
    }

    @Test
    void updateProfile_ShouldRejectEmailTakenByAnotherUser() {
        BankUser user = buildUser(10L, "cust.one", "old@example.com");
        when(bankUserRepository.findByUsernameIgnoreCase("cust.one")).thenReturn(Optional.of(user));
        when(bankUserRepository.existsByEmailIgnoreCase("taken@example.com")).thenReturn(true);

        assertThrows(DuplicateResourceException.class, () ->
                service.updateProfile(
                        10L, "cust.one", new CustomerRequest("Name", "taken@example.com", "9876543210")));
        verifyNoInteractions(customerService);
    }

    @Test
    void openAndGetAccount_ShouldEnforceOwnershipAndRejectForeignAccounts() {
        Account ownAccount = buildAccount(101L, 10L);
        Account foreignAccount = buildAccount(202L, 99L);

        when(accountRepository.findWithCustomerById(101L)).thenReturn(Optional.of(ownAccount));
        when(accountRepository.findWithCustomerById(202L)).thenReturn(Optional.of(foreignAccount));
        when(accountService.createAccount(any(AccountRequest.class)))
                .thenReturn(new AccountResponse(101L, "NG1000000101", 10L, "Owner",
                        AccountType.SAVINGS, BigDecimal.TEN, AccountStatus.ACTIVE,
                        LocalDateTime.now(), LocalDateTime.now()));

        AccountResponse opened = service.openOwnAccount(
                10L, new CustomerOpenAccountRequest(AccountType.SAVINGS, BigDecimal.TEN));
        assertEquals(10L, opened.customerId());

        AccountResponse owned = service.getOwnAccount(10L, 101L);
        assertEquals(101L, owned.id());

        assertThrows(AccessDeniedException.class, () -> service.getOwnAccount(10L, 202L));
        assertThrows(AccessDeniedException.class, () -> service.getOwnAccount(10L, 9999L));
    }

    @Test
    void transactions_ShouldAllowOwnedAccountsAndRejectForeignSourceOrAccount() {
        Account ownAccount = buildAccount(101L, 10L);
        Account foreignAccount = buildAccount(202L, 99L);
        when(accountRepository.findWithCustomerById(101L)).thenReturn(Optional.of(ownAccount));
        when(accountRepository.findWithCustomerById(202L)).thenReturn(Optional.of(foreignAccount));

        TransactionResponse txResp = new TransactionResponse(
                1L, "TXN-OWN-1", TransactionType.TRANSFER, new BigDecimal("50.00"),
                101L, "NG1000000101", 202L, "NG1000000202",
                TransactionStatus.SUCCESS, "Transfer", null, LocalDateTime.now());
        when(transactionService.transfer(any(TransferRequest.class))).thenReturn(txResp);

        // Customer 10 CAN transfer from own account 101 to destination 202
        TransactionResponse transferred = service.transferFromOwnAccount(
                10L, new TransferRequest("TXN-OWN-1", 101L, 202L, new BigDecimal("50.00"), "Transfer"));
        assertEquals("TXN-OWN-1", transferred.transactionId());

        // Customer 10 CANNOT deposit/withdraw/transfer using foreign source account 202
        assertThrows(AccessDeniedException.class, () ->
                service.depositToOwnAccount(10L, new DepositRequest("TXN-X1", 202L, BigDecimal.TEN, "No")));
        assertThrows(AccessDeniedException.class, () ->
                service.withdrawFromOwnAccount(10L, new WithdrawalRequest("TXN-X2", 202L, BigDecimal.TEN, "No")));
        assertThrows(AccessDeniedException.class, () ->
                service.transferFromOwnAccount(10L, new TransferRequest("TXN-X3", 202L, 101L, BigDecimal.TEN, "No")));
    }

    @Test
    void getOwnTransactionDetails_ShouldAllowParticipantAndRejectThirdParty() {
        Account acctA = buildAccount(101L, 10L);
        Account acctB = buildAccount(202L, 99L);
        Account acctC = buildAccount(303L, 88L);

        BankTransaction participantTx = new BankTransaction();
        participantTx.setTransactionId("TXN-PARTICIPANT");
        participantTx.setSourceAccount(acctB);
        participantTx.setDestinationAccount(acctA);

        BankTransaction thirdPartyTx = new BankTransaction();
        thirdPartyTx.setTransactionId("TXN-OTHER");
        thirdPartyTx.setSourceAccount(acctB);
        thirdPartyTx.setDestinationAccount(acctC);

        when(bankTransactionRepository.findWithAccountsAndCustomersByTransactionId("TXN-PARTICIPANT"))
                .thenReturn(Optional.of(participantTx));
        when(bankTransactionRepository.findWithAccountsAndCustomersByTransactionId("TXN-OTHER"))
                .thenReturn(Optional.of(thirdPartyTx));
        when(transactionQueryService.getTransactionDetails("TXN-PARTICIPANT"))
                .thenReturn(new TransactionDetailResponse(
                        1L, "TXN-PARTICIPANT", TransactionType.TRANSFER, BigDecimal.TEN,
                        202L, "NG202", 101L, "NG101",
                        TransactionStatus.SUCCESS, "Credit", null, null, 2L, "http", LocalDateTime.now(), List.of()));

        TransactionDetailResponse detail = service.getOwnTransactionDetails(10L, "TXN-PARTICIPANT");
        assertEquals("TXN-PARTICIPANT", detail.transactionId());

        assertThrows(AccessDeniedException.class, () ->
                service.getOwnTransactionDetails(10L, "TXN-OTHER"));
    }

    private BankUser buildUser(Long customerId, String username, String email) {
        Customer customer = new Customer();
        customer.setId(customerId);
        BankUser user = new BankUser();
        user.setId(1L);
        user.setUsername(username);
        user.setFullName("Original Name");
        user.setEmail(email);
        user.setRole(UserRole.CUSTOMER);
        user.setCustomer(customer);
        return user;
    }

    private Account buildAccount(Long accountId, Long customerId) {
        Customer c = new Customer();
        c.setId(customerId);
        Account a = new Account();
        a.setId(accountId);
        a.setAccountNumber("NG1000000" + accountId);
        a.setCustomer(c);
        a.setAccountType(AccountType.SAVINGS);
        a.setBalance(new BigDecimal("1000.00"));
        a.setStatus(AccountStatus.ACTIVE);
        return a;
    }
}
