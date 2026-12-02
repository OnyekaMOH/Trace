import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { Me } from "./types";

// The signed-in user and their organization memberships (cached for the session).
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api<Me>("/auth/me"),
    retry: false,
  });
}
