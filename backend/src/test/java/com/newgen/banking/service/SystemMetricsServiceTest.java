package com.newgen.banking.service;

import com.newgen.banking.dto.SystemMetricsResponse;
import com.newgen.banking.executor.TransactionExecutorProperties;
import com.newgen.banking.executor.TransactionThreadPoolExecutor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import javax.sql.DataSource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class SystemMetricsServiceTest {

    private TransactionThreadPoolExecutor pool;

    @AfterEach
    void tearDown() {
        if (pool != null && pool.isRunning()) {
            pool.stop();
        }
    }

    @Test
    void getMetrics_ShouldExposeWorkerPoolSizeQueueCapacityAndRejectedCount() {
        TransactionExecutorProperties props = new TransactionExecutorProperties();
        props.setCorePoolSize(2);
        props.setMaxPoolSize(4);
        props.setQueueCapacity(25);
        props.setKeepAliveSeconds(10);
        props.setShutdownTimeoutSeconds(5);
        props.setThreadNamePrefix("metrics-worker-");

        pool = new TransactionThreadPoolExecutor(props);
        pool.start();

        DataSource dataSource = mock(DataSource.class);
        SystemMetricsService service = new SystemMetricsService(pool, dataSource);

        SystemMetricsResponse metrics = service.getMetrics();

        assertEquals("BankCore", metrics.applicationName());
        assertEquals("UP", metrics.status());
        assertTrue(metrics.workerPool().running());
        assertEquals(2, metrics.workerPool().corePoolSize());
        assertEquals(4, metrics.workerPool().maxPoolSize());
        assertEquals(25, metrics.workerPool().queueCapacity());
        assertEquals(25, metrics.workerPool().remainingQueueCapacity());
        assertEquals(0L, metrics.workerPool().rejectedTasks());
    }
}
