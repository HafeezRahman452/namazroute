/**
 * Reliable Alarm & Makkah Azaan Audio Engine for Ainul Connect.
 *
 * Solves mobile & desktop browser autoplay locks by:
 * 1. Maintaining a single shared AudioContext unlocked on first user gesture.
 * 2. Pre-priming a single shared HTMLAudioElement for /audio/makkah-azaan.mp3 on first gesture.
 * 3. Providing full uninterrupted Makkah Azaan playback + loud, realistic synthesized alarm ringtones
 *    (Classic Alarm Ring, Clear Masjid Bell, Gentle Wake Tone) + vibration patterns.
 */

const MAKKAH_AZAAN_SRC = '/audio/makkah-azaan.mp3';

let sharedAudioCtx: AudioContext | null = null;
let sharedAzaanAudio: HTMLAudioElement | null = null;
let audioUnlocked = false;
let unlockListenersAttached = false;

let activeLoopTimer: number | null = null;
let activePreviewStopTimer: number | null = null;
let activeVibrateTimer: number | null = null;
let activeMode: 'idle' | 'preview' | 'ringing' = 'idle';
let activeSoundId: string | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx) return sharedAudioCtx;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    sharedAudioCtx = new Ctor();
  } catch {
    return null;
  }
  return sharedAudioCtx;
}

function getAzaanAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAzaanAudio) {
    const audio = new Audio(MAKKAH_AZAAN_SRC);
    audio.preload = 'auto';
    audio.setAttribute('playsinline', 'true');
    sharedAzaanAudio = audio;
  }
  return sharedAzaanAudio;
}

/**
 * Must be called inside any user gesture (tap, click, Save Alarm, Test Tone) so the browser
 * grants permission for future scheduled alarms to play sound automatically.
 */
export function unlockAlarmAudio(): void {
  if (typeof window === 'undefined') return;

  const ctx = getAudioContext();
  if (ctx) {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    try {
      // Play 1-sample silent buffer to unlock iOS Safari Web Audio
      const buffer = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore
    }
  }

  // Prime the shared HTMLAudioElement once (silently) so iOS/Chrome allows unattended .play() later
  if (!audioUnlocked) {
    const azaan = getAzaanAudio();
    if (azaan && azaan.paused) {
      const prevMuted = azaan.muted;
      const prevVol = azaan.volume;
      azaan.muted = true;
      azaan.volume = 0;
      const p = azaan.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          // Only pause if nothing intentionally started playing meanwhile
          if (activeMode === 'idle') {
            azaan.pause();
            azaan.currentTime = 0;
          }
          azaan.muted = prevMuted;
          azaan.volume = prevVol || 1;
          audioUnlocked = true;
        }).catch(() => {
          azaan.muted = prevMuted;
          azaan.volume = prevVol || 1;
        });
      }
    }
  }
}

/**
 * Attaches global first-gesture unlock listeners once at app startup.
 */
export function initAlarmAudioUnlock(): () => void {
  if (typeof window === 'undefined' || unlockListenersAttached) {
    return () => {};
  }
  unlockListenersAttached = true;

  const handleGesture = () => {
    unlockAlarmAudio();
    if (audioUnlocked) {
      window.removeEventListener('pointerdown', handleGesture, true);
      window.removeEventListener('touchstart', handleGesture, true);
      window.removeEventListener('click', handleGesture, true);
      window.removeEventListener('keydown', handleGesture, true);
    }
  };

  window.addEventListener('pointerdown', handleGesture, { capture: true, passive: true });
  window.addEventListener('touchstart', handleGesture, { capture: true, passive: true });
  window.addEventListener('click', handleGesture, { capture: true, passive: true });
  window.addEventListener('keydown', handleGesture, { capture: true });

  return () => {
    unlockListenersAttached = false;
    window.removeEventListener('pointerdown', handleGesture, true);
    window.removeEventListener('touchstart', handleGesture, true);
    window.removeEventListener('click', handleGesture, true);
    window.removeEventListener('keydown', handleGesture, true);
  };
}

/**
 * Plays a single crisp cycle of one of the synthesized alarm tones via unlocked Web Audio API.
 * Returns true if audio context is running, false if blocked/suspended.
 */
async function playSynthPatternOnce(soundId: string): Promise<boolean> {
  if (soundId === 'vibrate_only') return true;
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') return false;

    const now = ctx.currentTime + 0.02;

    if (soundId === 'classic_chime') {
      // Unmistakable Classic Alarm Ring: 4 crisp rapid double-beeps (be-be-be-beep)
      const pulseOffsets = [0, 0.16, 0.32, 0.48, 0.92, 1.08, 1.24, 1.4];
      for (const offset of pulseOffsets) {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.type = 'square';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(1046.5, now + offset); // C6
        osc2.frequency.setValueAtTime(1318.5, now + offset); // E6
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(0.32, now + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.12);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        osc1.start(now + offset);
        osc2.start(now + offset);
        osc1.stop(now + offset + 0.13);
        osc2.stop(now + offset + 0.13);
      }
      return true;
    }

    if (soundId === 'bell_clear') {
      // Rich Clear Masjid Bell: resonant fundamental + harmonic overtones x2 strikes
      const strikes = [0, 1.05];
      for (const s of strikes) {
        const harmonics: Array<[number, number, number]> = [
          [587.33, 0.42, 0.95], // D5 fundamental
          [1174.66, 0.22, 0.65], // D6 octave
          [1760.0, 0.12, 0.42], // A6 harmonic
        ];
        for (const [freq, peak, dur] of harmonics) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + s);
          gain.gain.setValueAtTime(0.001, now + s);
          gain.gain.linearRampToValueAtTime(peak, now + s + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, now + s + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + s);
          osc.stop(now + s + dur + 0.02);
        }
      }
      return true;
    }

    if (soundId === 'gentle_tone') {
      // Warm ascending wake melody (C5 -> E5 -> G5 -> B5 -> C6)
      const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.24;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.38, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.52);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.55);
      });
      return true;
    }

    // Fallback melodic Azaan-inspired chime (only if /audio/makkah-azaan.mp3 fails to load)
    const callNotes = [440, 523.25, 587.33, 659.25, 587.33, 523.25];
    callNotes.forEach((freq, idx) => {
      const start = now + idx * 0.32;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.34, start + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
    return true;
  } catch {
    return false;
  }
}

