import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemMonitoringPage } from '../pages/SystemMonitoringPage';
import { systemApi } from '../api/systemApi';
import { ApiClientError } from '../api/client';

vi.mock('../api/systemApi', () => ({
  systemApi: {
    getMetrics: vi.fn(),
    getHealth: vi.fn(),
  },
}));

describe('SystemMonitoringPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays worker pool and HikariCP metrics from backend API', async () => {
    systemApi.getMetrics.mockResolvedValue({
      applicationName: 'BankCore',
      status: 'UP',
      timestamp: '2026-12-01T11:30:00',
      javaVersion: '23.0.2',
      workerPool: {
        running: true,
        corePoolSize: 5,
        maxPoolSize: 20,
        currentPoolSize: 5,
        activeThreads: 2,
        queuedTasks: 12,
        remainingQueueCapacity: 488,
        queueCapacity: 500,
        completedTasks: 1420,
        rejectedTasks: 1,
      },
      connectionPool: {
        poolName: 'BankingHikariPool',
        activeConnections: 3,
        idleConnections: 7,
        totalConnections: 10,
        awaitingThreads: 0,
        maxPoolSize: 30,
      },
    });

    render(
      <MemoryRouter initialEntries={['/system-monitoring']}>
        <Routes>
          <Route path="/system-monitoring" element={<SystemMonitoringPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'System Monitoring' })).toBeInTheDocument();
      expect(screen.getByText('1,420')).toBeInTheDocument();
      expect(screen.getByText('488')).toBeInTheDocument();
      expect(screen.getByText('BankingHikariPool')).toBeInTheDocument();
    });
  });

  it('shows error state when telemetry API fails', async () => {
    systemApi.getMetrics.mockRejectedValue(
      new ApiClientError({ message: 'Telemetry service unavailable', status: 503 })
    );

    render(
      <MemoryRouter initialEntries={['/system-monitoring']}>
        <Routes>
          <Route path="/system-monitoring" element={<SystemMonitoringPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText(/Telemetry service unavailable/i)).toBeInTheDocument();
    });
  });
});
