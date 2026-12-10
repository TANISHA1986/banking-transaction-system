package com.newgen.banking.service;

import com.newgen.banking.dto.DashboardSummaryResponse;
import com.newgen.banking.dto.DashboardSummaryResponse.DailyTrendPoint;
import com.newgen.banking.dto.DashboardSummaryResponse.FailedCategorySummaryItem;
import com.newgen.banking.dto.DashboardSummaryResponse.TypeDistributionItem;
import com.newgen.banking.dto.FailedTransactionDetailResponse;
import com.newgen.banking.dto.ReportDtos.FailedCategoryAnalyticsResponse;
import com.newgen.banking.dto.ReportDtos.TopAccountVolumeRow;
import com.newgen.banking.dto.TransactionDetailResponse;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static com.newgen.banking.service.ReportService.asString;
import static com.newgen.banking.service.ReportService.toBigDecimal;
import static com.newgen.banking.service.ReportService.toLocalDate;
import static com.newgen.banking.service.ReportService.toLongPrimitive;

/**
 * Computes real PostgreSQL aggregates for the BankCore dashboard.
 * Never fabricates placeholder numbers when the database is empty.
 */
@Service
public class DashboardService {

    private final EntityManager entityManager;
    private final TransactionQueryService transactionQueryService;
    private final ReportService reportService;

    public DashboardService(
            EntityManager entityManager,
            TransactionQueryService transactionQueryService,
            ReportService reportService) {
        this.entityManager = entityManager;
        this.transactionQueryService = transactionQueryService;
        this.reportService = reportService;
    }

    @Transactional(readOnly = true)
    public DashboardSummaryResponse getSummary(LocalDate fromDate, LocalDate toDate) {
        if (fromDate != null && toDate != null && fromDate.isAfter(toDate)) {
            throw new IllegalArgumentException("'from' date must not be after 'to' date");
        }

        long totalCustomers = queryScalarLong("SELECT COUNT(*) FROM customers");

        Object[] accountStats = (Object[]) entityManager.createNativeQuery("""
                SELECT
                    COUNT(*),
                    COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN status = 'FROZEN' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN status = 'INACTIVE' THEN 1 ELSE 0 END), 0)
                FROM accounts
                """).getSingleResult();

        long totalAccounts = toLongPrimitive(accountStats[0]);
        long activeAccounts = toLongPrimitive(accountStats[1]);
        long frozenAccounts = toLongPrimitive(accountStats[2]);
        long inactiveAccounts = toLongPrimitive(accountStats[3]);

        Object[] txStats = queryTxStats(fromDate, toDate);
        long totalTransactions = toLongPrimitive(txStats[0]);
        long successfulTransactions = toLongPrimitive(txStats[1]);
        long failedTransactions = toLongPrimitive(txStats[2]);
        long rejectedTransactions = toLongPrimitive(txStats[3]);
        BigDecimal totalDepositAmount = toBigDecimal(txStats[4]);
        BigDecimal totalWithdrawalAmount = toBigDecimal(txStats[5]);
        BigDecimal totalTransferAmount = toBigDecimal(txStats[6]);

        List<DailyTrendPoint> dailyTrends = queryDailyTrends(fromDate, toDate);
        List<TypeDistributionItem> typeDistribution = queryTypeDistribution(fromDate, toDate);

        List<TransactionDetailResponse> recentTransactions = transactionQueryService
                .searchTransactions(0, 8, "createdAt", "desc", null, null, null, null, null, fromDate, toDate)
                .content();
        List<FailedTransactionDetailResponse> recentFailures = transactionQueryService
                .searchFailedTransactions(0, 6, "desc", null, null, fromDate, toDate)
                .content();
        List<TopAccountVolumeRow> topActiveAccounts = reportService.getTopAccountsByVolume(5);
        FailedCategoryAnalyticsResponse failedByCategory = reportService.getFailedTransactionsByCategory(fromDate, toDate);
        List<FailedCategorySummaryItem> failedCategories = failedByCategory == null
                ? List.of()
                : failedByCategory.categories().stream()
                .map(c -> new FailedCategorySummaryItem(
                        c.errorCategory(),
                        c.transactionCount(),
                        c.attemptedAmount(),
                        c.percentageOfFailures()))
                .toList();
        long totalFailedCategoryCount = failedByCategory != null ? failedByCategory.totalFailedTransactions() : 0L;

        return new DashboardSummaryResponse(
                totalCustomers,
                totalAccounts,
                activeAccounts,
                frozenAccounts,
                inactiveAccounts,
                totalTransactions,
                successfulTransactions,
                failedTransactions,
                rejectedTransactions,
                totalDepositAmount,
                totalWithdrawalAmount,
                totalTransferAmount,
                dailyTrends,
                typeDistribution,
                recentTransactions,
                recentFailures,
                topActiveAccounts,
                failedCategories,
                totalFailedCategoryCount
        );
    }

