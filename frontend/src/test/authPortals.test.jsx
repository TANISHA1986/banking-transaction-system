import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/authApi';
import { ApiClientError } from '../api/client';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { AdminLoginPage } from '../pages/AdminLoginPage';
import { CustomerAuthPage } from '../pages/CustomerAuthPage';
import { WelcomePage } from '../pages/WelcomePage';
import { clearStoredSession, readStoredSession } from '../utils/authSession';

function renderPortalRoutes(initialPath = '/') {
  return render(
    <ToastProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/" element={<WelcomePage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/customer/login" element={<CustomerAuthPage initialMode="login" />} />
            <Route path="/customer/signup" element={<CustomerAuthPage initialMode="signup" />} />
            <Route path="/admin" element={<div>Admin Console Destination</div>} />
            <Route path="/customer/dashboard" element={<div>Customer Dashboard Destination</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

describe('Phase 2B Welcome Portal & Dedicated Admin/Customer Auth Pages', () => {
  beforeEach(() => {
    clearStoredSession();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearStoredSession();
  });

  it('renders WelcomePage with BankCore brand and navigates to Admin and Customer portals', async () => {
    const { unmount } = renderPortalRoutes('/');

    expect(screen.getByText('BankCore')).toBeInTheDocument();
    const adminLink = screen.getByRole('link', { name: /Continue as Admin/i });
    const customerLink = screen.getByRole('link', { name: /Continue as Customer/i });
    const signupLink = screen.getByRole('link', { name: /Create Customer Account/i });

    expect(adminLink).toHaveAttribute('href', '/admin/login');
    expect(customerLink).toHaveAttribute('href', '/customer/login');
    expect(signupLink).toHaveAttribute('href', '/customer/signup');

    fireEvent.click(adminLink);
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /Administrator Sign In/i })).toBeInTheDocument()
    );
    unmount();

    renderPortalRoutes('/');
    fireEvent.click(screen.getByRole('link', { name: /Continue as Customer/i }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /Customer Sign In/i })).toBeInTheDocument()
    );
  });

  it('allows ADMIN login to /admin with no public signup and blocks CUSTOMER role on AdminLoginPage', async () => {
    const loginSpy = vi.spyOn(authApi, 'login');
    const logoutSpy = vi.spyOn(authApi, 'logout').mockResolvedValue({ message: 'Logged out' });

    renderPortalRoutes('/admin/login');

    // No public admin signup option exists
    expect(screen.queryByRole('tab', { name: /Signup/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Public administrator registration is disabled/i)).toBeInTheDocument();

    // Validation check on empty submit
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Admin Portal/i }));
    await waitFor(() => {
      expect(screen.getByText('Username is required')).toBeInTheDocument();
      expect(screen.getByText('Password is required')).toBeInTheDocument();
    });
    expect(loginSpy).not.toHaveBeenCalled();

    // 1. CUSTOMER credentials must be rejected from Admin Portal
    loginSpy.mockResolvedValueOnce({
      token: 'cust-jwt',
      tokenType: 'Bearer',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 11,
        username: 'alice.cust',
        fullName: 'Alice Customer',
        email: 'alice@example.com',
        role: 'CUSTOMER',
        enabled: true,
        customerId: 77,
      },
    });

    fireEvent.change(screen.getByLabelText(/Admin Username/i), { target: { value: 'alice.cust' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'CustPass#2026' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Admin Portal/i }));

    await waitFor(() =>
      expect(screen.getByText(/customer accounts cannot sign into the Admin Portal/i)).toBeInTheDocument()
    );
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(readStoredSession()).toBeNull();

    // 2. ADMIN credentials succeed and redirect to /admin
    loginSpy.mockResolvedValueOnce({
      token: 'admin-jwt',
      tokenType: 'Bearer',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 1,
        username: 'bankcore.admin',
        fullName: 'Root Admin',
        email: 'admin@bankcore.local',
        role: 'ADMIN',
        enabled: true,
        customerId: null,
      },
    });

    fireEvent.change(screen.getByLabelText(/Admin Username/i), {
      target: { value: 'bankcore.admin' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'AdminSecret#2026' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Admin Portal/i }));

    await waitFor(() => expect(screen.getByText('Admin Console Destination')).toBeInTheDocument());
  });

  it('toggles Customer login/signup, validates email & signup fields, verifies OTP, shows 409 conflicts, and redirects CUSTOMER', async () => {
    const signupSpy = vi.spyOn(authApi, 'customerSignup');
    const sendOtpSpy = vi.spyOn(authApi, 'sendSignupEmailOtp');
    const verifyOtpSpy = vi.spyOn(authApi, 'verifySignupEmailOtp');

    renderPortalRoutes('/customer/login');

    // Switch to Customer Signup tab
    fireEvent.click(screen.getByRole('tab', { name: /Customer Signup/i }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: /Create Customer Account/i })).toBeInTheDocument()
    );

    // 1. Strict email format rejection (tanisha@, tanisha.com, tanisha@gmail, @gmail.com)
    for (const badEmail of ['tanisha@', 'tanisha.com', 'tanisha@gmail', '@gmail.com']) {
      fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: badEmail } });
      fireEvent.click(screen.getByRole('button', { name: /Send OTP/i }));
      await waitFor(() =>
        expect(screen.getByText(/Enter a valid email address/i)).toBeInTheDocument()
      );
    }
    expect(sendOtpSpy).not.toHaveBeenCalled();

    // Client-side validation rejects invalid inputs before calling API
    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: 'ab' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'bad-email' } });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'short' } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: 'mismatch' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Customer Account/i }));

    await waitFor(() => {
      expect(screen.getByText(/Username must be at least 3 characters/i)).toBeInTheDocument();
      expect(screen.getByText(/Full name is required/i)).toBeInTheDocument();
      expect(screen.getByText(/Enter a valid email address/i)).toBeInTheDocument();
      expect(screen.getByText(/Phone must contain 10 to 15 digits/i)).toBeInTheDocument();
      expect(screen.getByText(/Password must be at least 8 characters/i)).toBeInTheDocument();
      expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
    });
    expect(signupSpy).not.toHaveBeenCalled();

    // 2. Attempting signup without verifying email OTP is blocked client-side
    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: 'aarav.sharma' } });
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Aarav Sharma' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: '  Aarav@Example.com  ' },
    });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'AaravSecret#2026' },
    });
    fireEvent.change(screen.getByLabelText('Confirm Password'), {
      target: { value: 'AaravSecret#2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Customer Account/i }));
    await waitFor(() =>
      expect(
        screen.getByText(/Please verify your email address with the OTP before creating your account\./i)
      ).toBeInTheDocument()
    );
    expect(signupSpy).not.toHaveBeenCalled();

    // 3. Send OTP succeeds with normalized lowercase email, starts countdown, handles wrong OTP, then verifies
    sendOtpSpy.mockResolvedValueOnce({
      message: 'Verification code sent to a***@example.com.',
      maskedEmail: 'a***@example.com',
      expiresInSeconds: 600,
      resendCooldownSeconds: 60,
    });
    fireEvent.click(screen.getByRole('button', { name: /Send OTP/i }));

    await waitFor(() =>
      expect(sendOtpSpy).toHaveBeenCalledWith({ email: 'aarav@example.com' })
    );
    expect(screen.getByText(/Verification code sent to a\*\*\*@example\.com\./i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Resend \(60s\)/i })).toBeDisabled();

    // Wrong OTP displays backend error
    verifyOtpSpy.mockRejectedValueOnce(
      new ApiClientError({
        status: 400,
        error: 'Bad Request',
        message: 'Invalid verification code. 4 attempt(s) remaining.',
      })
    );
    fireEvent.change(screen.getByLabelText(/Email Verification OTP/i), { target: { value: '111111' } });
    fireEvent.click(screen.getByRole('button', { name: /^Verify Email$/i }));
    await waitFor(() =>
      expect(screen.getByText(/Invalid verification code\. 4 attempt\(s\) remaining\./i)).toBeInTheDocument()
    );

    // Valid OTP verifies email
    verifyOtpSpy.mockResolvedValueOnce({
      verified: true,
      verificationToken: 'otp-verified-token-123',
      expiresInSeconds: 1800,
      message: 'Email verified successfully.',
    });
    fireEvent.change(screen.getByLabelText(/Email Verification OTP/i), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: /^Verify Email$/i }));
    await waitFor(() =>
      expect(screen.getByText('Email verified successfully.')).toBeInTheDocument()
    );
    expect(screen.getByText('Verified')).toBeInTheDocument();

    // 4. Backend 409 duplicate email/username displays conflict banner cleanly
    signupSpy.mockRejectedValueOnce(
      new ApiClientError({
        status: 409,
        error: 'Conflict',
        message: "Email 'aarav@example.com' is already registered",
      })
    );
    fireEvent.click(screen.getByRole('button', { name: /Create Customer Account/i }));

    await waitFor(() =>
      expect(screen.getByText(/Email 'aarav@example\.com' is already registered/i)).toBeInTheDocument()
    );

    // 5. Successful verified Customer signup passes verificationToken and redirects to /customer/dashboard
    signupSpy.mockResolvedValueOnce({
      token: 'cust-new-jwt',
      tokenType: 'Bearer',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 22,
        username: 'aarav.sharma',
        fullName: 'Aarav Sharma',
        email: 'aarav@example.com',
        role: 'CUSTOMER',
        enabled: true,
        customerId: 105,
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /Create Customer Account/i }));

    await waitFor(() =>
      expect(signupSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'aarav@example.com',
          verificationToken: 'otp-verified-token-123',
        })
      )
    );
    await waitFor(() =>
      expect(screen.getByText('Customer Dashboard Destination')).toBeInTheDocument()
    );
  });

  it('logs in CUSTOMER to /customer/dashboard and rejects ADMIN credentials on CustomerAuthPage', async () => {
    const loginSpy = vi.spyOn(authApi, 'login');
    const logoutSpy = vi.spyOn(authApi, 'logout').mockResolvedValue({ message: 'Logged out' });

    renderPortalRoutes('/customer/login');

    // ADMIN on Customer login must be rejected
    loginSpy.mockResolvedValueOnce({
      token: 'admin-jwt',
      tokenType: 'Bearer',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 1,
        username: 'admin',
        fullName: 'Admin User',
        email: 'admin@bankcore.local',
        role: 'ADMIN',
        enabled: true,
        customerId: null,
      },
    });

    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'AdminSecret#2026' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Customer Portal/i }));

    await waitFor(() =>
      expect(
        screen.getByText(/Staff and administrator accounts must sign in through the Admin Portal/i)
      ).toBeInTheDocument()
    );
    expect(logoutSpy).toHaveBeenCalledTimes(1);

    // CUSTOMER login succeeds -> /customer/dashboard
    loginSpy.mockResolvedValueOnce({
      token: 'cust-jwt',
      tokenType: 'Bearer',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 15,
        username: 'cust.meera',
        fullName: 'Meera Nair',
        email: 'meera@example.com',
        role: 'CUSTOMER',
        enabled: true,
        customerId: 88,
      },
    });

    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: 'cust.meera' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'MeeraPass#2026' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Customer Portal/i }));

    await waitFor(() =>
      expect(screen.getByText('Customer Dashboard Destination')).toBeInTheDocument()
    );
  });
});
