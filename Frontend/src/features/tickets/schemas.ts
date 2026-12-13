import { z } from "zod";

export const createTicketSchema = z.object({
  title: z.string().min(4, "Title must be at least 4 characters").max(200),
  description: z.string().min(10, "Description must be at least 10 characters"),
  priority: z.enum(["low", "medium", "high", "critical"]),
  department: z.string().optional(),
  tags: z.string().optional(),
});

export type CreateTicketFormValues = z.infer<typeof createTicketSchema>;

export const updateTicketSchema = z.object({
  status: z.enum(["open", "in_progress", "resolved", "closed", "escalated"]),
  priority: z.enum(["low", "medium", "high", "critical"]),
  assignedTo: z.string().optional(),
  resolutionNotes: z.string().max(2000).optional(),
});

export type UpdateTicketFormValues = z.infer<typeof updateTicketSchema>;
