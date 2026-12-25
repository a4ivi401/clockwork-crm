import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, qs } from './client';
import { keys } from './keys';
import type {
  Artifact, ArtifactKind, ArtifactLink, CreateMcpTokenRequest, CreateMcpTokenResponse, ExportDefaults, ExportRecord,
  ExportRequest, McpToken, Project, ProjectSummary, ProjectTree, ReportSnapshot, Subtask, Task, TaskDetails,
  TimeEntry, User,
} from './types';

/** Anything that changes hours/progress must refresh every view that aggregates them. */
function invalidateWork(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: keys.projects }),
    qc.invalidateQueries({ queryKey: ['project'] }),
    qc.invalidateQueries({ queryKey: ['task'] }),
  ]);
}

function invalidateTime(qc: QueryClient) {
  return Promise.all([
    invalidateWork(qc),
    qc.invalidateQueries({ queryKey: keys.timer }),
    qc.invalidateQueries({ queryKey: keys.timeEntriesAll }),
  ]);
}

// ---------- auth / profile ----------

export function useMe() {
  return useQuery({ queryKey: keys.me, queryFn: () => api.get<User>('/me'), retry: false, staleTime: 60_000 });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { login: string; password: string }) => api.post<{ user: User }>('/auth/login', v),
    onSuccess: ({ user }) => qc.setQueryData(keys.me, user),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/auth/logout'),
    onSettled: () => {
      qc.clear();
      qc.setQueryData(keys.me, null);
    },
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: Partial<Pick<User, 'name' | 'hourlyRate' | 'paymentDetails' | 'locale'>>) => api.patch<User>('/me', v),
    onSuccess: (u) => {
      qc.setQueryData(keys.me, u);
      void qc.invalidateQueries({ queryKey: ['export-defaults'] });
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (v: { currentPassword: string; newPassword: string }) => api.post('/me/password', v),
  });
}

export function useAvatar() {
  const qc = useQueryClient();
  const upload = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('avatar', file);
      return api.upload<User>('/me/avatar', fd);
    },
    onSuccess: (u) => qc.setQueryData(keys.me, u),
  });
  const remove = useMutation({
    mutationFn: () => api.delete('/me/avatar').then(() => api.get<User>('/me')),
    onSuccess: (u) => qc.setQueryData(keys.me, u),
  });
  return { upload, remove };
}

// ---------- projects ----------

export type ProjectInput = Pick<Project, 'name' | 'clientName' | 'description' | 'color' | 'hourlyRate'>;

export function useProjects() {
  return useQuery({ queryKey: keys.projects, queryFn: () => api.get<ProjectSummary[]>('/projects') });
}

export function useProject(id: string | undefined) {
  return useQuery({
    queryKey: keys.project(id ?? ''),
    queryFn: () => api.get<ProjectTree>(`/projects/${id}`),
    enabled: !!id,
  });
}

export function useSaveProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...v }: Partial<ProjectInput> & { id?: string }) =>
      id ? api.patch<Project>(`/projects/${id}`, v) : api.post<Project>('/projects', v),
    onSuccess: () => invalidateWork(qc),
  });
}

