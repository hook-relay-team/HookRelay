import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, unwrap } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import type { User } from '@/types';

/** The signed-in user, or null when signed out. Never throws on 401. */
export function useSession() {
  return useQuery({
    queryKey: qk.me,
    queryFn: async (): Promise<User | null> => {
      try {
        return (await unwrap(api.GET('/api/me'))).user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { email: string; password: string }) =>
      (await unwrap(api.POST('/api/auth/login', { body }))).user,
    onSuccess: (user) => qc.setQueryData(qk.me, user),
  });
}

export function useSignup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { email: string; name: string; password: string }) =>
      (await unwrap(api.POST('/api/auth/signup', { body }))).user,
    onSuccess: (user) => qc.setQueryData(qk.me, user),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/auth/logout')),
    onSettled: () => {
      // Drop every cached project/log so the next user never sees the previous one's data.
      qc.clear();
      qc.setQueryData(qk.me, null);
    },
  });
}

export const useForgotPassword = () =>
  useMutation({
    mutationFn: (body: { email: string }) =>
      unwrap(api.POST('/api/auth/forgot-password', { body })),
  });

export const useResetPassword = () =>
  useMutation({
    mutationFn: (body: { token: string; password: string }) =>
      unwrap(api.POST('/api/auth/reset-password', { body })),
  });

export function useVerifyEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { token: string }) => unwrap(api.POST('/api/auth/verify-email', { body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.me }),
  });
}

export const useResendVerification = () =>
  useMutation({ mutationFn: () => unwrap(api.POST('/api/auth/resend-verification')) });

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { name: string }) =>
      (await unwrap(api.PATCH('/api/me', { body }))).user,
    onSuccess: (user) => qc.setQueryData(qk.me, user),
  });
}

export const useChangePassword = () =>
  useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      unwrap(api.POST('/api/me/password', { body })),
  });

export function useDeleteAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { password: string }) => unwrap(api.DELETE('/api/me', { body })),
    onSuccess: () => {
      qc.clear();
      qc.setQueryData(qk.me, null);
    },
  });
}
