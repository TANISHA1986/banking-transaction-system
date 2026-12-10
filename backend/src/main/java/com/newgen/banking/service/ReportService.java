package com.newgen.banking.service;

import com.newgen.banking.dto.ReportDtos.CustomerHistoryRow;
import com.newgen.banking.dto.ReportDtos.DailyVolumeRow;
import com.newgen.banking.dto.ReportDtos.FailedByCategoryRow;
import com.newgen.banking.dto.ReportDtos.FailedByReasonRow;
import com.newgen.banking.dto.ReportDtos.FailedCategoryAnalyticsResponse;
import com.newgen.banking.dto.ReportDtos.HighActivityAccountRow;
import com.newgen.banking.dto.ReportDtos.TopAccountVolumeRow;
import com.newgen.banking.exception.ResourceNotFoundException;
import com.newgen.banking.repository.CustomerRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;

/**
 * Service executing PostgreSQL analytical queries corresponding to the five
 * assignment SQL reports ({@code database/reports/01..05.sql}).
 */
@Service
public class ReportService {

    public static final int MAX_HIGH_ACTIVITY_THRESHOLD = 1_000_000;

    private final EntityManager entityManager;
    private final CustomerRepository customerRepository;

    public ReportService(EntityManager entityManager, CustomerRepository customerRepository) {
        this.entityManager = entityManager;
        this.customerRepository = customerRepository;
    }

