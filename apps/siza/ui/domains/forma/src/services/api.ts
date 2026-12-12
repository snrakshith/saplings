import axios from "axios";
import { Form, Response, ResponseStats } from "../types";

const API_BASE_URL = "/typeform/api";

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use(config=>{
  const token=sessionStorage.getItem('sapling_token');
  if(token)config.headers.Authorization='Bearer '+token;
  return config;
});
// Form API
export const formAPI = {
  getPublic: async (id:string):Promise<Form> => (await api.get('/forms/public/'+encodeURIComponent(id))).data,
  getAll: async (): Promise<Form[]> => {
    const response = await api.get("/forms");
    return response.data;
  },

  getPublications: async (id:string):Promise<{version:number}[]> => (await api.get('/forms/'+encodeURIComponent(id)+'/publications')).data,
  getById: async (id: string): Promise<Form> => {
    const response = await api.get(`/forms/${id}`);
    return response.data;
  },

  create: async (formData: Partial<Form>): Promise<Form> => {
    const response = await api.post("/forms", formData);
    return response.data;
  },

  update: async (id: string, formData: Partial<Form>): Promise<Form> => {
    const response = await api.put(`/forms/${id}`, formData);
    return response.data;
  },

  publish: async (id: string, isPublished: boolean): Promise<Form> => {
    const response = await api.patch(`/forms/${id}/publish`, { isPublished });
    return response.data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/forms/${id}`);
  },
};

// Response API
export const responseAPI = {
  exportCsv:async(formId:string):Promise<string>=>(await api.get('/responses/export/'+encodeURIComponent(formId),{responseType:'text'})).data,
  submit: async (
    formId: string,
    answers: any[],
    userEmail: string|undefined, version:number, requestId:string
  ): Promise<Response> => {
    const response = await api.post("/responses", {
      formId,
      answers,
      userEmail,version,requestId,
    });
    return response.data;
  },

  getByFormId: async (formId: string, filters?:{version?:number;limit?:number;offset?:number}): Promise<Response[]> => {
    const response = await api.get(`/responses/form/${formId}`,{params:filters});
    return response.data;
  },

  getStats: async (formId: string): Promise<ResponseStats> => {
    const response = await api.get(`/responses/stats/${formId}`);
    return response.data;
  },
};

export default api;
