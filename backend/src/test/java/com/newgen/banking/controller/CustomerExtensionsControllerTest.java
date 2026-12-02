package com.newgen.banking.controller;

import com.newgen.banking.dto.CustomerRequest;
import com.newgen.banking.dto.CustomerResponse;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.exception.GlobalExceptionHandler;
import com.newgen.banking.exception.ResourceNotFoundException;
import com.newgen.banking.service.CustomerService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDateTime;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(CustomerController.class)
@Import(GlobalExceptionHandler.class)
class CustomerExtensionsControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private CustomerService customerService;

    @Test
    void updateCustomer_ShouldReturn200_WhenValid() throws Exception {
        CustomerResponse updated = new CustomerResponse(
                3L, "Priya Nair", "priya.nair@example.com", "9811223344", LocalDateTime.of(2026, 11, 25, 12, 0));
        when(customerService.updateCustomer(eq(3L), any(CustomerRequest.class))).thenReturn(updated);

        mockMvc.perform(put("/api/customers/3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Priya Nair",
                                  "email": "priya.nair@example.com",
                                  "phone": "9811223344"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(3))
                .andExpect(jsonPath("$.fullName").value("Priya Nair"));
    }

    @Test
    void updateCustomer_ShouldReturn409_WhenEmailConflicts() throws Exception {
        when(customerService.updateCustomer(eq(3L), any(CustomerRequest.class)))
                .thenThrow(new DuplicateResourceException("Customer with email 'dup@example.com' already exists"));

        mockMvc.perform(put("/api/customers/3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Priya Nair",
                                  "email": "dup@example.com",
                                  "phone": "9811223344"
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409));
    }

    @Test
    void updateCustomer_ShouldReturn404_WhenCustomerMissing() throws Exception {
        when(customerService.updateCustomer(eq(99L), any(CustomerRequest.class)))
                .thenThrow(new ResourceNotFoundException("Customer not found with ID: 99"));

        mockMvc.perform(put("/api/customers/99")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Ghost",
                                  "email": "ghost@example.com",
                                  "phone": "9811223344"
                                }
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void getPagedCustomers_ShouldForwardSearchParam() throws Exception {
        PagedResponse<CustomerResponse> paged = new PagedResponse<>(
                List.of(new CustomerResponse(1L, "Aarav Sharma", "aarav@example.com", "9876543210",
                        LocalDateTime.of(2026, 11, 25, 10, 0))),
                0, 10, 1, 1, true, true
        );
        when(customerService.getCustomers(0, 10, "id", "asc", "aarav")).thenReturn(paged);

        mockMvc.perform(get("/api/customers/paged")
                        .param("page", "0")
                        .param("size", "10")
                        .param("sortBy", "id")
                        .param("sortDir", "asc")
                        .param("search", "aarav"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].fullName").value("Aarav Sharma"))
                .andExpect(jsonPath("$.totalElements").value(1));
    }
}
