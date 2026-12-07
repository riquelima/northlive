import { afterEach, describe, expect, it, vi } from "vitest";
import { playNavClickSound, resetNavAudioForTests } from "@/lib/client/ui-sound";

describe("playNavClickSound", () => {
  afterEach(() => {
    resetNavAudioForTests();
    vi.unstubAllGlobals();
  });

  it("no-ops safely when window is undefined (SSR)", () => {
    expect(() => playNavClickSound()).not.toThrow();
  });

  it("configures ambient audioSession and triggers soft oscillator tap when AudioContext exists", () => {
    const startMock = vi.fn();
    const stopMock = vi.fn();
    const connectMock = vi.fn();

    class MockAudioContext {
      state: AudioContextState = "running";
      currentTime = 1.25;
      destination = {} as AudioDestinationNode;
      resume = vi.fn().mockResolvedValue(undefined);
      createOscillator = vi.fn(() => ({
        type: "sine",
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: connectMock,
        start: startMock,
        stop: stopMock,
      }));
      createGain = vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: connectMock,
      }));
    }

    const mockAudioSession = { type: "auto" };
    vi.stubGlobal("window", {
      AudioContext: MockAudioContext,
      navigator: { audioSession: mockAudioSession },
    });

    playNavClickSound();

    expect(mockAudioSession.type).toBe("ambient");
    expect(startMock).toHaveBeenCalledTimes(2);
    expect(stopMock).toHaveBeenCalledTimes(2);
  });
});
