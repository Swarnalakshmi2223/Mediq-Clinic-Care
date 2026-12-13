import { env, getAiConfigStatus } from '../config/env';
import { logger } from '../config/logger';
import { ILabMarker } from '../models/mongo';

export const MANDATORY_AI_DISCLAIMER =
  'This is an AI-generated informational explanation, not a medical diagnosis or treatment recommendation. Please discuss your results with your doctor.';

export interface AiSummaryResult {
  status: 'READY' | 'UNAVAILABLE' | 'FAILED';
  plainLanguageSummary?: string;
  keyObservations?: string[];
  questionsForDoctor?: string[];
  disclaimer: string;
  provider?: string;
  model?: string;
  generatedAt?: Date;
  unavailableReason?: string;
  errorCode?: string;
}

export function isAiProviderConfigured(): boolean {
  return getAiConfigStatus(env).configured;
}

function parseAiJson(raw: string): {
  plainLanguageSummary: string;
  keyObservations?: string[];
  questionsForDoctor?: string[];
} {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned) as {
    plainLanguageSummary?: unknown;
    keyObservations?: unknown;
    questionsForDoctor?: unknown;
  };
  if (typeof parsed.plainLanguageSummary !== 'string' || !parsed.plainLanguageSummary.trim()) {
    throw new Error('INVALID_PROVIDER_RESPONSE');
  }
  return {
    plainLanguageSummary: parsed.plainLanguageSummary.trim(),
    keyObservations: Array.isArray(parsed.keyObservations)
      ? parsed.keyObservations.filter((item): item is string => typeof item === 'string')
      : [],
    questionsForDoctor: Array.isArray(parsed.questionsForDoctor)
      ? parsed.questionsForDoctor.filter((item): item is string => typeof item === 'string')
      : [],
  };
}

function buildProviderFailureFallback(input: {
  testName: string;
  markers: ILabMarker[];
  extractedText?: string;
}, reason: string, provider: string, model: string, errorCode: string): AiSummaryResult {
  const observations = input.markers.map((marker) => {
    const value = `${marker.value}${marker.unit ? ` ${marker.unit}` : ''}`;
    const reference = marker.referenceRange ? ` Reference range: ${marker.referenceRange}.` : '';
    const flag = marker.flag && marker.flag !== 'UNKNOWN'
      ? ` The uploaded report flags this result as ${marker.flag.toLowerCase()}.`
      : ' The uploaded report does not provide a clear high/low flag for this result.';
    return `${marker.name}: ${value}.${reference}${flag}`;
  });

  const reportText = input.extractedText?.trim();
  const plainLanguageSummary = observations.length > 0
    ? `The external AI explanation service is temporarily unavailable. Here is a direct summary of the values provided for ${input.testName}: ${observations.join(' ')}`
    : reportText
      ? `The external AI explanation service is temporarily unavailable. The uploaded report text for ${input.testName} begins: ${reportText.slice(0, 800)}`
      : `The external AI explanation service is temporarily unavailable, and no structured values were provided for ${input.testName}. Please view or download the original report.`;

  return {
    status: 'FAILED',
    plainLanguageSummary,
    keyObservations: observations,
    questionsForDoctor: [
      'Please ask your doctor how these results should be interpreted with your symptoms and medical history.',
    ],
    disclaimer: MANDATORY_AI_DISCLAIMER,
    provider,
    model,
    generatedAt: new Date(),
    unavailableReason: reason,
    errorCode,
  };
}

