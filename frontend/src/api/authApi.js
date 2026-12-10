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

  async customerSignup({ username, fullName, email, phone, password, confirmPassword }) {
    const payload = {
      username,
      fullName,
      email,
      password,
      ...(confirmPassword !== undefined ? { confirmPassword } : {}),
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
