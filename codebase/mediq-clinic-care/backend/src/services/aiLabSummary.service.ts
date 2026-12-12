import { env } from '../config/env';
import { logger } from '../config/logger';
import { ILabMarker } from '../models/mongo';

export const MANDATORY_AI_DISCLAIMER =
  'This is an informational explanation, not a medical diagnosis or treatment recommendation. Please discuss your results with your doctor.';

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
      disclaimer: MANDATORY_AI_DISCLAIMER,
      unavailableReason:
        'No structured lab values or readable report text were available to summarize. Please view or download the original lab report.',
    };
  }

  const provider = env.AI_PROVIDER;
  const hasOpenAi = provider === 'openai' && Boolean(env.OPENAI_API_KEY);
  const hasGemini = provider === 'gemini' && Boolean(env.GEMINI_API_KEY);

  if (!hasOpenAi && !hasGemini) {
    return {
      status: 'UNAVAILABLE',
      disclaimer: MANDATORY_AI_DISCLAIMER,
      unavailableReason:
        'AI plain-language explanation is not configured on this server (no AI provider API key set). You can still view and download the original lab report.',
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
    })),
    excerpt: input.extractedText ? input.extractedText.slice(0, 3000) : undefined,
  };

  const systemPrompt = [
    'You are a careful healthcare communication assistant helping a patient understand their lab report in calm, plain language.',
    'Rules:',
    '1. Summarize ONLY the values and reference ranges provided. Never invent values.',
    '2. Do NOT diagnose, prescribe medication, or recommend treatment changes.',
    '3. If reference ranges are missing, clearly state that reference ranges were not provided so normal/abnormal interpretation requires a doctor.',
    '4. Respond strictly as JSON with keys: plainLanguageSummary (string), keyObservations (string[]), questionsForDoctor (string[]).',
  ].join('\n');

  try {
    if (hasOpenAi) {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: env.AI_MODEL,
          response_format: { type: 'json_object' },
          temperature: 0.2,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: JSON.stringify(deidentifiedPayload) },
          ],
        }),
      });
      if (!res.ok) throw new Error(`OpenAI API returned ${res.status}`);
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content;
      if (!raw) throw new Error('Empty response from OpenAI');
      const parsed = JSON.parse(raw) as {
        plainLanguageSummary: string;
        keyObservations?: string[];
        questionsForDoctor?: string[];
      };
      return {
        status: 'READY',
        plainLanguageSummary: parsed.plainLanguageSummary,
        keyObservations: parsed.keyObservations ?? [],
        questionsForDoctor: parsed.questionsForDoctor ?? [],
        disclaimer: MANDATORY_AI_DISCLAIMER,
        provider: 'openai',
        model: env.AI_MODEL,
        generatedAt: new Date(),
      };
    }

    if (hasGemini) {
      const model = env.AI_MODEL || 'gemini-2.0-flash';
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY!)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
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
      if (!res.ok) throw new Error(`Gemini API returned ${res.status}`);
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) throw new Error('Empty response from Gemini');
      const parsed = JSON.parse(raw) as {
        plainLanguageSummary: string;
        keyObservations?: string[];
        questionsForDoctor?: string[];
      };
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
    logger.warn({ err }, 'AI lab summary generation failed');
    return {
      status: 'FAILED',
      disclaimer: MANDATORY_AI_DISCLAIMER,
      unavailableReason:
        'AI explanation service is temporarily unreachable. Please view or download your original lab report.',
    };
  }

  return {
    status: 'UNAVAILABLE',
    disclaimer: MANDATORY_AI_DISCLAIMER,
    unavailableReason: 'AI service unavailable.',
  };
}
