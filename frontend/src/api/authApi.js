import { apiClient } from './client';

export const authApi = {
  async login({ username, password }) {
    const { data } = await apiClient.post(
      '/api/auth/login',
      { username, password },
      { _skipAuth: true }
    );
    return data;
  },

  async sendSignupEmailOtp({ email }) {
    const { data } = await apiClient.post(
      '/api/auth/customer/email-otp/send',
      { email },
      { _skipAuth: true }
    );
    return data;
  },

  async verifySignupEmailOtp({ email, otp }) {
    const { data } = await apiClient.post(
      '/api/auth/customer/email-otp/verify',
      { email, otp },
      { _skipAuth: true }
    );
    return data;
  },

  async customerSignup({
    username,
    fullName,
    email,
    phone,
    password,
    confirmPassword,
    verificationToken,
  }) {
    const payload = {
      username,
      fullName,
      email,
      password,
      ...(confirmPassword !== undefined ? { confirmPassword } : {}),
      ...(verificationToken ? { verificationToken } : {}),
      ...(phone && String(phone).trim() ? { phone: String(phone).trim() } : {}),
    };
    const { data } = await apiClient.post('/api/auth/customer/signup', payload, {
      _skipAuth: true,
    });
    return data;
  },

  async getCurrentUser() {
    const { data } = await apiClient.get('/api/auth/me');
    return data;
  },

  async validateSession() {
    const { data } = await apiClient.get('/api/auth/validate');
    return data;
  },

  async logout() {
    const { data } = await apiClient.post('/api/auth/logout');
    return data;
  },

  async changePassword({ currentPassword, newPassword, confirmPassword }) {
    const { data } = await apiClient.post('/api/auth/change-password', {
      currentPassword,
      newPassword,
      confirmPassword,
    });
    return data;
  },
};
