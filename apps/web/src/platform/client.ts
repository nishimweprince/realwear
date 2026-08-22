import axios from "axios";
import { apiErrorMessage } from "../api/client";
import { usePlatformSessionStore } from "../stores/platform-session-store";

export const platformApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "http://localhost:3000/api/v1",
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

platformApi.interceptors.request.use((config) => {
  const token = usePlatformSessionStore.getState().accessToken;
  if (token) config.headers.Authorization = "Bearer " + token;
  return config;
});

platformApi.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      !String(error.config?.url).includes("/platform/auth/")
    ) {
      usePlatformSessionStore.getState().clearSession();
    }
    return Promise.reject(error);
  },
);

export { apiErrorMessage as platformApiErrorMessage };
