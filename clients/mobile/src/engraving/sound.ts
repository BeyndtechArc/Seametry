import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";

// Made for Seametry from noise and one falling tone: a fingertip on card. They
// follow the phone's silent switch and never stop music.
const finger = require("../../assets/sounds/tap-1.wav") as number;
const bubble = require("../../assets/sounds/tap-2.wav") as number;

// A missing sound or motor must never interrupt a screen, so each is let go quietly.
const quietly = (work: () => Promise<unknown> | void) => {
  try { void Promise.resolve(work()).catch(() => {}); } catch { /* nothing to play with */ }
};

const awake = () => process.env.EXPO_OS !== "web" || navigator.userActivation.hasBeenActive;
const motor = (work: () => Promise<unknown>) => { if (awake()) quietly(work); };

export function createSounds() {
  quietly(() => setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers" }));
  const load = (module: number) => { try { return createAudioPlayer(module); } catch { return undefined; } };
  const taps = { finger: load(finger), bubble: load(bubble) };
  const play = (player: AudioPlayer | undefined, volume: number) => {
    // A browser refuses both until the page has been touched; a phone does not ask.
    if (!player || !awake()) return;
    quietly(async () => { player.volume = volume; await player.seekTo(0); player.play(); });
  };
  return {
    /** The first finger lands, or the bubble comes to rest: the same tap, and the same touch in the hand. */
    tap(what: keyof typeof taps, volume: number) { play(taps[what], volume); motor(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)); },
    move() { motor(() => Haptics.selectionAsync()); },
    release() { for (const player of Object.values(taps)) quietly(() => player?.remove()); },
  };
}
export type Sounds = ReturnType<typeof createSounds>;
