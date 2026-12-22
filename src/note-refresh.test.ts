import { afterEach, describe, expect, it, vi } from "vitest";
import { noteRefresh } from "./note-refresh";
afterEach(()=>vi.useRealTimers());
describe("note refresh lifetime",()=>{
 it("ignores a late read after deletion and never restarts its timer",async()=>{
  vi.useFakeTimers();let resolve!:(value:number)=>void;
  const read=vi.fn(()=>new Promise<number>(r=>resolve=r));const apply=vi.fn();
  const dispose=noteRefresh(read,apply);dispose();resolve(3);
  await vi.runAllTimersAsync();expect(apply).not.toHaveBeenCalled();expect(read).toHaveBeenCalledTimes(1);
 });
 it("clears removed data on failure and cancels scheduled polling",async()=>{
  vi.useFakeTimers();const apply=vi.fn();const read=vi.fn().mockRejectedValue(new Error("removed"));
  const dispose=noteRefresh(read,apply);await Promise.resolve();await Promise.resolve();
  expect(apply).toHaveBeenCalledWith(undefined);dispose();await vi.runAllTimersAsync();expect(read).toHaveBeenCalledTimes(1);
 });
});
