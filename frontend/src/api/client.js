import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

export const projectsApi = {
  list: ()              => api.get('/projects').then(r => r.data),
  create: (data)        => api.post('/projects', data).then(r => r.data),
  update: (id, data)    => api.put(`/projects/${id}`, data).then(r => r.data),
  delete: (id)          => api.delete(`/projects/${id}`).then(r => r.data),
  bulkSave: (projects)  => api.post('/projects/bulk-save', projects).then(r => r.data),
}

export const envVarsApi = {
  get: (projectId)          => api.get(`/projects/${projectId}/envvars`).then(r => r.data),
  save: (projectId, vars)   => api.post(`/projects/${projectId}/envvars`, vars).then(r => r.data),
}

export const rulesApi = {
  getAll: ()                        => api.get('/rules').then(r => r.data),
  getForProject: (projectId)        => api.get(`/rules/${projectId}`).then(r => r.data),
  saveForProject: (projectId, rules) => api.put(`/rules/${projectId}`, rules).then(r => r.data),
}

export const reportsApi = {
  generate: (projectId)   => api.post(`/reports/${projectId}/generate`).then(r => r.data),
  getLatest: (projectId)  => api.get(`/reports/${projectId}`).then(r => r.data),
  getHistory: (projectId) => api.get(`/reports/${projectId}/history`).then(r => r.data),
}

export const serversApi = {
  discover:           (conn)      => api.post('/servers/discover', conn).then(r => r.data),
  list:               ()          => api.get('/servers').then(r => r.data),
  create:             (data)      => api.post('/servers', data).then(r => r.data),
  get:                (id)        => api.get(`/servers/${id}`).then(r => r.data),
  update:             (id, data)  => api.put(`/servers/${id}`, data).then(r => r.data),
  delete:             (id)        => api.delete(`/servers/${id}`).then(r => r.data),
  getLatestMetrics:   (id)        => api.get(`/servers/${id}/metrics/latest`).then(r => r.data),
  getMetricsHistory:  (id, hours=24) => api.get(`/servers/${id}/metrics/history?hours=${hours}`).then(r => r.data),
  getAlertConfig:     (id)        => api.get(`/servers/${id}/alert-config`).then(r => r.data),
  saveAlertConfig:    (id, cfg)   => api.put(`/servers/${id}/alert-config`, cfg).then(r => r.data),
  getAlerts:          (id, limit=50) => api.get(`/servers/${id}/alerts?limit=${limit}`).then(r => r.data),
}
