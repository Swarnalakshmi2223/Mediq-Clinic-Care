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
  return JSON.parse(cleaned);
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
    '1. Summarize ONLY the lab values and reference ranges provided, comparing each result against its reference range.',
    '2. Explicitly note that this summary is AI-generated informational guidance.',
    '3. Do NOT make medical diagnoses, prescribe medication, or recommend changing medicines or treatment.',
    '4. If reference ranges are missing, clearly state that normal/abnormal interpretation requires a doctor.',
    '5. Respond strictly as JSON with keys: plainLanguageSummary (string), keyObservations (string[]), questionsForDoctor (string[]).',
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
    return {
      status: 'FAILED',
      errorCode: isAuth ? 'AI_AUTH_FAILED' : isRate ? 'AI_RATE_LIMITED' : isTimeout ? 'AI_TIMEOUT' : 'AI_PROVIDER_ERROR',
      provider: aiConfig.provider,
      model: aiConfig.model,
      disclaimer: MANDATORY_AI_DISCLAIMER,
      unavailableReason: reason,
    };
  }

  return {
    status: 'UNAVAILABLE',
    errorCode: 'AI_NOT_CONFIGURED',
    disclaimer: MANDATORY_AI_DISCLAIMER,
    unavailableReason: 'AI explanation is unavailable.',
  };
}