export async function generateLabExplanation(input: {
  testName: string;
  markers: ILabMarker[];
  extractedText?: string;
}): Promise<AiSummaryResult> {
  const hasContent =
    (input.markers && input.markers.length > 0) ||
    Boolean(input.extractedText && input.extractedText.trim().length > 10);

  if (!hasContent) {
    return {
      status: 'UNAVAILABLE',
      errorCode: 'AI_INPUT_MISSING',
      disclaimer: MANDATORY_AI_DISCLAIMER,
      unavailableReason:
        'No structured lab values or readable report text were available to summarize. Please view or download the original lab report.',
    };
  }

  const aiConfig = getAiConfigStatus(env);
  if (!aiConfig.configured) {
    return {
      status: 'UNAVAILABLE',
      errorCode: 'AI_NOT_CONFIGURED',
      provider: aiConfig.provider,
      model: aiConfig.model,
      disclaimer: MANDATORY_AI_DISCLAIMER,
      unavailableReason: `${aiConfig.message} You can still view and download the original lab report.`,
    };
  }

  // Strictly de-identified payload: NEVER send patient name, email, phone, or MRN
  const deidentifiedPayload = {
    testName: input.testName,
    markers: input.markers.map((m) => ({
      name: m.name,
      value: m.value,
      unit: m.unit,
      referenceRange: m.referenceRange,
      flag: m.flag,
    })),
    excerpt: input.extractedText ? input.extractedText.slice(0, 3000) : undefined,
  };

  const systemPrompt = [
    'You are a careful healthcare communication assistant helping a patient understand their lab report in calm, plain language.',
    'Rules:',
    '1. Summarize ONLY the lab values, units, flags, and reference ranges provided. Never invent a result or reference range.',
    '2. Explain in 2-4 calm sentences what the supplied values mean compared with their supplied ranges, without diagnosing the patient.',
    '3. Add one keyObservations entry for every supplied marker, including its value, reference range when present, and whether it is high, low, normal, or unclear.',
    '4. If a reference range or flag is missing, say that the result cannot be classified reliably without the laboratory range and doctor review.',
    '5. Add 2-3 practical questionsForDoctor based only on the supplied results; do not recommend medication changes or treatment.',
    '6. Explicitly keep the explanation informational and encourage discussion with the treating doctor.',
    '7. Respond strictly as JSON with keys: plainLanguageSummary (string), keyObservations (string[]), questionsForDoctor (string[]).',
  ].join('\n');

  try {
    if (aiConfig.provider === 'openai') {
      const model = aiConfig.model;
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENAI_API_KEY!.trim()}`,
        },
        signal: AbortSignal.timeout(env.AI_REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          temperature: 0.2,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: JSON.stringify(deidentifiedPayload) },
          ],
        }),
      });
      if (!res.ok) throw new Error(`OPENAI_HTTP_${res.status}`);
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content;
      if (!raw) throw new Error('EMPTY_PROVIDER_RESPONSE');
      const parsed = parseAiJson(raw);
      return {
        status: 'READY',
        plainLanguageSummary: parsed.plainLanguageSummary,
        keyObservations: parsed.keyObservations ?? [],
        questionsForDoctor: parsed.questionsForDoctor ?? [],
        disclaimer: MANDATORY_AI_DISCLAIMER,
        provider: 'openai',
        model,
        generatedAt: new Date(),
      };
    }

    if (aiConfig.provider === 'gemini') {
      const model = aiConfig.model;
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY!.trim())}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(env.AI_REQUEST_TIMEOUT_MS),
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `${systemPrompt}\n\nLab data:\n${JSON.stringify(deidentifiedPayload)}`,
                  },
                ],
              },
            ],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
          }),
        }
      );
      if (!res.ok) throw new Error(`GEMINI_HTTP_${res.status}`);
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) throw new Error('EMPTY_PROVIDER_RESPONSE');
      const parsed = parseAiJson(raw);
      return {
        status: 'READY',
        plainLanguageSummary: parsed.plainLanguageSummary,
        keyObservations: parsed.keyObservations ?? [],
        questionsForDoctor: parsed.questionsForDoctor ?? [],
        disclaimer: MANDATORY_AI_DISCLAIMER,
        provider: 'gemini',
        model,
        generatedAt: new Date(),
      };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'PROVIDER_ERROR';
    // Never log full error objects that might include URL query strings or headers
    logger.warn({ provider: aiConfig.provider, code: message }, 'AI lab summary generation failed');
    const isAuth = message.includes('401') || message.includes('403');
    const isRate = message.includes('429');
    const isTimeout = message.toLowerCase().includes('timeout') || message.includes('AbortError');
    const reason = isAuth
      ? 'The configured AI API key was rejected by the provider. Verify OPENAI_API_KEY or GEMINI_API_KEY in backend/.env.'
      : isRate
        ? 'AI provider rate limit or quota was reached. Please try again shortly.'
        : isTimeout
          ? 'The AI explanation request timed out. Please try again shortly.'
          : 'AI explanation service is temporarily unavailable. Please view or download your original lab report.';
    const errorCode = isAuth
      ? 'AI_AUTH_FAILED'
      : isRate
        ? 'AI_RATE_LIMITED'
        : isTimeout
          ? 'AI_TIMEOUT'
          : 'AI_PROVIDER_ERROR';
    return buildProviderFailureFallback(input, reason, aiConfig.provider, aiConfig.model, errorCode);
  }

  return {
    status: 'UNAVAILABLE',
    errorCode: 'AI_NOT_CONFIGURED',
    disclaimer: MANDATORY_AI_DISCLAIMER,
    unavailableReason: 'AI explanation is unavailable.',
  };
}
