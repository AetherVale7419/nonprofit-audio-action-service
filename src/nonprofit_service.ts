import OpenAI from "openai";
import { z } from "zod";

declare global {
  interface ImportMeta {
    main: boolean;
  }
}

const requestSchema = z.object({
  donor_name: z.string().min(1),
  audio_key: z.string().min(1),
  transcript: z.string().min(1),
  campaign: z.string().min(1)
});

export type NonprofitRequest = z.infer<typeof requestSchema>;
export type Action = "receipt" | "volunteer_reminder" | "campaign_report";

export function chooseAction(transcript: string): Action {
  const text = transcript.toLowerCase();
  if (text.includes("donat") || text.includes("gift") || text.includes("receipt")) return "receipt";
  if (text.includes("volunteer") || text.includes("shift") || text.includes("remind")) return "volunteer_reminder";
  return "campaign_report";
}

type Envelope<T> = { ok: boolean; data?: T; error?: { code?: string; message?: string }; metadata?: unknown };

async function infraiRequest<T>(url: string, init: RequestInit, attempt = 0): Promise<Envelope<T>> {
  const response = await fetch(url, init);
  const envelope = await response.json() as Envelope<T>;
  if (response.status === 429 && attempt < 3) {
    const retryAfter = Number(response.headers.get("retry-after") ?? "1");
    await new Promise((resolve) => setTimeout(resolve, Math.max(1, retryAfter) * 2 ** attempt * 1000));
    return infraiRequest<T>(url, init, attempt + 1);
  }
  if (!envelope.ok) throw new Error(envelope.error?.message ?? envelope.error?.code ?? "Infrai request rejected");
  if (!response.ok) throw new Error(`Infrai HTTP ${response.status}`);
  return envelope;
}

async function ensureBucket(bucket: string): Promise<void> {
  const key = process.env.INFRAI_API_KEY;
  if (!key) throw new Error("INFRAI_API_KEY is required");
  await infraiRequest("https://api.infrai.cc/v1/storage/bucket/create", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: bucket })
  });
}

export async function presignAudio(bucket: string, keyName: string): Promise<string> {
  const key = process.env.INFRAI_API_KEY;
  if (!key) throw new Error("INFRAI_API_KEY is required");
  const envelope = await infraiRequest<{ url: string }>(
    `https://api.infrai.cc/v1/storage/object/presign/${encodeURIComponent(bucket)}/${encodeURIComponent(keyName)}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ op: "put", content_type: "audio/mpeg", expires_seconds: 900, idempotency_key: keyName })
    }
  );
  return envelope.data?.url ?? "";
}

export async function decide(request: NonprofitRequest): Promise<{ action: Action; transcript: string }> {
  const parsed = requestSchema.parse(request);
  const bucket = process.env.INFRAI_AUDIO_BUCKET ?? "nonprofit-audio";
  await ensureBucket(bucket);
  await presignAudio(bucket, parsed.audio_key);
  const ai = new OpenAI({ apiKey: process.env.INFRAI_API_KEY, baseURL: "https://api.infrai.cc/v1" });
  const completion = await ai.chat.completions.create({
    model: "auto",
    messages: [{ role: "user", content: `Classify this nonprofit note as receipt, volunteer_reminder, or campaign_report: ${parsed.transcript}` }]
  });
  const responseText = completion.choices[0]?.message.content ?? parsed.transcript;
  return { action: chooseAction(responseText), transcript: parsed.transcript };
}

if (import.meta.main) {
  const input = JSON.parse(process.argv[2] ?? "{}");
  const result = await decide(input);
  console.log(JSON.stringify(result));
}
