package com.newgen.banking.service;

import com.newgen.banking.dto.ReportDtos.FailedCategoryAnalyticsResponse;
import com.newgen.banking.dto.ReportDtos.HighActivityAccountRow;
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
    void getAccountsWithMoreThanNTransactions_ShouldRejectInvalidThresholds() {
        assertThrows(IllegalArgumentException.class, () ->
                reportService.getAccountsWithMoreThanNTransactions(-1));
        assertThrows(IllegalArgumentException.class, () ->
                reportService.getAccountsWithMoreThanNTransactions(0));
        assertThrows(IllegalArgumentException.class, () ->
                reportService.getAccountsWithMoreThanNTransactions(ReportService.MAX_HIGH_ACTIVITY_THRESHOLD + 1));
    }

    @Test
    void getAccountsWithMoreThanNTransactions_ShouldBindCustomPositiveThreshold() {
        Query nativeQuery = mock(Query.class);
        when(entityManager.createNativeQuery(anyString())).thenReturn(nativeQuery);
        when(nativeQuery.setParameter(eq("minTxCount"), eq(15))).thenReturn(nativeQuery);
        Object[] row = new Object[]{
                2L, "NG1000000002", "CURRENT", "Priya Patel", "priya@example.com",
                new BigDecimal("45000.00"), 19L, new BigDecimal("95000.00")
        };
        when(nativeQuery.getResultList()).thenReturn(List.<Object[]>of(row));

        List<HighActivityAccountRow> results = reportService.getAccountsWithMoreThanNTransactions(15);

        assertEquals(1, results.size());
        assertEquals(19L, results.get(0).transactionCount());
    }

    @Test
    void getFailedTransactionsByCategory_ShouldGroupCategoriesAndHandleEmptyResults() {
        Query nativeQuery = mock(Query.class);
        when(entityManager.createNativeQuery(anyString())).thenReturn(nativeQuery);
        when(nativeQuery.getResultList()).thenReturn(List.<Object[]>of(
                new Object[]{"INSUFFICIENT_BALANCE", 3L, new BigDecimal("15000.00"), new BigDecimal("75.00")},
                new Object[]{"INACTIVE_ACCOUNT", 1L, new BigDecimal("500.00"), new BigDecimal("25.00")}
        ));

        FailedCategoryAnalyticsResponse populated = reportService.getFailedTransactionsByCategory(null, null);
        assertEquals(4L, populated.totalFailedTransactions());
        assertEquals(2, populated.categories().size());
        assertEquals("INSUFFICIENT_BALANCE", populated.categories().get(0).errorCategory());

        when(nativeQuery.getResultList()).thenReturn(List.of());
        FailedCategoryAnalyticsResponse empty = reportService.getFailedTransactionsByCategory(null, null);
        assertEquals(0L, empty.totalFailedTransactions());
        assertEquals(0, empty.categories().size());
    }

    @Test
    void getCustomerTransactionHistory_ShouldThrowNotFound_WhenCustomerMissing() {
        when(customerRepository.existsById(404L)).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () ->
                reportService.getCustomerTransactionHistory(404L));
    }
}
