import { afterEach, describe, expect, it, vi } from "vitest";
import {
  playNavClickSound,
  primeNavAudio,
  resetNavAudioForTests,
} from "@/lib/client/ui-sound";

function stubAudioContext(initialState: AudioContextState) {
  const startMock = vi.fn();
  const stopMock = vi.fn();
  const connectMock = vi.fn();
  const resumeMock = vi.fn().mockResolvedValue(undefined);

  class MockAudioContext {
    state: AudioContextState = initialState;
    currentTime = 1.25;
    destination = {} as AudioDestinationNode;
    resume = resumeMock;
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

  const audioSession = { type: "auto" };
  vi.stubGlobal("window", {
    AudioContext: MockAudioContext,
    navigator: { audioSession },
  });

  return { audioSession, resumeMock, startMock, stopMock };
}

describe("nav click sound", () => {
  afterEach(() => {
    resetNavAudioForTests();
    vi.unstubAllGlobals();
  });

  it("no-ops safely when window is undefined (SSR)", () => {
    expect(() => playNavClickSound()).not.toThrow();
    expect(() => primeNavAudio()).not.toThrow();
  });

  it("configures ambient audioSession and triggers the soft tap when running", () => {
    const { audioSession, startMock, stopMock } = stubAudioContext("running");

    playNavClickSound();

    expect(audioSession.type).toBe("ambient");
    expect(startMock).toHaveBeenCalledTimes(2);
    expect(stopMock).toHaveBeenCalledTimes(2);
  });

  it("resumes a suspended context and still schedules the tap immediately", () => {
    const { resumeMock, startMock } = stubAudioContext("suspended");

    playNavClickSound();

    expect(resumeMock).toHaveBeenCalledTimes(1);
    expect(startMock).toHaveBeenCalledTimes(2);
  });

  it("primes a suspended context on pointerdown without playing yet", () => {
    const { resumeMock, startMock } = stubAudioContext("suspended");

    primeNavAudio();

    expect(resumeMock).toHaveBeenCalledTimes(1);
    expect(startMock).not.toHaveBeenCalled();
  });
});
