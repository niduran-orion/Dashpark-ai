import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthProvider";
import { parkingApi } from "@/lib/api";
import type { CreateReservationInput } from "@/lib/types";

export function useAvailability(dates: string[]) {
  return useQuery({
    queryKey: ["availability", dates],
    queryFn: () => parkingApi.getAvailability(dates),
  });
}

export function useMyReservations() {
  const { sessionProfile } = useAuth();
  return useQuery({
    queryKey: ["my-reservations", sessionProfile?.profile.id],
    queryFn: () => parkingApi.listMyReservations(),
  });
}

export function useCreateReservation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateReservationInput) => parkingApi.createReservation(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["availability"] });
      await queryClient.invalidateQueries({ queryKey: ["my-reservations"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useCancelReservation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (reservationIds: string[]) => parkingApi.cancelReservation({ reservationIds }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["availability"] });
      await queryClient.invalidateQueries({ queryKey: ["my-reservations"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useCheckinReservation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (reservationId: string) => parkingApi.checkinReservation(reservationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["availability"] });
      await queryClient.invalidateQueries({ queryKey: ["my-reservations"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useDashboardSnapshot(date: string) {
  return useQuery({
    queryKey: ["dashboard", date],
    queryFn: () => parkingApi.getDashboardSnapshot(date),
  });
}

export function useInventory() {
  return useQuery({
    queryKey: ["inventory"],
    queryFn: () => parkingApi.getInventory(),
  });
}

export function useProfiles() {
  return useQuery({
    queryKey: ["profiles"],
    queryFn: () => parkingApi.getProfiles(),
  });
}

export function useUpdateParkingSpot() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: Parameters<typeof parkingApi.updateParkingSpot>[0]) => parkingApi.updateParkingSpot(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
  });
}

export function useAssignOrRelease() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: Parameters<typeof parkingApi.assignOrRelease>[0]) => parkingApi.assignOrRelease(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
  });
}
