package com.newgen.banking.controller;

import com.newgen.banking.dto.AccountResponse;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.entity.AccountStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.exception.GlobalExceptionHandler;
import com.newgen.banking.service.AccountService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(AccountController.class)
@Import(GlobalExceptionHandler.class)
class AccountExtensionsControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AccountService accountService;

    @Test
    void getAllAccounts_ShouldForwardFilterParameters() throws Exception {
        PagedResponse<AccountResponse> paged = new PagedResponse<>(
                List.of(new AccountResponse(
                        1L, "NG1000000001", 10L, "Aarav Sharma",
                        AccountType.SAVINGS, new BigDecimal("10000.00"),
                        AccountStatus.ACTIVE,
                        LocalDateTime.of(2026, 11, 25, 11, 0),
                        LocalDateTime.of(2026, 11, 25, 11, 0))),
                0, 20, 1, 1, true, true
        );
        when(accountService.getAllAccounts(0, 20, "id", "asc", "NG100", AccountStatus.ACTIVE, AccountType.SAVINGS))
                .thenReturn(paged);

        mockMvc.perform(get("/api/accounts")
                        .param("search", "NG100")
                        .param("status", "ACTIVE")
                        .param("accountType", "SAVINGS"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].accountNumber").value("NG1000000001"))
                .andExpect(jsonPath("$.content[0].status").value("ACTIVE"));
    }

    @Test
    void getAllAccounts_ShouldReturn400_WhenStatusEnumInvalid() throws Exception {
        mockMvc.perform(get("/api/accounts")
                        .param("status", "UNKNOWN"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }
}