export function useDeleteProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/projects/${id}`),
    onSuccess: () => Promise.all([invalidateTime(qc), qc.invalidateQueries({ queryKey: keys.exportsAll })]),
  });
}

// ---------- stages / tasks / subtasks ----------

export function useWorkItems() {
  const qc = useQueryClient();
  const done = () => invalidateWork(qc);
  const doneTime = () => invalidateTime(qc);
  return {
    createStage: useMutation({
      mutationFn: (v: { projectId: string; name: string }) => api.post(`/projects/${v.projectId}/stages`, { name: v.name }),
      onSuccess: done,
    }),
    updateStage: useMutation({
      mutationFn: ({ id, ...v }: { id: string; name?: string; position?: number }) => api.patch(`/stages/${id}`, v),
      onSuccess: done,
    }),
    deleteStage: useMutation({ mutationFn: (id: string) => api.delete(`/stages/${id}`), onSuccess: doneTime }),
    createTask: useMutation({
      mutationFn: (v: { stageId: string; title: string }) =>
        api.post<Task>(`/stages/${v.stageId}/tasks`, { title: v.title }),
      onSuccess: done,
    }),
    updateTask: useMutation({
      mutationFn: ({ id, ...v }: { id: string } & Partial<Pick<Task, 'title' | 'description' | 'isDone' | 'stageId' | 'position'>>) =>
        api.patch<TaskDetails>(`/tasks/${id}`, v),
      onSuccess: done,
    }),
    deleteTask: useMutation({ mutationFn: (id: string) => api.delete(`/tasks/${id}`), onSuccess: doneTime }),
    createSubtask: useMutation({
      mutationFn: (v: { taskId: string; title: string }) => api.post<Subtask>(`/tasks/${v.taskId}/subtasks`, { title: v.title }),
      onSuccess: done,
    }),
    updateSubtask: useMutation({
      mutationFn: ({ id, ...v }: { id: string } & Partial<Pick<Subtask, 'title' | 'isDone' | 'position'>>) =>
        api.patch<Subtask>(`/subtasks/${id}`, v),
      onSuccess: done,
    }),
    deleteSubtask: useMutation({ mutationFn: (id: string) => api.delete(`/subtasks/${id}`), onSuccess: doneTime }),
  };
}

export function useTask(id: string | undefined) {
  return useQuery({
    queryKey: keys.task(id ?? ''),
    queryFn: () => api.get<TaskDetails>(`/tasks/${id}`),
    enabled: !!id,
  });
}

// ---------- timer / time entries ----------

export function useTimer() {
  return useQuery({
    queryKey: keys.timer,
    queryFn: () => api.get<TimeEntry | null>('/timer'),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useTimerActions() {
  const qc = useQueryClient();
  const done = () => invalidateTime(qc);
  return {
    start: useMutation({
      mutationFn: (v: { subtaskId: string; note?: string }) => api.post<TimeEntry>('/timer/start', v),
      onSuccess: (entry) => {
        qc.setQueryData(keys.timer, entry);
        return done();
      },
    }),
    stop: useMutation({
      mutationFn: () => api.post<TimeEntry | null>('/timer/stop'),
      onSuccess: () => {
        qc.setQueryData(keys.timer, null);
        return done();
      },
    }),
  };
}

export interface TimeFilter {
  projectId?: string;
  taskId?: string;
  from?: string;
  to?: string;
}

export function useTimeEntries(filter: TimeFilter, enabled = true) {
  return useQuery({
    queryKey: keys.timeEntries(filter),
    queryFn: () => api.get<TimeEntry[]>(`/time-entries${qs({ ...filter })}`),
    enabled,
  });
}

export function useTimeEntryActions() {
  const qc = useQueryClient();
  const done = () => invalidateTime(qc);
  return {
    create: useMutation({
      mutationFn: (v: { subtaskId: string; startedAt: string; endedAt: string; note: string }) =>
        api.post<TimeEntry>('/time-entries', v),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...v }: { id: string; subtaskId?: string; startedAt?: string; endedAt?: string | null; note?: string }) =>
        api.patch<TimeEntry>(`/time-entries/${id}`, v),
      onSuccess: done,
    }),
    remove: useMutation({ mutationFn: (id: string) => api.delete(`/time-entries/${id}`), onSuccess: done }),
  };
}

// ---------- artifacts ----------

export interface ArtifactGraph {
  artifacts: Artifact[];
  links: ArtifactLink[];
}

export function useGraph(taskId: string | undefined) {
  return useQuery({
    queryKey: keys.graph(taskId ?? ''),
    queryFn: () => api.get<ArtifactGraph>(`/tasks/${taskId}/graph`),
    enabled: !!taskId,
  });
}

export type ArtifactInput = { title: string; kind: ArtifactKind; content: string; posX: number; posY: number };

export type ArtifactUpload = { file: File; title?: string; kind?: ArtifactKind; posX?: number; posY?: number; onProgress?: (f: number) => void };

export function useArtifactActions(taskId: string) {
  const qc = useQueryClient();
  const key = keys.graph(taskId);
  const patchCache = (fn: (g: ArtifactGraph) => ArtifactGraph) =>
    qc.setQueryData<ArtifactGraph>(key, (g) => (g ? fn(g) : g));
  return {
    create: useMutation({
      mutationFn: (v: Partial<ArtifactInput> & { title: string }) => api.post<Artifact>(`/tasks/${taskId}/artifacts`, v),
      onSuccess: (a) => patchCache((g) => ({ ...g, artifacts: [...g.artifacts, a] })),
    }),
    upload: useMutation({
      mutationFn: ({ file, onProgress, ...fields }: ArtifactUpload) => {
        const form = new FormData();
        for (const [k, v] of Object.entries(fields)) if (v !== undefined) form.append(k, String(v));
        form.append('file', file); // after the fields, so the server sees them before the bytes
        return api.uploadFile<Artifact>(`/tasks/${taskId}/artifacts/file`, form, onProgress);
      },
      onSuccess: (a) => patchCache((g) => ({ ...g, artifacts: [...g.artifacts, a] })),
    }),
    replaceFile: useMutation({
      mutationFn: ({ id, file, onProgress }: { id: string; file: File; onProgress?: (f: number) => void }) => {
        const form = new FormData();
        form.append('file', file);
        return api.uploadFile<Artifact>(`/artifacts/${id}/file`, form, onProgress, 'PUT');
      },
      onSuccess: (a) => patchCache((g) => ({ ...g, artifacts: g.artifacts.map((x) => (x.id === a.id ? a : x)) })),
    }),
    update: useMutation({
      mutationFn: ({ id, ...v }: { id: string } & Partial<ArtifactInput>) => api.patch<Artifact>(`/artifacts/${id}`, v),
      onSuccess: (a) => patchCache((g) => ({ ...g, artifacts: g.artifacts.map((x) => (x.id === a.id ? a : x)) })),
    }),
    remove: useMutation({
      mutationFn: (id: string) => api.delete(`/artifacts/${id}`),
      onSuccess: (_r, id) =>
        patchCache((g) => ({
          artifacts: g.artifacts.filter((x) => x.id !== id),
          links: g.links.filter((l) => l.sourceId !== id && l.targetId !== id),
        })),
    }),
    link: useMutation({
      mutationFn: (v: { sourceId: string; targetId: string; label?: string }) =>
        api.post<ArtifactLink>(`/tasks/${taskId}/artifact-links`, v),
      onSuccess: (l) => patchCache((g) => ({ ...g, links: [...g.links.filter((x) => x.id !== l.id), l] })),
    }),
    unlink: useMutation({
      mutationFn: (id: string) => api.delete(`/artifact-links/${id}`),
      onSuccess: (_r, id) => patchCache((g) => ({ ...g, links: g.links.filter((l) => l.id !== id) })),
    }),
  };
}

// ---------- exports ----------

export function useExportDefaults(projectId: string | undefined) {
  return useQuery({
    queryKey: keys.exportDefaults(projectId ?? ''),
    queryFn: () => api.get<ExportDefaults>(`/exports/defaults${qs({ projectId })}`),
    enabled: !!projectId,
  });
}

export function useExchangeRate(date: string) {
  return useQuery({
    queryKey: keys.rate(date),
    queryFn: () => api.get<{ rate: number }>(`/exchange-rate${qs({ date })}`).then((r) => r.rate),
    staleTime: Infinity,
    retry: 1,
  });
}

export function useReportPreview(req: ExportRequest | null) {
  return useQuery({
    queryKey: ['report-preview', req],
    queryFn: () => api.post<ReportSnapshot>('/exports/preview', req),
    enabled: !!req,
    placeholderData: (prev) => prev,
  });
}

export function useExports(projectId?: string) {
  return useQuery({
    queryKey: keys.exports(projectId),
    queryFn: () => api.get<ExportRecord[]>(`/exports${qs({ projectId })}`),
  });
}

export function useExportActions() {
  const qc = useQueryClient();
  const done = () =>
    Promise.all([qc.invalidateQueries({ queryKey: keys.exportsAll }), qc.invalidateQueries({ queryKey: ['export-defaults'] })]);
  return {
    create: useMutation({ mutationFn: (v: ExportRequest) => api.post<ExportRecord>('/exports', v), onSuccess: done }),
    remove: useMutation({ mutationFn: (id: string) => api.delete(`/exports/${id}`), onSuccess: done }),
  };
}

export const exportDownloadUrl = (id: string) => `/api/exports/${id}/download`;
export const artifactDownloadUrl = (id: string) => `/api/artifacts/${id}/download`;
/** Inline (previewable types) or, with `download`, always as an attachment. */
export const artifactFileUrl = (id: string, download = false) => `/api/artifacts/${id}/file${download ? '?download' : ''}`;

// ---------- MCP tokens ----------

export function useMcpTokens() {
  return useQuery({ queryKey: keys.mcpTokens, queryFn: () => api.get<McpToken[]>('/mcp-tokens') });
}

export function useMcpTokenActions() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: keys.mcpTokens });
  return {
    create: useMutation({
      mutationFn: (v: CreateMcpTokenRequest) => api.post<CreateMcpTokenResponse>('/mcp-tokens', v),
      onSuccess: done,
    }),
    revoke: useMutation({
      mutationFn: (id: string) => api.post<McpToken>(`/mcp-tokens/${id}/revoke`),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api.delete(`/mcp-tokens/${id}`),
      onSuccess: done,
    }),
  };
}
