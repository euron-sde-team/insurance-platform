import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useBusy } from "./useBusy";
import { deferred } from "./test-utils";

describe("useBusy", () => {
  it("starts idle, reports busy while a run is pending, and passes the result through", async () => {
    const { result } = renderHook(() => useBusy());
    expect(result.current.busy).toBe(false);

    const d = deferred<string>();
    let promise: Promise<string | undefined> | undefined;
    act(() => {
      promise = result.current.run(() => d.promise);
    });
    expect(result.current.busy).toBe(true);

    await act(async () => {
      d.resolve("ok");
      await promise;
    });
    expect(result.current.busy).toBe(false);
    await expect(promise).resolves.toBe("ok");
  });

  it("drops a second call while one is in flight", async () => {
    const { result } = renderHook(() => useBusy());
    const d = deferred<string>();
    let calls = 0;
    let first: Promise<string | undefined> | undefined;
    act(() => {
      first = result.current.run(async () => {
        calls += 1;
        return d.promise;
      });
    });
    const second = await result.current.run(async () => {
      calls += 1;
      return "ignored";
    });
    expect(second).toBeUndefined();
    expect(calls).toBe(1);

    await act(async () => {
      d.resolve("done");
      await first;
    });
    expect(result.current.busy).toBe(false);

    // Idle again: a fresh run goes through.
    await act(async () => {
      await result.current.run(async () => "again");
    });
  });
});
