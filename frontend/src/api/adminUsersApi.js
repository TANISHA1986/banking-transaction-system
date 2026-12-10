import { apiClient } from './client';

export const adminUsersApi = {
  async listUsers() {
    const { data } = await apiClient.get('/api/admin/users');
    return data;
  },

  async createUser({ username, fullName, email, password, confirmPassword, role }) {
    const { data } = await apiClient.post('/api/admin/users', {
      username,
      fullName,
      email,
      password,
      confirmPassword,
      role,
    });
    return data;
  },

  async updateUserStatus(id, enabled) {
    const { data } = await apiClient.patch(`/api/admin/users/${id}/status`, { enabled });
    return data;
  },
};
