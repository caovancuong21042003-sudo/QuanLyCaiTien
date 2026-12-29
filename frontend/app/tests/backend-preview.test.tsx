// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useBackendPreview } from "../services/use-backend-preview";
import { scalar, valueResult, type CalculationResult } from "../domain/calculation-result";
import { createInitialState } from "../domain/initial-state";
const mocks = vi.hoisted(() => ({ previews: vi.fn(), state: {} }));
vi.mock("../context/kkv-context", () => ({ useKkv: () => mocks }));

it("aborts stale previews, clears old results on data change and surfaces API failures", async () => {
  vi.useFakeTimers();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.state = createInitialState(2026);
  let finish!: (results: CalculationResult[]) => void;
  mocks.previews
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue([valueResult(scalar(2))]);
  let response!: ReturnType<typeof useBackendPreview>;
  const context = [
    {
      kind: "field" as const,
      projectId: "p",
      fieldId: "f",
      year: 2026,
      month: 1,
      columnId: "actual",
    },
  ];
  function Probe({ value }: { value: number }) {
    response = useBackendPreview({ kind: "literal", value }, context);
    return null;
  }
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(<Probe value={1} />);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    const signal = mocks.previews.mock.calls[0][2] as AbortSignal;
    await act(async () => {
      root.render(<Probe value={2} />);
      await vi.advanceTimersByTimeAsync(250);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(signal.aborted).toBe(true);
    expect(response.results[0].value).toEqual(scalar(2));
    await act(async () => finish([valueResult(scalar(1))]));
    expect(response.results[0].value).toEqual(scalar(2));
    mocks.previews.mockRejectedValueOnce(new Error("offline"));
    mocks.state = createInitialState(2026);
    await act(async () => {
      root.render(<Probe value={2} />);
    });
    expect(response).toMatchObject({ loading: true, results: [] });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(response).toMatchObject({ loading: false, error: "offline", results: [] });
  } finally {
    await act(async () => root.unmount());
    vi.clearAllTimers();
    vi.useRealTimers();
  }
});
