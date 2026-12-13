import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ticketApi } from "@/services/ticket-api";
import { QUERY_KEYS } from "@/utils/env";
import type { CreateTicketPayload, TicketFilters, UpdateTicketPayload } from "@/types";
import { useToast } from "@/components/ui/use-toast";
import { useNavigate } from "react-router-dom";

export function useTickets(filters?: TicketFilters) {
  return useQuery({
    queryKey: QUERY_KEYS.tickets.list(filters),
    queryFn: () => ticketApi.list(filters),
    staleTime: 15_000,
  });
}

export function useTicket(id: string | undefined) {
  return useQuery({
    queryKey: QUERY_KEYS.tickets.detail(id ?? ""),
    queryFn: () => ticketApi.get(id as string),
    enabled: !!id,
    staleTime: 15_000,
  });
}

export function useCreateTicket() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (payload: CreateTicketPayload) => ticketApi.create(payload),
    onSuccess: (ticket) => {
      toast({ title: "Ticket created", description: ticket.title });
      void queryClient.invalidateQueries({ queryKey: ["tickets"] });
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
      void navigate(`/tickets/${ticket.id}`);
    },
    onError: () => toast({ title: "Could not create ticket", variant: "destructive" }),
  });
}

export function useUpdateTicket() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateTicketPayload }) =>
      ticketApi.update(id, payload),
    onSuccess: (ticket) => {
      toast({ title: "Ticket updated" });
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.tickets.detail(ticket.id) });
      void queryClient.invalidateQueries({ queryKey: ["tickets"] });
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
    },
    onError: () => toast({ title: "Could not update ticket", variant: "destructive" }),
  });
}
