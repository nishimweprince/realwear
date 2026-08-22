import { api } from "../../api/client";
import type { CallConnectionResponse } from "../../api/types";

/**
 * Authorize the target before disturbing the current participant session.
 * A failed source leave rolls the speculative target join back so the caller
 * can safely retry while the current media component remains mounted.
 */
export async function switchConsultation(
  currentCallId: string,
  targetCallId: string,
) {
  const target = (
    await api.post<CallConnectionResponse>(`/calls/${targetCallId}/join`)
  ).data;
  try {
    await api.post(`/calls/${currentCallId}/leave`, {
      switchToCallId: targetCallId,
    });
  } catch (error) {
    await api.post(`/calls/${targetCallId}/leave`, {}).catch(() => undefined);
    throw error;
  }
  return target;
}
