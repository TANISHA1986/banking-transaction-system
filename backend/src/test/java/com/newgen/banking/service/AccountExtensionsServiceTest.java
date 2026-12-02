package com.newgen.banking.service;

import com.newgen.banking.dto.AccountResponse;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.entity.Account;
import com.newgen.banking.entity.AccountStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.repository.AccountRepository;
import com.newgen.banking.repository.CustomerRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AccountExtensionsServiceTest {

    @Mock
    private AccountRepository accountRepository;

    @Mock
    private CustomerRepository customerRepository;

    @InjectMocks
    private AccountService accountService;

    @Test
    @SuppressWarnings("unchecked")
    void getAllAccountsWithFilters_ShouldQuerySpecificationRepository() {
        Account account = buildAccount(1L, "NG1000000001", AccountStatus.FROZEN, AccountType.CURRENT);
        when(accountRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(account)));

        PagedResponse<AccountResponse> result = accountService.getAllAccounts(
                0, 20, "id", "asc", "NG100", AccountStatus.FROZEN, AccountType.CURRENT);

        assertEquals(1, result.content().size());
        assertEquals("NG1000000001", result.content().get(0).accountNumber());
        assertEquals(AccountStatus.FROZEN, result.content().get(0).status());
        verify(accountRepository).findAll(any(Specification.class), any(Pageable.class));
    }

    @Test
    void getAllAccountsWithoutFilters_ShouldDelegateToUnfilteredFindAll() {
        Account account = buildAccount(2L, "NG1000000002", AccountStatus.ACTIVE, AccountType.SAVINGS);
        when(accountRepository.findAll(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(account)));

        PagedResponse<AccountResponse> result = accountService.getAllAccounts(
                0, 20, "id", "asc", "   ", null, null);

        assertEquals(1, result.content().size());
        verify(accountRepository).findAll(any(Pageable.class));
    }

    private Account buildAccount(Long id, String accountNumber, AccountStatus status, AccountType type) {
        Customer customer = new Customer();
        customer.setId(10L);
        customer.setFullName("Aarav Sharma");
        customer.setEmail("aarav@example.com");

        Account account = new Account();
        account.setId(id);
        account.setAccountNumber(accountNumber);
        account.setCustomer(customer);
        account.setAccountType(type);
        account.setStatus(status);
        account.setBalance(new BigDecimal("25000.00"));
        account.setCreatedAt(LocalDateTime.of(2026, 11, 25, 11, 0));
        return account;
    }
}
