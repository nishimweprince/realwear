import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CallAsset } from "../../api/types";
import { AssetGallery } from "./asset-gallery";

function asset(overrides: Partial<CallAsset>): CallAsset {
  return {
    id: "asset-1",
    type: "screenshot",
    resourceType: "image",
    format: null,
    sizeBytes: null,
    capturedAt: null,
    capturedByUserId: null,
    status: "ready",
    metadata: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("AssetGallery", () => {
  it("shows an empty state when there is no evidence yet", () => {
    render(<AssetGallery assets={[]} />);
    expect(screen.getByText("No evidence captured")).toBeInTheDocument();
  });

  it("marks a still-uploading screenshot as processing instead of a plain icon", () => {
    render(<AssetGallery assets={[asset({ status: "pending" })]} />);
    expect(screen.getByText(/finishing the upload/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /open/i }),
    ).not.toBeInTheDocument();
  });

  it("marks a still-ingesting recording as processing with recording-specific copy", () => {
    render(
      <AssetGallery
        assets={[
          asset({
            type: "recording",
            resourceType: "video",
            status: "pending",
          }),
        ]}
      />,
    );
    expect(screen.getByText(/still being ingested/i)).toBeInTheDocument();
  });

  it("only offers to open an asset once it is ready", () => {
    render(<AssetGallery assets={[asset({ status: "ready" })]} />);
    expect(screen.getByRole("button", { name: /open/i })).toBeInTheDocument();
  });
});
