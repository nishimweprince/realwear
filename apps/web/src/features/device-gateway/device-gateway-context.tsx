import { createContext, useContext } from "react";
import type {
  DeviceGatewayStatus,
  DeviceRing,
} from "../../stores/device-session-store";

export interface DeviceGatewayContextValue {
  status: DeviceGatewayStatus;
  ring: DeviceRing | null;
  respondToRing: (response: "accept" | "decline") => Promise<void>;
  ensureAccessToken: () => Promise<string>;
  connect: () => void;
  disconnect: () => void;
}

export const DeviceGatewayContext =
  createContext<DeviceGatewayContextValue | null>(null);

export function useDeviceGateway() {
  const context = useContext(DeviceGatewayContext);
  if (!context) {
    throw new Error(
      "useDeviceGateway must be used within DeviceGatewayProvider",
    );
  }
  return context;
}
