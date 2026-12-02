package com.newgen.banking.service;

import com.newgen.banking.dto.SystemMetricsResponse;
import com.newgen.banking.dto.SystemMetricsResponse.HikariMetrics;
import com.newgen.banking.dto.SystemMetricsResponse.WorkerPoolMetrics;
import com.newgen.banking.executor.TransactionThreadPoolExecutor;
import com.zaxxer.hikari.HikariDataSource;
import com.zaxxer.hikari.HikariPoolMXBean;
import org.springframework.stereotype.Service;

import javax.sql.DataSource;
import java.time.LocalDateTime;

/**
 * Exposes live runtime telemetry for worker-pool execution and HikariCP connection
 * monitoring without revealing credentials or sensitive database connection strings.
 */
@Service
public class SystemMetricsService {

    private final TransactionThreadPoolExecutor executor;
    private final DataSource dataSource;

    public SystemMetricsService(TransactionThreadPoolExecutor executor, DataSource dataSource) {
        this.executor = executor;
        this.dataSource = dataSource;
    }

    public SystemMetricsResponse getMetrics() {
        WorkerPoolMetrics poolMetrics = new WorkerPoolMetrics(
                executor.isRunning(),
                executor.getCorePoolSize(),
                executor.getMaxPoolSize(),
                executor.getPoolSize(),
                executor.getActiveCount(),
                executor.getQueueSize(),
                executor.getRemainingQueueCapacity(),
                executor.getQueueCapacity(),
                executor.getCompletedTaskCount(),
                executor.getRejectedTaskCount()
        );

        HikariMetrics hikariMetrics = readHikariMetrics();

        return new SystemMetricsResponse(
                "BankCore",
                executor.isRunning() ? "UP" : "DEGRADED",
                LocalDateTime.now(),
                System.getProperty("java.version"),
                poolMetrics,
                hikariMetrics
        );
    }

    private HikariMetrics readHikariMetrics() {
        if (dataSource instanceof HikariDataSource hikari) {
            HikariPoolMXBean mxBean = hikari.getHikariPoolMXBean();
            if (mxBean != null) {
                return new HikariMetrics(
                        hikari.getPoolName(),
                        mxBean.getActiveConnections(),
                        mxBean.getIdleConnections(),
                        mxBean.getTotalConnections(),
                        mxBean.getThreadsAwaitingConnection(),
                        hikari.getMaximumPoolSize()
                );
            }
            return new HikariMetrics(hikari.getPoolName(), 0, 0, 0, 0, hikari.getMaximumPoolSize());
        }
        return new HikariMetrics("N/A", 0, 0, 0, 0, 0);
    }
}
