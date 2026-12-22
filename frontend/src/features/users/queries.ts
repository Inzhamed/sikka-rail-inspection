import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useResource } from "@/app/resource";
import { api } from "@/lib/api/endpoints";
import type { UserCreate, UserUpdate } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";

export const useUsers = () => useResource({ queryKey: queryKeys.users, fetch: api.users });

/** Creates a user, or updates one when `id` is given. */
export function useSaveUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (user: { id: string; changes: UserUpdate } | { id: null; user: UserCreate }) =>
      user.id === null ? api.createUser(user.user) : api.updateUser(user.id, user.changes),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.users }),
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteUser(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.users }),
  });
}
