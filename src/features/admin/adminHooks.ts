import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parkingApi } from "@/lib/api";

export function useAdminDashboard(date: string) {
  return useQuery({
    queryKey: ["dashboard", date],
    queryFn: () => parkingApi.getDashboardSnapshot(date),
  });
}

export function useAdminInventory() {
  return useQuery({
    queryKey: ["inventory"],
    queryFn: () => parkingApi.getInventory(),
  });
}

export function useAdminProfiles() {
  return useQuery({
    queryKey: ["profiles"],
    queryFn: () => parkingApi.getProfiles(),
  });
}

export function useAdminUpdateSpot() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: Parameters<typeof parkingApi.updateParkingSpot>[0]) => parkingApi.updateParkingSpot(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
  });
}

export function useAdminAssignOrRelease() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: Parameters<typeof parkingApi.assignOrRelease>[0]) => parkingApi.assignOrRelease(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
  });
}