    @Transactional(readOnly = true)
    public List<TopAccountVolumeRow> getTopAccountsByVolume(int limit) {
        if (limit < 1 || limit > 100) {
            throw new IllegalArgumentException("Limit must be between 1 and 100");
        }
        String sql = """
                SELECT
                    a.id                            AS account_id,
                    a.account_number                AS account_number,
                    a.account_type                  AS account_type,
                    a.status                        AS account_status,
                    c.full_name                     AS customer_name,
                    a.balance                       AS current_balance,
                    COUNT(bt.id)                    AS total_transactions,
                    COALESCE(SUM(bt.amount), 0.00)  AS total_monetary_volume
                FROM accounts a
                INNER JOIN customers c
                    ON c.id = a.customer_id
                INNER JOIN bank_transactions bt
                    ON bt.source_account_id = a.id
                    OR bt.destination_account_id = a.id
                WHERE bt.status = 'SUCCESS'
                GROUP BY a.id, a.account_number, a.account_type, a.status, c.full_name, a.balance
                ORDER BY total_transactions DESC, total_monetary_volume DESC
                LIMIT :limit
                """;
        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createNativeQuery(sql)
                .setParameter("limit", limit)
                .getResultList();

        return rows.stream()
                .map(r -> new TopAccountVolumeRow(
                        toLong(r[0]),
                        asString(r[1]),
                        asString(r[2]),
                        asString(r[3]),
                        asString(r[4]),
                        toBigDecimal(r[5]),
                        toLongPrimitive(r[6]),
                        toBigDecimal(r[7])
                ))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<FailedByReasonRow> getFailedTransactionsByReason() {
        String sql = """
                SELECT
                    ft.error_category                                                   AS error_category,
                    ft.failure_reason                                                   AS failure_reason,
                    bt.status                                                           AS transaction_status,
                    COUNT(ft.id)                                                        AS failure_count,
                    COALESCE(SUM(bt.amount), 0.00)                                      AS attempted_amount,
                    ROUND(
                        COUNT(ft.id) * 100.0 / NULLIF(SUM(COUNT(ft.id)) OVER (), 0),
                        2
                    )                                                                   AS percentage_of_failures,
                    MIN(ft.failed_at)                                                   AS first_occurred_at,
                    MAX(ft.failed_at)                                                   AS last_occurred_at
                FROM failed_transactions ft
                INNER JOIN bank_transactions bt
                    ON bt.id = ft.bank_transaction_id
                WHERE bt.status IN ('FAILED', 'REJECTED')
                GROUP BY ft.error_category, ft.failure_reason, bt.status
                ORDER BY failure_count DESC, last_occurred_at DESC
                """;
        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createNativeQuery(sql).getResultList();

        return rows.stream()
                .map(r -> new FailedByReasonRow(
                        asString(r[0]),
                        asString(r[1]),
                        asString(r[2]),
                        toLongPrimitive(r[3]),
                        toBigDecimal(r[4]),
                        toBigDecimal(r[5]),
                        toLocalDateTime(r[6]),
                        toLocalDateTime(r[7])
                ))
                .toList();
    }

    @Transactional(readOnly = true)
    public FailedCategoryAnalyticsResponse getFailedTransactionsByCategory(LocalDate fromDate, LocalDate toDate) {
        if (fromDate != null && toDate != null && fromDate.isAfter(toDate)) {
            throw new IllegalArgumentException("'from' date must not be after 'to' date");
        }
        StringBuilder sql = new StringBuilder("""
                SELECT
                    normalized.failure_category,
                    COUNT(*)                                                        AS transaction_count,
                    COALESCE(SUM(normalized.attempted_amount), 0.00)                AS attempted_amount,
                    ROUND(
                        COUNT(*) * 100.0 / NULLIF(SUM(COUNT(*)) OVER (), 0),
                        2
                    )                                                               AS percentage_of_failures
                FROM (
                    SELECT
                        CASE
                            WHEN UPPER(TRIM(COALESCE(ft.error_category, ''))) IN (
                                'INSUFFICIENT_BALANCE',
                                'ACCOUNT_NOT_FOUND',
                                'INACTIVE_ACCOUNT',
                                'INVALID_TRANSACTION',
                                'DUPLICATE_TRANSACTION'
                            ) THEN UPPER(TRIM(ft.error_category))
                            ELSE 'OTHER'
                        END AS failure_category,
                        bt.amount AS attempted_amount
                    FROM failed_transactions ft
                    INNER JOIN bank_transactions bt
                        ON bt.id = ft.bank_transaction_id
                    WHERE bt.status IN ('FAILED', 'REJECTED')
                """);
        if (fromDate != null) {
            sql.append(" AND ft.failed_at >= :fromTs ");
        }
        if (toDate != null) {
            sql.append(" AND ft.failed_at < :toExclusiveTs ");
        }
        sql.append("""
                ) normalized
                GROUP BY normalized.failure_category
                ORDER BY transaction_count DESC, normalized.failure_category ASC
                """);

        Query query = entityManager.createNativeQuery(sql.toString());
        if (fromDate != null) {
            query.setParameter("fromTs", Timestamp.valueOf(fromDate.atStartOfDay()));
        }
        if (toDate != null) {
            query.setParameter("toExclusiveTs", Timestamp.valueOf(toDate.plusDays(1).atStartOfDay()));
        }

        @SuppressWarnings("unchecked")
        List<Object[]> rows = query.getResultList();
        List<FailedByCategoryRow> categories = rows.stream()
                .map(r -> new FailedByCategoryRow(
                        asString(r[0]),
                        toLongPrimitive(r[1]),
                        toBigDecimal(r[2]),
                        toBigDecimal(r[3])
                ))
                .toList();
        long totalFailed = categories.stream()
                .mapToLong(FailedByCategoryRow::transactionCount)
                .sum();
        return new FailedCategoryAnalyticsResponse(totalFailed, categories);
    }

    @Transactional(readOnly = true)
    public List<DailyVolumeRow> getDailyVolumeByType(LocalDate fromDate, LocalDate toDate) {
        if (fromDate != null && toDate != null && fromDate.isAfter(toDate)) {
            throw new IllegalArgumentException("'from' date must not be after 'to' date");
        }
        StringBuilder sql = new StringBuilder("""
                SELECT
                    DATE(bt.created_at)             AS transaction_date,
                    bt.transaction_type             AS transaction_type,
                    COUNT(bt.id)                    AS transaction_count,
                    SUM(bt.amount)                  AS total_amount,
                    ROUND(AVG(bt.amount), 2)        AS average_amount,
                    MIN(bt.amount)                  AS min_amount,
                    MAX(bt.amount)                  AS max_amount
                FROM bank_transactions bt
                WHERE bt.status = 'SUCCESS'
                """);
        if (fromDate != null) {
            sql.append(" AND bt.created_at >= :fromTs ");
        }
        if (toDate != null) {
            sql.append(" AND bt.created_at < :toExclusiveTs ");
        }
        sql.append("""
                GROUP BY DATE(bt.created_at), bt.transaction_type
                ORDER BY transaction_date DESC, bt.transaction_type ASC
                """);

        Query query = entityManager.createNativeQuery(sql.toString());
        if (fromDate != null) {
            query.setParameter("fromTs", Timestamp.valueOf(fromDate.atStartOfDay()));
        }
        if (toDate != null) {
            query.setParameter("toExclusiveTs", Timestamp.valueOf(toDate.plusDays(1).atStartOfDay()));
        }

        @SuppressWarnings("unchecked")
        List<Object[]> rows = query.getResultList();

        return rows.stream()
                .map(r -> new DailyVolumeRow(
                        toLocalDate(r[0]),
                        asString(r[1]),
                        toLongPrimitive(r[2]),
                        toBigDecimal(r[3]),
                        toBigDecimal(r[4]),
                        toBigDecimal(r[5]),
                        toBigDecimal(r[6])
                ))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<HighActivityAccountRow> getAccountsWithMoreThanNTransactions(int minTxCount) {
        if (minTxCount < 1 || minTxCount > MAX_HIGH_ACTIVITY_THRESHOLD) {
            throw new IllegalArgumentException(
                    "Minimum successful transactions must be a positive integer between 1 and " + MAX_HIGH_ACTIVITY_THRESHOLD);
        }
        String sql = """
                SELECT
                    a.id                            AS account_id,
                    a.account_number                AS account_number,
                    a.account_type                  AS account_type,
                    c.full_name                     AS customer_name,
                    c.email                         AS customer_email,
                    a.balance                       AS current_balance,
                    COUNT(bt.id)                    AS transaction_count,
                    COALESCE(SUM(bt.amount), 0.00)  AS total_amount_transacted
                FROM accounts a
                INNER JOIN customers c
                    ON c.id = a.customer_id
                INNER JOIN bank_transactions bt
                    ON bt.source_account_id = a.id
                    OR bt.destination_account_id = a.id
                WHERE bt.status = 'SUCCESS'
                GROUP BY a.id, a.account_number, a.account_type, c.full_name, c.email, a.balance
                HAVING COUNT(bt.id) > :minTxCount
                ORDER BY transaction_count DESC, total_amount_transacted DESC
                """;
        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createNativeQuery(sql)
                .setParameter("minTxCount", minTxCount)
                .getResultList();

        return rows.stream()
                .map(r -> new HighActivityAccountRow(
                        toLong(r[0]),
                        asString(r[1]),
                        asString(r[2]),
                        asString(r[3]),
                        asString(r[4]),
                        toBigDecimal(r[5]),
                        toLongPrimitive(r[6]),
                        toBigDecimal(r[7])
                ))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<CustomerHistoryRow> getCustomerTransactionHistory(Long customerId) {
        if (customerId == null || customerId <= 0) {
            throw new IllegalArgumentException("Customer ID must be a positive number");
        }
        if (!customerRepository.existsById(customerId)) {
            throw new ResourceNotFoundException("Customer not found with ID: " + customerId);
        }
        String sql = """
                WITH customer_accounts AS (
                    SELECT id
                    FROM accounts
                    WHERE customer_id = :customerId
                ),
                matching_tx_ids AS (
                    SELECT bt.id
                    FROM bank_transactions bt
                    INNER JOIN customer_accounts ca ON ca.id = bt.source_account_id
                    UNION
                    SELECT bt.id
                    FROM bank_transactions bt
                    INNER JOIN customer_accounts ca ON ca.id = bt.destination_account_id
                )
                SELECT
                    c.id                    AS customer_id,
                    c.full_name             AS customer_name,
                    bt.transaction_id       AS transaction_id,
                    bt.transaction_type     AS transaction_type,
                    bt.amount               AS amount,
                    bt.status               AS status,
                    src.account_number      AS source_account_number,
                    dst.account_number      AS destination_account_number,
                    bt.description          AS description,
                    ft.error_category       AS failure_category,
                    bt.failure_reason       AS failure_reason,
                    ta.thread_name          AS processed_by_thread,
                    ta.duration_ms          AS processing_duration_ms,
                    bt.created_at           AS transaction_timestamp
                FROM matching_tx_ids mtx
                INNER JOIN bank_transactions bt ON bt.id = mtx.id
                INNER JOIN customers c ON c.id = :customerId
                LEFT JOIN accounts src ON src.id = bt.source_account_id
                LEFT JOIN accounts dst ON dst.id = bt.destination_account_id
                LEFT JOIN failed_transactions ft ON ft.bank_transaction_id = bt.id
                LEFT JOIN LATERAL (
                    SELECT a.thread_name, a.duration_ms
                    FROM transaction_audits a
                    WHERE a.bank_transaction_id = bt.id
                    ORDER BY a.event_timestamp DESC, a.id DESC
                    LIMIT 1
                ) ta ON TRUE
                ORDER BY bt.created_at DESC, bt.transaction_id ASC
                """;
        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createNativeQuery(sql)
                .setParameter("customerId", customerId)
                .getResultList();

        return rows.stream()
                .map(r -> new CustomerHistoryRow(
                        toLong(r[0]),
                        asString(r[1]),
                        asString(r[2]),
                        asString(r[3]),
                        toBigDecimal(r[4]),
                        asString(r[5]),
                        asString(r[6]),
                        asString(r[7]),
                        asString(r[8]),
                        asString(r[9]),
                        asString(r[10]),
                        asString(r[11]),
                        toLong(r[12]),
                        toLocalDateTime(r[13])
                ))
                .toList();
    }

    static String asString(Object val) {
        return val != null ? val.toString() : null;
    }

    static Long toLong(Object val) {
        return val instanceof Number n ? n.longValue() : null;
    }

    static long toLongPrimitive(Object val) {
        return val instanceof Number n ? n.longValue() : 0L;
    }

    static BigDecimal toBigDecimal(Object val) {
        if (val == null) return BigDecimal.ZERO;
        if (val instanceof BigDecimal bd) return bd;
        if (val instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        return new BigDecimal(val.toString());
    }

    static LocalDate toLocalDate(Object val) {
        if (val == null) return null;
        if (val instanceof LocalDate ld) return ld;
        if (val instanceof Date d) return d.toLocalDate();
        if (val instanceof Timestamp ts) return ts.toLocalDateTime().toLocalDate();
        return LocalDate.parse(val.toString());
    }

    static LocalDateTime toLocalDateTime(Object val) {
        if (val == null) return null;
        if (val instanceof LocalDateTime ldt) return ldt;
        if (val instanceof Timestamp ts) return ts.toLocalDateTime();
        if (val instanceof Instant inst) return LocalDateTime.ofInstant(inst, ZoneId.systemDefault());
        return LocalDateTime.parse(val.toString().replace(" ", "T"));
    }
}
