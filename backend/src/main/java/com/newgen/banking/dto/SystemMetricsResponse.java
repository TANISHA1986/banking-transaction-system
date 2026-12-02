package com.newgen.banking.dto;

import java.time.LocalDateTime;

/**
 * Sanitized runtime telemetry for worker thread pool and HikariCP monitoring.
 * Never exposes database credentials or JDBC connection passwords.
 */
public record SystemMetricsResponse(
        String applicationName,
        String status,
        LocalDateTime timestamp,
        String javaVersion,
        WorkerPoolMetrics workerPool,
        HikariMetrics connectionPool
) {
    public record WorkerPoolMetrics(
            boolean running,
            int corePoolSize,
            int maxPoolSize,
            int currentPoolSize,
            int activeThreads,
            int queuedTasks,
            int remainingQueueCapacity,
            int queueCapacity,
            long completedTasks,
            long rejectedTasks
    ) {}

    public record HikariMetrics(
            String poolName,
            int activeConnections,
            int idleConnections,
            int totalConnections,
            int awaitingThreads,
            int maxPoolSize
    ) {}
}
