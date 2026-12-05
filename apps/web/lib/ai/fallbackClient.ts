import "server-only";

export type FallbackProvider = {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
};

type ProviderPreset = {
  baseUrl: string;
  model: string;
};

const PROVIDER_PRESETS: Record<string, ProviderPreset> = {
  groq: {
    baseUrl: "https://api.groq.com/openai/v1",
    model: "openai/gpt-oss-120b"
  },
  openrouter: {
    baseUrl: "https://openrouter.ai/api/v1",
    model: "openrouter/free"
  },
  cerebras: {
    baseUrl: "https://api.cerebras.ai/v1",
    model: "llama-3.3-70b"
  },
  together: {
    baseUrl: "https://api.together.xyz/v1",
    model: "meta-llama/Llama-3.3-70B-Instruct-Turbo-Free"
  },
  mistral: {
    baseUrl: "https://api.mistral.ai/v1",
    model: "mistral-small-latest"
  },
  deepseek: {
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat"
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini"
  }
};

export type FallbackChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export function getFallbackProvider(): FallbackProvider | null {
  const name = (process.env.AI_FALLBACK_PROVIDER || "").trim().toLowerCase();
  const apiKey = (process.env.AI_FALLBACK_API_KEY || "").trim();
  if (!name || !apiKey) return null;

  const preset = PROVIDER_PRESETS[name];
  const baseUrl = (process.env.AI_FALLBACK_BASE_URL || preset?.baseUrl || "").trim().replace(/\/+$/, "");
  const model = (process.env.AI_FALLBACK_MODEL || preset?.model || "").trim();
  if (!baseUrl || !model) return null;

  return { name, baseUrl, apiKey, model };
}

export function hasFallbackProvider(): boolean {
  return getFallbackProvider() !== null;
}

export function isTransientAiError(error: unknown): boolean {
  const status = (error as { status?: unknown })?.status;
  if (typeof status === "number" && [429, 500, 502, 503, 504].includes(status)) {
    return true;
  }

  const message = error instanceof Error ? error.message : String(error ?? "");
  return /\b(429|500|502|503|504)\b|UNAVAILABLE|high demand|overloaded|rate.?limit|temporarily unavailable|service unavailable|try again later/i.test(
    message
  );
}

export async function generateFallbackText(options: {
  messages: FallbackChatMessage[];
  json?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}): Promise<string> {
  const provider = getFallbackProvider();
  if (!provider) {
    throw new Error(
      "No fallback AI provider is configured. Set AI_FALLBACK_PROVIDER and AI_FALLBACK_API_KEY."
    );
  }

  const body: Record<string, unknown> = {
    model: provider.model,
    messages: options.messages,
    temperature: typeof options.temperature === "number" ? options.temperature : 0.1,
    max_tokens: options.maxOutputTokens ?? 8192
  };

  if (options.json) {
    body.response_format = { type: "json_object" };
  }

  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer ${provider.apiKey}`
  };

  if (provider.name === "openrouter") {
    headers["HTTP-Referer"] = process.env.NEXT_PUBLIC_SITE_URL || "https://schoolsoftware-two.vercel.app";
    headers["X-Title"] = "NarayanaOS";
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 60_000);

  try {
    const response = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    });

    const rawText = await response.text();
    if (!response.ok) {
      throw new Error(
        `Fallback AI (${provider.name}) returned HTTP ${response.status}: ${rawText.slice(0, 300)}`
      );
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawText);
    } catch {
      throw new Error(`Fallback AI (${provider.name}) returned a non-JSON response.`);
    }

    const content = (payload as { choices?: Array<{ message?: { content?: unknown } }> })
      ?.choices?.[0]?.message?.content;

    if (typeof content === "string") return content;

    if (Array.isArray(content)) {
      return content
        .map((part) => (typeof part === "string" ? part : String((part as { text?: unknown })?.text ?? "")))
        .join("");
    }

    return "";
  } finally {
    clearTimeout(timeout);
  }
}