    private long queryScalarLong(String sql) {
        return toLongPrimitive(entityManager.createNativeQuery(sql).getSingleResult());
    }

    private Object[] queryTxStats(LocalDate fromDate, LocalDate toDate) {
        StringBuilder sql = new StringBuilder("""
                SELECT
                    COUNT(*),
                    COALESCE(SUM(CASE WHEN status = 'SUCCESS' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN status = 'SUCCESS' AND transaction_type = 'DEPOSIT' THEN amount ELSE 0 END), 0.00),
                    COALESCE(SUM(CASE WHEN status = 'SUCCESS' AND transaction_type = 'WITHDRAWAL' THEN amount ELSE 0 END), 0.00),
                    COALESCE(SUM(CASE WHEN status = 'SUCCESS' AND transaction_type = 'TRANSFER' THEN amount ELSE 0 END), 0.00)
                FROM bank_transactions
                WHERE 1 = 1
                """);
        appendDateFilters(sql, "created_at", fromDate, toDate);
        Query q = entityManager.createNativeQuery(sql.toString());
        bindDateFilters(q, fromDate, toDate);
        return (Object[]) q.getSingleResult();
    }

    private List<DailyTrendPoint> queryDailyTrends(LocalDate fromDate, LocalDate toDate) {
        StringBuilder sql = new StringBuilder("""
                SELECT
                    DATE(created_at) AS tx_date,
                    COUNT(*) AS total_count,
                    COALESCE(SUM(CASE WHEN status = 'SUCCESS' THEN 1 ELSE 0 END), 0) AS success_count,
                    COALESCE(SUM(CASE WHEN status IN ('FAILED', 'REJECTED') THEN 1 ELSE 0 END), 0) AS fail_count,
                    COALESCE(SUM(CASE WHEN status = 'SUCCESS' AND transaction_type = 'DEPOSIT' THEN amount ELSE 0 END), 0.00),
                    COALESCE(SUM(CASE WHEN status = 'SUCCESS' AND transaction_type = 'WITHDRAWAL' THEN amount ELSE 0 END), 0.00),
                    COALESCE(SUM(CASE WHEN status = 'SUCCESS' AND transaction_type = 'TRANSFER' THEN amount ELSE 0 END), 0.00)
                FROM bank_transactions
                WHERE 1 = 1
                """);
        appendDateFilters(sql, "created_at", fromDate, toDate);
        sql.append(" GROUP BY DATE(created_at) ORDER BY tx_date ASC ");
        Query q = entityManager.createNativeQuery(sql.toString());
        bindDateFilters(q, fromDate, toDate);

        @SuppressWarnings("unchecked")
        List<Object[]> rows = q.getResultList();
        return rows.stream()
                .map(r -> new DailyTrendPoint(
                        toLocalDate(r[0]),
                        toLongPrimitive(r[1]),
                        toLongPrimitive(r[2]),
                        toLongPrimitive(r[3]),
                        toBigDecimal(r[4]),
                        toBigDecimal(r[5]),
                        toBigDecimal(r[6])
                ))
                .toList();
    }

    private List<TypeDistributionItem> queryTypeDistribution(LocalDate fromDate, LocalDate toDate) {
        StringBuilder sql = new StringBuilder("""
                SELECT
                    transaction_type,
                    COUNT(*),
                    COALESCE(SUM(amount), 0.00)
                FROM bank_transactions
                WHERE 1 = 1
                """);
        appendDateFilters(sql, "created_at", fromDate, toDate);
        sql.append(" GROUP BY transaction_type ORDER BY transaction_type ASC ");
        Query q = entityManager.createNativeQuery(sql.toString());
        bindDateFilters(q, fromDate, toDate);

        @SuppressWarnings("unchecked")
        List<Object[]> rows = q.getResultList();
        return rows.stream()
                .map(r -> new TypeDistributionItem(
                        asString(r[0]),
                        toLongPrimitive(r[1]),
                        toBigDecimal(r[2])
                ))
                .toList();
    }

    private static void appendDateFilters(StringBuilder sql, String col, LocalDate fromDate, LocalDate toDate) {
        if (fromDate != null) {
            sql.append(" AND ").append(col).append(" >= :fromTs ");
        }
        if (toDate != null) {
            sql.append(" AND ").append(col).append(" < :toExclusiveTs ");
        }
    }

    private static void bindDateFilters(Query query, LocalDate fromDate, LocalDate toDate) {
        if (fromDate != null) {
            query.setParameter("fromTs", Timestamp.valueOf(fromDate.atStartOfDay()));
        }
        if (toDate != null) {
            query.setParameter("toExclusiveTs", Timestamp.valueOf(toDate.plusDays(1).atStartOfDay()));
        }
    }
}
