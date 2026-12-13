// Type declarations for @lumaform/orb/audio.
//
// public-api.test.mjs fails when the two files export different names.
import type { AudioSource } from '../../index.js';

export interface LevelOptions {
  /** RMS at or below this reads as silence. Default 0.02. */
  floor?: number;
  /** RMS that maps to a full level of 1. Default 0.35. */
  ceiling?: number;
  /** Default 1. */
  gain?: number;
}

export interface SmoothingOptions {
  /** Share of the gap closed per read while rising, 0..1. Default 0.5. */
  attack?: number;
  /** Share of the gap closed per read while falling, 0..1. Default 0.12. */
  release?: number;
}

export interface LevelFollowerOptions extends LevelOptions, SmoothingOptions {}

export interface LevelFollower {
  readonly value: number;
  /** Feed one RMS reading; returns the smoothed level, 0..1. */
  push(rms: number): number;
  setOptions(options?: LevelFollowerOptions): void;
  reset(): void;
}

export type AudioInputMode = 'mic' | 'tone' | 'file';

/** A microphone, test tone or audio file. Pass it to `setAudioSource()`. */
export interface AudioInput extends AudioSource {
  /** Asks for permission. Resolves false if refused, unavailable or superseded. */
  startMic(): Promise<boolean>;
  /** A silent tone, for checking audio routes. Frequency in Hz, default 220. */
  startTestTone(frequency?: number): Promise<boolean>;
  /** Loads a file without playing it; call `playFile()` from a user gesture. */
  startFile(file: File | null | undefined): Promise<boolean>;
  playFile(): Promise<boolean>;
  /** Pauses and rewinds, keeping the file loaded. `stop()` unloads it. */
  stopFilePlayback(): void;
  setLoop(value: boolean): void;
  setMuted(value: boolean): void;
  setOptions(options?: LevelFollowerOptions): void;
  stop(): void;
  dispose(): void;
  /** null when nothing is running. */
  readonly mode: AudioInputMode | null;
  readonly isPlaying: boolean;
  /** Empty when no file is loaded. */
  readonly fileName: string;
  readonly loop: boolean;
  readonly muted: boolean;
  /** Gain reaching the speakers: always 0 unless a file is loaded and unmuted. */
  readonly outputLevel: number;
  /** The last level `read()` computed. */
  readonly level: number;
}

export declare function createAudioInput(options?: LevelFollowerOptions): AudioInput;

/** Shortens a name for display, keeping its extension. Default max 28. */
export declare function displayFileName(name?: string, max?: number): string;
/** Speaker gain for a mode: 0 for anything but an unmuted file. */
export declare function gainForMode(mode: AudioInputMode | null, options?: { muted?: boolean }): number;
export declare function isSupportedAudioFile(name?: string, type?: string): boolean;

export declare function createLevelFollower(options?: LevelFollowerOptions): LevelFollower;
export declare function normalizeLevel(rms: number, options?: LevelOptions): number;
/** RMS, 0..1, of `AnalyserNode.getByteTimeDomainData` output. */
export declare function rmsFromTimeDomain(bytes: ArrayLike<number> | null | undefined): number;
export declare function smoothLevel(previous: number, target: number, options?: SmoothingOptions): number;
