import { fireEvent, render, screen } from "@testing-library/react";
import { ConnectionState } from "livekit-client";
import { describe, expect, it, vi } from "vitest";
import type { Call } from "../../api/types";
import {
  ActiveConsultationContext,
  type ActiveConsultationContextValue,
} from "./active-consultation-context";
import { ConsultationChat } from "./consultation-chat";

function contextValue(
  overrides: Partial<ActiveConsultationContextValue> = {},
): ActiveConsultationContextValue {
  return {
    session: {
      call: {
        id: "call-1",
        agenda: "Inspect seal",
        status: "active",
      } as Call,
      connection: {
        token: "token",
        url: "wss://media.example.test",
        roomName: "consultation-call-1",
        identity: "user:host",
        provider: "livekit",
        expiresAt: new Date().toISOString(),
      },
      devices: {},
    },
    connectionState: ConnectionState.Connected,
    isMicrophoneEnabled: true,
    isCameraEnabled: true,
    isScreenShareEnabled: false,
    screenShareSupported: true,
    messages: [],
    unreadMessages: 0,
    draft: "",
    chatError: null,
    mediaError: null,
    isSendingMessage: false,
    ending: false,
    actionError: null,
    canEndForEveryone: true,
    startSession: vi.fn(),
    clearSession: vi.fn(),
    retrySession: vi.fn(),
    leaveSession: vi.fn(),
    endSession: vi.fn(),
    toggleMicrophone: vi.fn(),
    toggleCamera: vi.fn(),
    toggleScreenShare: vi.fn(),
    setDraft: vi.fn(),
    sendDraft: vi.fn(),
    markChatRead: vi.fn(),
    ...overrides,
  };
}

describe("ConsultationChat", () => {
  it("renders room messages and marks them read while the panel is open", () => {
    const markChatRead = vi.fn();
    render(
      <ActiveConsultationContext.Provider
        value={contextValue({
          markChatRead,
          messages: [
            {
              id: "message-1",
              timestamp: Date.now(),
              message: "Check the upper seal",
              from: {
                identity: "user:operator",
                name: "Jordan Lee",
              } as never,
            },
          ],
        })}
      >
        <ConsultationChat />
      </ActiveConsultationContext.Provider>,
    );

    expect(screen.getByText("Jordan Lee")).toBeVisible();
    expect(screen.getByText("Check the upper seal")).toBeVisible();
    expect(markChatRead).toHaveBeenCalled();
  });

  it("sends with Enter while Shift+Enter preserves multiline input", () => {
    const sendDraft = vi.fn();
    const setDraft = vi.fn();
    render(
      <ActiveConsultationContext.Provider
        value={contextValue({ draft: "Ready", sendDraft, setDraft })}
      >
        <ConsultationChat />
      </ActiveConsultationContext.Provider>,
    );
    const composer = screen.getByLabelText("Message everyone in the call");

    fireEvent.keyDown(composer, { key: "Enter", shiftKey: true });
    expect(sendDraft).not.toHaveBeenCalled();

    fireEvent.keyDown(composer, { key: "Enter" });
    expect(sendDraft).toHaveBeenCalledOnce();
    fireEvent.change(composer, { target: { value: "Updated draft" } });
    expect(setDraft).toHaveBeenCalledWith("Updated draft");
  });

  it("retains the draft and disables sending while reconnecting", () => {
    render(
      <ActiveConsultationContext.Provider
        value={contextValue({
          connectionState: ConnectionState.Reconnecting,
          draft: "Do not lose this note",
        })}
      >
        <ConsultationChat />
      </ActiveConsultationContext.Provider>,
    );

    expect(screen.getByDisplayValue("Do not lose this note")).toBeVisible();
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
    expect(screen.getByText(/after the call reconnects/i)).toBeVisible();
  });
});
