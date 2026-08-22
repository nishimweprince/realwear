import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Cloud,
  FileLock2,
  Image as ImageIcon,
  LoaderCircle,
  Play,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { api, apiErrorMessage } from "../../api/client";
import type { AssetAccess, CallAsset } from "../../api/types";
import { EmptyState } from "../../components/state/state-panel";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { formatDate } from "../../lib/utils";

export function AssetGallery({ assets }: { assets: CallAsset[] }) {
  const [activeAsset, setActiveAsset] = useState<CallAsset | null>(null);
  const [access, setAccess] = useState<AssetAccess | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadAsset(asset: CallAsset, force = false) {
    if (asset.status !== "ready") return;
    if (
      !force &&
      activeAsset?.id === asset.id &&
      access &&
      new Date(access.expiresAt).getTime() > Date.now() + 30_000
    ) {
      return;
    }
    setActiveAsset(asset);
    setLoadingId(asset.id);
    setError(null);
    try {
      const next = (await api.get<AssetAccess>(`/assets/${asset.id}/access`))
        .data;
      setAccess(next);
    } catch (caught) {
      setAccess(null);
      setError(apiErrorMessage(caught));
    } finally {
      setLoadingId(null);
    }
  }

  useEffect(() => {
    if (!activeAsset || !access) return;
    const delay = Math.max(
      1_000,
      new Date(access.expiresAt).getTime() - Date.now() - 30_000,
    );
    const timer = window.setTimeout(() => {
      void loadAsset(activeAsset, true);
    }, delay);
    return () => window.clearTimeout(timer);
    // loadAsset intentionally refreshes the current local access grant only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAsset, access?.expiresAt]);

  if (assets.length === 0) {
    return (
      <EmptyState
        title="No evidence captured"
        description="Screenshots and recordings appear here after capture. Access links are issued only when you open an item."
        action={
          <span className="inline-flex items-center gap-2 text-[12px] text-[#667987]">
            <FileLock2 size={15} /> Authenticated delivery only
          </span>
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      {activeAsset && (access || error || loadingId === activeAsset.id) && (
        <div className="overflow-hidden rounded-lg border border-[#c7d5de] bg-[#f6f9fb]">
          <div className="flex items-center justify-between border-b border-[#d7e1e8] px-3 py-2">
            <p className="text-[11px] font-medium text-[#28475e]">
              Protected preview · {activeAsset.type}
            </p>
            <Button
              size="icon"
              variant="quiet"
              aria-label="Refresh protected preview"
              onClick={() => void loadAsset(activeAsset, true)}
            >
              <RefreshCw size={14} />
            </Button>
          </div>
          {loadingId === activeAsset.id ? (
            <div className="grid aspect-video place-items-center text-[#667987]">
              <LoaderCircle className="animate-spin" size={22} />
            </div>
          ) : error ? (
            <div className="p-4 text-[12px] text-[#874343]">
              <p className="flex items-center gap-2 font-medium">
                <FileLock2 size={15} /> Preview unavailable
              </p>
              <p className="mt-1">{error}</p>
            </div>
          ) : access && activeAsset.resourceType === "video" ? (
            <video
              key={access.url}
              controls
              className="aspect-video w-full bg-[#173b57] object-contain"
              src={access.url}
            />
          ) : access ? (
            <img
              key={access.url}
              className="aspect-video w-full bg-[#eaf2f7] object-contain"
              src={access.url}
              alt={`Captured ${activeAsset.type}`}
            />
          ) : null}
          {access && (
            <p className="border-t border-[#d7e1e8] px-3 py-2 text-[10px] text-[#667987]">
              Access refreshes automatically before{" "}
              {new Date(access.expiresAt).toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
                second: "2-digit",
              })}
              . The URL is held only in this page.
            </p>
          )}
        </div>
      )}

      <div className="space-y-2">
        {assets.map((asset) => (
          <div
            key={asset.id}
            className="flex items-center gap-3 rounded-lg border border-[#d7e1e8] bg-white p-3"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-md bg-[#eaf2f7] text-[#3f7ca6]">
              {asset.status === "failed" ? (
                <AlertTriangle size={16} />
              ) : asset.status === "deleted" ? (
                <Trash2 size={16} />
              ) : asset.status === "pending" ? (
                <LoaderCircle className="animate-spin" size={16} />
              ) : asset.resourceType === "video" ? (
                <Play size={16} />
              ) : (
                <ImageIcon size={16} />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium capitalize text-[#173b57]">
                {asset.type}
              </p>
              <p className="mt-0.5 truncate text-[10px] text-[#667987]">
                {asset.format?.toUpperCase() ?? asset.resourceType} ·{" "}
                {formatDate(asset.capturedAt ?? asset.createdAt)}
              </p>
              {asset.status === "failed" && (
                <p className="mt-1 text-[10px] text-[#874343]">
                  Capture failed. An operator can retry the recording job.
                </p>
              )}
              {asset.status === "deleted" && (
                <p className="mt-1 text-[10px] text-[#667987]">
                  Removed under the organization retention policy.
                </p>
              )}
              {asset.status === "pending" && (
                <p className="mt-1 text-[10px] text-[#667987]">
                  {asset.type === "recording"
                    ? "Processing — the recording is still being ingested."
                    : "Processing — finishing the upload."}
                </p>
              )}
            </div>
            <Badge>{asset.status}</Badge>
            {asset.status === "ready" && (
              <Button
                size="sm"
                variant="secondary"
                disabled={loadingId === asset.id}
                onClick={() => void loadAsset(asset)}
              >
                <Cloud size={14} /> Open
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
