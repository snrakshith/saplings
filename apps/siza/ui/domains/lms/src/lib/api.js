const API_BASE_URL =
  import.meta.env.VITE_LMS_API_URL || "/lms";

const defaultHeaders = {};
let csrfRequest;
const csrfToken = () => {
  if (!csrfRequest) {
    csrfRequest = fetch(`${API_BASE_URL}/api/auth/csrf`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to obtain CSRF token');
        return (await res.json()).csrfToken;
      })
      .finally(() => { csrfRequest = undefined; });
  }
  return csrfRequest;
};
let mutationQueue = Promise.resolve();

const request = async (path, options = {}) => {
  const { body, headers, admin: _admin, signal, ...rest } = options;

  const workspaceToken=sessionStorage.getItem('sapling_token');
  const method = (rest.method || 'GET').toUpperCase();
  const csrf = ['GET', 'HEAD', 'OPTIONS'].includes(method) ? {} : { 'X-CSRF-Token': await csrfToken() };
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "GET",
    ...rest,
    signal,
    headers: {
      ...defaultHeaders,
      ...csrf,
      ...(headers || {}),
      ...(workspaceToken ? {Authorization:'Bearer '+workspaceToken} : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    credentials: "include",
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  if (!response.ok) {
    let errorMessage = "Request failed";

    try {
      const errorBody = await response.clone().json();
      errorMessage = errorBody?.message || JSON.stringify(errorBody);
    } catch (jsonError) {
      const errorText = await response.text();
      if (errorText) {
        errorMessage = errorText;
      }
    }

    const error = new Error(errorMessage);
    error.status = response.status;
    throw error;
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
};

// Serialize writes in this browser so concurrent token refreshes cannot race.
export const apiRequest = (path, options = {}) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes((options.method || 'GET').toUpperCase())) return request(path, options);
  const result = mutationQueue.then(() => request(path, options));
  mutationQueue = result.catch(() => {});
  return result;
};

export const CourseApi = {
  get:(id,options={})=>apiRequest('/api/courses/'+encodeURIComponent(id),options),
  list: (params, options = {}) => {
    const query = new URLSearchParams(params || {}).toString();
    return apiRequest(`/api/courses${query ? `?${query}` : ""}`, options);
  },
  create: (payload) =>
    apiRequest("/api/courses", { method: "POST", body: payload, admin: true }),
  update: (id, payload) =>
    apiRequest(`/api/courses/${id}`, {
      method: "PUT",
      body: payload,
      admin: true,
    }),
  remove: (id) =>
    apiRequest(`/api/courses/${id}`, { method: "DELETE", admin: true }),
  updateStatus: (id, payload) =>
    apiRequest(`/api/courses/${id}/status`, {
      method: "PATCH",
      body: payload,
      admin: true,
    }),
  enroll: (id, payload) =>
    apiRequest(`/api/courses/${id}/enroll`, { method: "POST", body: payload }),
  addChapter: (id, payload) =>
    apiRequest(`/api/courses/${id}/chapters`, {
      method: "POST",
      body: payload,
      admin: true,
    }),
  updateChapter: (id, chapterId, payload) =>
    apiRequest(`/api/courses/${id}/chapters/${chapterId}`, {
      method: "PATCH",
      body: payload,
      admin: true,
    }),
  deleteChapter: (id, chapterId) =>
    apiRequest(`/api/courses/${id}/chapters/${chapterId}`, {
      method: "DELETE",
      admin: true,
    }),
  addSection: (id, chapterId, payload) =>
    apiRequest(`/api/courses/${id}/chapters/${chapterId}/sections`, {
      method: "POST",
      body: payload,
      admin: true,
    }),
  updateSection: (id, chapterId, sectionId, payload) =>
    apiRequest(
      `/api/courses/${id}/chapters/${chapterId}/sections/${sectionId}`,
      {
        method: "PATCH",
        body: payload,
        admin: true,
      }
    ),
  deleteSection: (id, chapterId, sectionId) =>
    apiRequest(
      `/api/courses/${id}/chapters/${chapterId}/sections/${sectionId}`,
      {
        method: "DELETE",
        admin: true,
      }
    ),
};

export const LearningApi={
  state:(id,options={})=>apiRequest('/api/courses/'+id+'/learning',options),
  action:(id,lessonId,action)=>apiRequest('/api/courses/'+id+'/learning',{method:'PATCH',body:{lessonId,action}}),
  attempt:(id,answers,attemptId)=>apiRequest('/api/courses/'+id+'/learning/attempts',{method:'POST',body:{answers,attemptId}}),
  certificate:id=>apiRequest('/api/courses/'+id+'/learning/certificate',{method:'POST'}),
  approve:id=>apiRequest('/api/courses/'+id+'/review/approve',{method:'POST'}),
  assessment:(id,body)=>apiRequest('/api/courses/'+id+'/assessment',{method:'PUT',body}),
  requests:id=>apiRequest('/api/courses/'+id+'/enrollment-requests'),
  approveEnrollment:(id,learner)=>apiRequest('/api/courses/'+id+'/enrollment-requests/'+learner+'/approve',{method:'POST'}),
  cohorts:id=>apiRequest('/api/courses/'+id+'/cohorts'),
  createCohort:(id,body)=>apiRequest('/api/courses/'+id+'/cohorts',{method:'POST',body}),
  assignCohort:(id,cohort)=>apiRequest('/api/courses/'+id+'/cohorts/'+cohort+'/assign',{method:'POST'}),
  banks:id=>apiRequest('/api/courses/'+id+'/question-banks'),
  saveBank:(id,body)=>apiRequest('/api/courses/'+id+'/question-banks',{method:'POST',body}),
  attendance:id=>apiRequest('/api/courses/'+id+'/attendance'),
  markAttendance:(id,body)=>apiRequest('/api/courses/'+id+'/attendance',{method:'PUT',body}),
  report:id=>apiRequest('/api/courses/'+id+'/learning/report'),
};
export const AuthApi = {
  register: (payload) =>
    apiRequest("/api/auth/register", { method: "POST", body: payload }),
  login: (payload) =>
    apiRequest("/api/auth/login", { method: "POST", body: payload }),
  logout: () => apiRequest("/api/auth/logout", { method: "POST" }),
  me: (options) => apiRequest("/api/workspace/me", options),
};
