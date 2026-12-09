// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DictateButton } from "./DictateButton";
import { appendSpoken, recognitionCtor, type Recognition } from "./speech";

let instances: FakeRecognition[] = [];
class FakeRecognition implements Recognition {
  continuous = false; interimResults = true; lang = "";
  onresult: Recognition["onresult"] = null; onend: Recognition["onend"] = null; onerror: Recognition["onerror"] = null;
  started = false; stopped = false;
  constructor() { instances.push(this); }
  start() { this.started = true; }
  stop() { this.stopped = true; this.onend?.(); }
  abort() { this.onend?.(); }
}
afterEach(() => { cleanup(); instances = []; delete (window as never as Record<string, unknown>).SpeechRecognition; delete (window as never as Record<string, unknown>).webkitSpeechRecognition; });

describe("dictation", () => {
  it("is absent when the browser has no speech recognition", () => {
    const { container } = render(<DictateButton value="" onChange={() => {}} max={100} label="x" />);
    expect(container.querySelector("button")).toBeNull();
    expect(recognitionCtor({})).toBeNull();
  });

  it("holds to talk and appends final phrases to the box text", () => {
    (window as never as Record<string, unknown>).webkitSpeechRecognition = FakeRecognition;
    const onChange = vi.fn();
    render(<DictateButton value="Cache first." onChange={onChange} max={100} label="the note" />);
    const btn = screen.getByRole("button", { name: /hold to dictate/i });
    fireEvent.pointerDown(btn);
    expect(instances).toHaveLength(1);
    expect(instances[0].started).toBe(true);
    act(() => instances[0].onresult?.({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: "ignore" } }, { isFinal: true, 0: { transcript: "reads dominate" } }] }));
    expect(onChange).toHaveBeenCalledWith("Cache first. reads dominate");
    fireEvent.pointerUp(btn);
    expect(instances[0].stopped).toBe(true);
    expect(screen.getByText(/may process your audio/i)).toBeTruthy();
  });

  it("says so when the microphone is blocked", () => {
    (window as never as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    render(<DictateButton value="" onChange={() => {}} max={100} label="x" />);
    fireEvent.pointerDown(screen.getByRole("button", { name: /hold to dictate/i }));
    act(() => instances[0].onerror?.({ error: "not-allowed" }));
    expect(screen.getByRole("status").textContent).toMatch(/blocked/);
  });

  it("respects the length limit", () => {
    expect(appendSpoken("abc", "defgh", 6)).toBe("abc de");
    expect(appendSpoken("abc", "  ", 6)).toBe("abc");
  });
});
