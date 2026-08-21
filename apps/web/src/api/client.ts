import axios from "axios";
import { useDeviceSessionStore } from "../stores/device-session-store";
import { useSessionStore } from "../stores/session-store";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "http://localhost:3000/api/v1",
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const token = useSessionStore.getState().accessToken;
  if (token) config.headers.Authorization = "Bearer " + token;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      !String(error.config?.url).includes("/auth/")
    ) {
      useSessionStore.getState().clearSession();
    }
    return Promise.reject(error);
  },
);

/**
 * For public device endpoints. Carries no operator token and no cookies, and
 * does not clear the operator session on a 401 — an invalid enrollment token
 * says nothing about whoever happens to be signed in on this browser.
 */
export const publicApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "http://localhost:3000/api/v1",
  headers: { "Content-Type": "application/json" },
});

/** Device-authenticated requests remain independent from operator auth. */
export const deviceApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "http://localhost:3000/api/v1",
  headers: { "Content-Type": "application/json" },
});

deviceApi.interceptors.request.use((config) => {
  const token = useDeviceSessionStore.getState().accessToken;
  if (token) config.headers.Authorization = "Bearer " + token;
  return config;
});

export function apiErrorMessage(error: unknown) {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.error?.message;
    if (typeof message === "string") return message;
  }
  if (error instanceof Error && error.message) return error.message;
  return "The request could not be completed. Check your connection and try again.";
}
