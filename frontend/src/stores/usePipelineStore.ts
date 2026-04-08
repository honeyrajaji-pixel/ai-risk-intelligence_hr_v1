"use client";

import { create } from "zustand";
import api from "@/lib/api";
import type { PipelineJob, PipelineJobList, PipelineHealth, JobType, JobStatus } from "@/lib/types";

interface PipelineState {
  jobs: PipelineJob[];
  total: number;
  page: number;
  activeJobs: PipelineJob[];
  health: PipelineHealth | null;
  loading: boolean;
  error: string | null;
  fetchJobs: (page?: number, filters?: { status?: JobStatus; job_type?: JobType }) => Promise<void>;
  fetchActiveJobs: () => Promise<void>;
  fetchHealth: () => Promise<void>;
  createJob: (jobType: JobType, params?: Record<string, unknown>) => Promise<PipelineJob | null>;
  cancelJob: (jobId: string) => Promise<boolean>;
  deleteJob: (jobId: string) => Promise<boolean>;
  updateJobFromSSE: (job: Partial<PipelineJob>) => void;
}

export const usePipelineStore = create<PipelineState>((set, get) => ({
  jobs: [],
  total: 0,
  page: 1,
  activeJobs: [],
  health: null,
  loading: false,
  error: null,

  fetchJobs: async (page = 1, filters) => {
    set({ loading: true, error: null });
    try {
      const params: Record<string, unknown> = { page, page_size: 20 };
      if (filters?.status) params.status = filters.status;
      if (filters?.job_type) params.job_type = filters.job_type;
      const { data } = await api.get<PipelineJobList>("/pipeline/jobs", { params });
      set({ jobs: data.jobs, total: data.total, page, loading: false });
    } catch (e: any) {
      set({ error: e.message, loading: false });
    }
  },

  fetchActiveJobs: async () => {
    try {
      const [pending, running] = await Promise.all([
        api.get<PipelineJobList>("/pipeline/jobs", { params: { status: "pending", page_size: 10 } }),
        api.get<PipelineJobList>("/pipeline/jobs", { params: { status: "running", page_size: 10 } }),
      ]);
      const active = [...running.data.jobs, ...pending.data.jobs];
      set({ activeJobs: active });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  fetchHealth: async () => {
    try {
      const { data } = await api.get<PipelineHealth>("/pipeline/health");
      set({ health: data });
    } catch (e: any) {
      set({ error: e.message });
    }
  },

  createJob: async (jobType, params) => {
    try {
      const { data } = await api.post<PipelineJob>("/pipeline/jobs", {
        job_type: jobType,
        params: params || null,
      });
      // Add to active jobs
      set((state) => ({ activeJobs: [data, ...state.activeJobs] }));
      return data;
    } catch (e: any) {
      set({ error: e.message });
      return null;
    }
  },

  cancelJob: async (jobId) => {
    try {
      await api.post(`/pipeline/jobs/${jobId}/cancel`);
      set((state) => ({
        activeJobs: state.activeJobs.filter((j) => j.id !== jobId),
        jobs: state.jobs.map((j) =>
          j.id === jobId ? { ...j, status: "cancelled" as JobStatus, status_message: "Cancelled by user" } : j
        ),
      }));
      return true;
    } catch (e: any) {
      set({ error: e.message });
      return false;
    }
  },

  deleteJob: async (jobId) => {
    try {
      await api.delete(`/pipeline/jobs/${jobId}`);
      set((state) => ({
        activeJobs: state.activeJobs.filter((j) => j.id !== jobId),
        jobs: state.jobs.filter((j) => j.id !== jobId),
        total: state.total - 1,
      }));
      return true;
    } catch (e: any) {
      set({ error: e.message });
      return false;
    }
  },

  updateJobFromSSE: (update) => {
    if (!update.id) return;
    set((state) => {
      const updateInList = (list: PipelineJob[]) =>
        list.map((j) => (j.id === update.id ? { ...j, ...update } : j));

      const updatedActive = updateInList(state.activeJobs);
      // Remove from active if terminal
      const terminalStatuses = new Set(["completed", "failed", "cancelled"]);
      const filteredActive = update.status && terminalStatuses.has(update.status)
        ? updatedActive.filter((j) => j.id !== update.id)
        : updatedActive;

      return {
        activeJobs: filteredActive,
        jobs: updateInList(state.jobs),
      };
    });
  },
}));