export function stopAllAlarmAudio(): void {
  if (activeLoopTimer !== null) {
    window.clearInterval(activeLoopTimer);
    activeLoopTimer = null;
  }
  if (activePreviewStopTimer !== null) {
    window.clearTimeout(activePreviewStopTimer);
    activePreviewStopTimer = null;
  }
  if (activeVibrateTimer !== null) {
    window.clearInterval(activeVibrateTimer);
    activeVibrateTimer = null;
  }
  if (sharedAzaanAudio) {
    try {
      sharedAzaanAudio.pause();
      sharedAzaanAudio.currentTime = 0;
      sharedAzaanAudio.loop = false;
    } catch {
      // Ignore
    }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore
    }
  }
  activeMode = 'idle';
  activeSoundId = null;
}

export function isAlarmAudioPlaying(soundId?: string): boolean {
  if (activeMode === 'idle') return false;
  if (soundId) return activeSoundId === soundId;
  return true;
}

/**
 * Plays a short preview of any selected alarm sound (real Makkah Azaan MP3 or synthesized ringtone).
 * Calling again with the same soundId while playing stops the preview cleanly.
 */
export async function playAlarmPreview(soundId: string): Promise<boolean> {
  unlockAlarmAudio();

  if (activeMode === 'preview' && activeSoundId === soundId) {
    stopAllAlarmAudio();
    return false;
  }

  stopAllAlarmAudio();
  activeMode = 'preview';
  activeSoundId = soundId;

  if (soundId === 'vibrate_only') {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([300, 150, 300]);
      } catch {
        // Ignore
      }
    }
    activePreviewStopTimer = window.setTimeout(() => {
      if (activeMode === 'preview') stopAllAlarmAudio();
    }, 900);
    return true;
  }

  if (soundId === 'adhan_soft') {
    const azaan = getAzaanAudio();
    if (azaan) {
      try {
        azaan.muted = false;
        azaan.volume = 1.0;
        azaan.loop = false;
        azaan.currentTime = 0;
        await azaan.play();
        audioUnlocked = true;
        // Preview first 12 seconds of Makkah Azaan cleanly
        activePreviewStopTimer = window.setTimeout(() => {
          if (activeMode === 'preview') stopAllAlarmAudio();
        }, 12000);
        return true;
      } catch {
        // Fallback to synth chime if file blocked
      }
    }
  }

  const played = await playSynthPatternOnce(soundId);
  activePreviewStopTimer = window.setTimeout(() => {
    if (activeMode === 'preview') stopAllAlarmAudio();
  }, 2400);
  return played;
}

/**
 * Starts continuous alarm ringing until stopAllAlarmAudio() is called (on Snooze or Dismiss).
 * - For 'adhan_soft': plays full uninterrupted authentic Makkah Azaan (/audio/makkah-azaan.mp3)
 * - For other ringtones: loops the crisp alarm ringtone continuously
 * - Triggers vibration pattern if vibrate=true
 * Returns { started: boolean } so UI can show a prominent "Tap to Play Sound" fallback if browser blocked autoplay.
 */
export async function startAlarmRinging(
  soundId: string,
  vibrate: boolean
): Promise<{ started: boolean }> {
  stopAllAlarmAudio();
  activeMode = 'ringing';
  activeSoundId = soundId;

  if (vibrate && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    const buzz = () => {
      try {
        navigator.vibrate([500, 250, 500, 250, 500]);
      } catch {
        // Ignore
      }
    };
    buzz();
    activeVibrateTimer = window.setInterval(buzz, 2800);
  }

  if (soundId === 'vibrate_only') {
    return { started: true };
  }

  if (soundId === 'adhan_soft') {
    const azaan = getAzaanAudio();
    if (azaan) {
      try {
        azaan.muted = false;
        azaan.volume = 1.0;
        azaan.loop = true;
        azaan.currentTime = 0;
        await azaan.play();
        audioUnlocked = true;
        return { started: true };
      } catch {
        // If HTMLAudio autoplay was blocked by browser, try Web Audio fallback once
      }
    }
  }

  const firstPlayed = await playSynthPatternOnce(soundId);
  const loopMs = soundId === 'classic_chime' ? 2100 : soundId === 'bell_clear' ? 2400 : 2600;
  activeLoopTimer = window.setInterval(() => {
    if (activeMode !== 'ringing') return;
    void playSynthPatternOnce(soundId);
  }, loopMs);

  return { started: firstPlayed };
}
