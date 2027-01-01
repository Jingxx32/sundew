/** Holds a minute of 16 kHz mono PCM16 (1.9 MB). */
export const MAX_TURN_BYTES = 2 * 1024 * 1024;
export const TURN_SECONDS = 30;
/** The recording scored next to the mark of a practice with Claude. */
export const PRONUNCIATION_SECONDS = 60;

/** The length of a 16 kHz mono PCM16 WAV; null when it is anything else or too long. */
export function wavDurationSeconds(buffer: Buffer, maxSeconds: number = TURN_SECONDS): number | null {
  if (buffer.length < 44 || buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") return null;
  const channels = buffer.readUInt16LE(22);
  const sampleRate = buffer.readUInt32LE(24);
  const bytesPerSecond = buffer.readUInt32LE(28);
  const dataSize = buffer.readUInt32LE(40);
  if (buffer.readUInt16LE(20) !== 1 || channels !== 1 || sampleRate !== 16000 || bytesPerSecond !== 32000) return null;
  if (dataSize === 0 || dataSize + 44 !== buffer.length) return null;
  const seconds = dataSize / bytesPerSecond;
  return seconds > 0 && seconds <= maxSeconds + 0.5 ? seconds : null;
}
