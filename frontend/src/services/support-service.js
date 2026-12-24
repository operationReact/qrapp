import { apiClient } from "./index";

// Customer help desk
export const createSupportTicket = (ticket) => apiClient.post("/support/tickets", ticket).then((r) => r.data);
export const getMySupportTickets = () => apiClient.get("/support/tickets").then((r) => r.data);
export const getMySupportTicket = (id) => apiClient.get(`/support/tickets/${id}`).then((r) => r.data);
export const replyToMySupportTicket = (id, message) => apiClient.post(`/support/tickets/${id}/messages`, { message }).then((r) => r.data);
export const closeMySupportTicket = (id) => apiClient.post(`/support/tickets/${id}/close`).then((r) => r.data);

// Staff help desk
export const getHelpDeskQueue = (params) => apiClient.get("/admin/support/tickets", { params }).then((r) => r.data);
export const getHelpDeskTicket = (id) => apiClient.get(`/admin/support/tickets/${id}`).then((r) => r.data);
export const replyToHelpDeskTicket = (id, message, status) => apiClient.post(`/admin/support/tickets/${id}/messages`, { message, status }).then((r) => r.data);
export const updateHelpDeskTicketStatus = (id, status) => apiClient.patch(`/admin/support/tickets/${id}/status`, { status }).then((r) => r.data);
