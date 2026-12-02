package com.newgen.banking.service;

import com.newgen.banking.dto.CustomerRequest;
import com.newgen.banking.dto.CustomerResponse;
import com.newgen.banking.dto.PagedResponse;
import com.newgen.banking.entity.Customer;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.exception.ResourceNotFoundException;
import com.newgen.banking.repository.CustomerRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CustomerExtensionsServiceTest {

    @Mock
    private CustomerRepository customerRepository;

    @InjectMocks
    private CustomerService customerService;

    @Test
    void updateCustomer_ShouldNormalizeFieldsAndPersist_WhenEmailIsUnique() {
        Customer existing = buildCustomer(5L, "Old Name", "old@example.com", "9876543210");
        when(customerRepository.findById(5L)).thenReturn(Optional.of(existing));
        when(customerRepository.existsByEmailIgnoreCaseAndIdNot("new.email@example.com", 5L)).thenReturn(false);
        when(customerRepository.save(any(Customer.class))).thenAnswer(inv -> inv.getArgument(0));

        CustomerResponse updated = customerService.updateCustomer(
                5L,
                new CustomerRequest("  Aarav Mehta ", "  NEW.EMAIL@Example.COM ", "9988776655")
        );

        assertEquals(5L, updated.id());
        assertEquals("Aarav Mehta", updated.fullName());
        assertEquals("new.email@example.com", updated.email());
        assertEquals("9988776655", updated.phone());
    }

    @Test
    void updateCustomer_ShouldThrowDuplicateResource_WhenEmailBelongsToAnotherCustomer() {
        Customer existing = buildCustomer(5L, "Aarav Mehta", "aarav@example.com", "9876543210");
        when(customerRepository.findById(5L)).thenReturn(Optional.of(existing));
        when(customerRepository.existsByEmailIgnoreCaseAndIdNot("taken@example.com", 5L)).thenReturn(true);

        assertThrows(DuplicateResourceException.class, () ->
                customerService.updateCustomer(5L, new CustomerRequest("Aarav Mehta", "taken@example.com", "9876543210")));
    }

    @Test
    void updateCustomer_ShouldThrowNotFound_WhenCustomerDoesNotExist() {
        when(customerRepository.findById(999L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () ->
                customerService.updateCustomer(999L, new CustomerRequest("Aarav Mehta", "aarav@example.com", "9876543210")));
    }

    @Test
    @SuppressWarnings("unchecked")
    void getCustomersWithSearch_ShouldUseSpecificationFilter() {
        Customer customer = buildCustomer(1L, "Aarav Sharma", "aarav@example.com", "9876543210");
        when(customerRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(customer)));

        PagedResponse<CustomerResponse> page = customerService.getCustomers(0, 10, "id", "asc", "aarav");

        assertEquals(1, page.content().size());
        assertEquals("Aarav Sharma", page.content().get(0).fullName());
        verify(customerRepository).findAll(any(Specification.class), any(Pageable.class));
    }

    private Customer buildCustomer(Long id, String fullName, String email, String phone) {
        Customer customer = new Customer();
        customer.setId(id);
        customer.setFullName(fullName);
        customer.setEmail(email);
        customer.setPhone(phone);
        customer.setCreatedAt(LocalDateTime.of(2026, 11, 25, 10, 0));
        return customer;
    }
}
