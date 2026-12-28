import { apiClient } from "@/services";

const path = "/api/admin/company-documents", data = response => response.data;
const form = values => { const body = new FormData(); Object.entries(values).forEach(([key, value]) => { if (value != null && value !== "") body.append(key, value); }); return body; };
const slow = { timeout: 120000 };

export const getCompanyDocuments = () => apiClient.get(path).then(data);
export const addCompanyDocument = values => apiClient.post(path, form(values), slow).then(data);
export const changeCompanyDocument = (id, values) => apiClient.put(`${path}/${id}`, values).then(data);
export const deleteCompanyDocument = id => apiClient.delete(`${path}/${id}`);
export const getCompanyDocumentFile = id => apiClient.get(`${path}/${id}/file`, { responseType: "blob", ...slow }).then(data);
export const saveDirector = (id, values) => (id ? apiClient.put(`${path}/directors/${id}`, form(values), slow) : apiClient.post(`${path}/directors`, form(values), slow)).then(data);
export const deleteDirector = id => apiClient.delete(`${path}/directors/${id}`);
export const signWithDirector = id => apiClient.post(`${path}/directors/${id}/sign`, { agreed: true }, slow).then(data);
