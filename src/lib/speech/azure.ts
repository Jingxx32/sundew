import * as sdk from "microsoft-cognitiveservices-speech-sdk";
import { assertAiAllowed, reserveGuestAiSpend } from "@/lib/access/ai-guard";
import { azureSpeechCostMicrodollars } from "@/lib/access/ai-pricing";
import { mergeSegments, type SegmentAssessment } from "./merge-segments";

export type AssessmentResult = SegmentAssessment;

/**
 * Runs Azure pronunciation assessment on a 16kHz mono PCM16 WAV buffer.
 * `referenceText` set  → scripted assessment (miscue detection on), one sentence via
 *                        recognizeOnceAsync.
 * `referenceText` null → unscripted assessment (Task 2 dialogue turns and follow-ups) via
 *                        continuous recognition. recognizeOnceAsync stops at the first pause of
 *                        about two seconds and silently drops the rest of the turn.
 * Assessment language is fr-FR (standard French, per spec).
 */
export async function assessPronunciation(
  wav: Buffer,
  referenceText: string | null,
): Promise<AssessmentResult | null> {
  const { isGuest } = await assertAiAllowed();
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) {
    throw new Error("AZURE_SPEECH_KEY / AZURE_SPEECH_REGION not set");
  }

  const exactCost = azureSpeechCostMicrodollars(wav.length);
  const lease = isGuest ? await reserveGuestAiSpend(exactCost) : null;

  const speechConfig = sdk.SpeechConfig.fromSubscription(key, region);
  speechConfig.speechRecognitionLanguage = "fr-FR";

  const audioConfig = sdk.AudioConfig.fromWavFileInput(wav);
  const pronConfig = new sdk.PronunciationAssessmentConfig(
    referenceText ?? "",
    sdk.PronunciationAssessmentGradingSystem.HundredMark,
    sdk.PronunciationAssessmentGranularity.Phoneme,
    referenceText !== null, // enableMiscue only makes sense with a reference
  );

  const recognizer = new sdk.SpeechRecognizer(speechConfig, audioConfig);
  pronConfig.applyTo(recognizer);

  try {
    if (referenceText === null) {
      const segments = await recognizeContinuously(recognizer).finally(() => recognizer.close());
      await lease?.settle(exactCost);
      return mergeSegments(segments.map(toAssessment));
    }

    const result = await new Promise<sdk.SpeechRecognitionResult>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Speech recognition timed out")), 45_000);
      recognizer.recognizeOnceAsync(
        (value) => { clearTimeout(timeout); resolve(value); },
        (error) => { clearTimeout(timeout); reject(error); },
      );
    }).finally(() => recognizer.close());

    await lease?.settle(exactCost);
    if (result.reason !== sdk.ResultReason.RecognizedSpeech) {
      return null; // no speech detected / canceled
    }
    return toAssessment(result);
  } catch (err) {
    await lease?.settle(0);
    throw err;
  }
}

/** Collects every recognized segment until the WAV input ends. */
function recognizeContinuously(recognizer: sdk.SpeechRecognizer) {
  return new Promise<sdk.SpeechRecognitionResult[]>((resolve, reject) => {
    const results: sdk.SpeechRecognitionResult[] = [];
    const timeout = setTimeout(() => reject(new Error("Speech recognition timed out")), 45_000);
    recognizer.recognized = (_sender, event) => {
      if (event.result.reason === sdk.ResultReason.RecognizedSpeech && event.result.text) results.push(event.result);
    };
    // End of the WAV input also arrives as a cancellation; only an error fails the turn.
    recognizer.canceled = (_sender, event) => {
      if (event.reason !== sdk.CancellationReason.Error) return;
      clearTimeout(timeout);
      reject(new Error(`Speech recognition failed: ${event.errorDetails}`));
    };
    recognizer.sessionStopped = () => {
      clearTimeout(timeout);
      recognizer.stopContinuousRecognitionAsync(() => resolve(results), (error) => reject(new Error(error)));
    };
    recognizer.startContinuousRecognitionAsync(undefined, (error) => {
      clearTimeout(timeout);
      reject(new Error(error));
    });
  });
}

function toAssessment(result: sdk.SpeechRecognitionResult): AssessmentResult {
  const pron = sdk.PronunciationAssessmentResult.fromResult(result);
  const detail = JSON.parse(
    result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult),
  );
  type RawPhoneme = { Phoneme: string; PronunciationAssessment?: { AccuracyScore?: number } };
  type RawWord = {
    Word: string;
    PronunciationAssessment?: { AccuracyScore?: number; ErrorType?: string };
    Phonemes?: RawPhoneme[];
  };
  const words = ((detail?.NBest?.[0]?.Words ?? []) as RawWord[]).map((w) => ({
    word: w.Word,
    accuracyScore: w.PronunciationAssessment?.AccuracyScore ?? 0,
    errorType: w.PronunciationAssessment?.ErrorType ?? "None",
    phonemes: (w.Phonemes ?? []).map((p) => ({
      phoneme: p.Phoneme,
      accuracyScore: p.PronunciationAssessment?.AccuracyScore ?? 0,
    })),
  }));

  return {
    transcript: result.text,
    accuracyScore: pron.accuracyScore,
    fluencyScore: pron.fluencyScore,
    completenessScore: pron.completenessScore,
    pronunciationScore: pron.pronunciationScore,
    words,
  };
}
