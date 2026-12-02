package com.newgen.banking.service;

import com.newgen.banking.dto.ReportDtos.TopAccountVolumeRow;
import com.newgen.banking.exception.ResourceNotFoundException;
import com.newgen.banking.repository.CustomerRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ReportServiceTest {

    @Mock
    private EntityManager entityManager;

    @Mock
    private CustomerRepository customerRepository;

    @InjectMocks
    private ReportService reportService;

    @Test
    void getTopAccountsByVolume_ShouldRejectInvalidLimit() {
        assertThrows(IllegalArgumentException.class, () -> reportService.getTopAccountsByVolume(0));
        assertThrows(IllegalArgumentException.class, () -> reportService.getTopAccountsByVolume(101));
    }

    @Test
    void getTopAccountsByVolume_ShouldMapNativeQueryRows() {
        Query nativeQuery = mock(Query.class);
        when(entityManager.createNativeQuery(anyString())).thenReturn(nativeQuery);
        when(nativeQuery.setParameter(eq("limit"), anyInt())).thenReturn(nativeQuery);
        Object[] row = new Object[]{
                1L, "NG1000000001", "SAVINGS", "ACTIVE", "Aarav Sharma",
                new BigDecimal("12500.00"), 12L, new BigDecimal("60000.00")
        };
        when(nativeQuery.getResultList()).thenReturn(List.<Object[]>of(row));

        List<TopAccountVolumeRow> results = reportService.getTopAccountsByVolume(10);

        assertEquals(1, results.size());
        assertEquals("NG1000000001", results.get(0).accountNumber());
        assertEquals(12L, results.get(0).totalTransactions());
        assertEquals(new BigDecimal("60000.00"), results.get(0).totalMonetaryVolume());
    }

    @Test
    void getDailyVolumeByType_ShouldRejectInvertedDateRange() {
        assertThrows(IllegalArgumentException.class, () ->
                reportService.getDailyVolumeByType(LocalDate.of(2026, 12, 5), LocalDate.of(2026, 12, 1)));
    }

    @Test
    void getAccountsWithMoreThanNTransactions_ShouldRejectNegativeThreshold() {
        assertThrows(IllegalArgumentException.class, () ->
                reportService.getAccountsWithMoreThanNTransactions(-1));
    }

    @Test
    void getCustomerTransactionHistory_ShouldThrowNotFound_WhenCustomerMissing() {
        when(customerRepository.existsById(404L)).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () ->
                reportService.getCustomerTransactionHistory(404L));
    }
}
