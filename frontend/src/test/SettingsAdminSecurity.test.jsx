import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adminUsersApi } from '../api/adminUsersApi';
import { authApi } from '../api/authApi';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { SettingsPage } from '../pages/SettingsPage';
import { clearStoredSession, writeStoredSession } from '../utils/authSession';

function renderSettingsWithUser(user) {
  writeStoredSession({
    token: 'jwt-test-token',
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    user,
  });
  vi.spyOn(authApi, 'getCurrentUser').mockResolvedValue(user);

  return render(
    <ToastProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={['/settings']}>
          <SettingsPage />
        </MemoryRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

describe('Task 2 Admin Settings Confirm Password & Staff Provisioning', () => {
  beforeEach(() => {
    clearStoredSession();
    vi.restoreAllMocks();
  });

  it('validates Confirm Password in Change Password and Provision Staff forms for ADMIN without submitting mismatches', async () => {
    vi.spyOn(adminUsersApi, 'listUsers').mockResolvedValue([]);
    const changePwdSpy = vi.spyOn(authApi, 'changePassword').mockResolvedValue({
      message: 'Password updated successfully.',
    });
    const createUserSpy = vi.spyOn(adminUsersApi, 'createUser').mockResolvedValue({
      id: 9,
      username: 'ops.meera',
      fullName: 'Meera Joshi',
      email: 'meera@bankcore.local',
      role: 'OPERATOR',
      enabled: true,
    });

    renderSettingsWithUser({
      id: 1,
      username: 'root.admin',
      fullName: 'Root Admin',
      email: 'admin@bankcore.local',
      role: 'ADMIN',
      enabled: true,
    });

    await waitFor(() =>
      expect(screen.getByText('Provision Admin / Operator Account')).toBeInTheDocument()
    );

    // 1. Change Password mismatch prevents submission and shows exact error
    fireEvent.change(screen.getByLabelText('Current Password'), {
      target: { value: 'OldAdmin#2026' },
    });
    fireEvent.change(screen.getByLabelText('New Password'), {
      target: { value: 'NewAdmin#2026' },
    });
    fireEvent.change(screen.getByLabelText('Confirm New Password'), {
      target: { value: 'WrongMatch#2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));

    await waitFor(() => expect(screen.getByText('Passwords do not match.')).toBeInTheDocument());
    expect(changePwdSpy).not.toHaveBeenCalled();

    // Matching Change Password succeeds
    fireEvent.change(screen.getByLabelText('Confirm New Password'), {
      target: { value: 'NewAdmin#2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));

    await waitFor(() =>
      expect(changePwdSpy).toHaveBeenCalledWith({
        currentPassword: 'OldAdmin#2026',
        newPassword: 'NewAdmin#2026',
        confirmPassword: 'NewAdmin#2026',
      })
    );
    await waitFor(() =>
      expect(screen.getByText('Password updated successfully.')).toBeInTheDocument()
    );

    // 2. Provision Admin/Operator mismatch prevents API call
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'ops.meera' } });
    fireEvent.change(screen.getByLabelText('Full Name'), { target: { value: 'Meera Joshi' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'meera@bankcore.local' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'StaffSecret#2026' } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), {
      target: { value: 'MismatchStaff#2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Staff Account/i }));

    await waitFor(() => expect(screen.getByText('Passwords do not match.')).toBeInTheDocument());
    expect(createUserSpy).not.toHaveBeenCalled();

    // Matching Provision Admin/Operator submits cleanly
    fireEvent.change(screen.getByLabelText('Confirm Password'), {
      target: { value: 'StaffSecret#2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Staff Account/i }));

    await waitFor(() =>
      expect(createUserSpy).toHaveBeenCalledWith({
        username: 'ops.meera',
        fullName: 'Meera Joshi',
        email: 'meera@bankcore.local',
        role: 'OPERATOR',
        password: 'StaffSecret#2026',
        confirmPassword: 'StaffSecret#2026',
      })
    );
  });

  it('hides Admin provisioning section for OPERATOR role while allowing Change Password', async () => {
    renderSettingsWithUser({
      id: 2,
      username: 'ops.one',
      fullName: 'Operator One',
      email: 'ops@bankcore.local',
      role: 'OPERATOR',
      enabled: true,
    });

    await waitFor(() =>
      expect(screen.getByText('Administrator Provisioning Restricted')).toBeInTheDocument()
    );
    expect(screen.queryByRole('button', { name: /Create Staff Account/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Update Password/i })).toBeInTheDocument();
  });
});
