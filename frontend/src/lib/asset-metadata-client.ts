'use client';



const ASSET_METADATA_MODEL = 'gpt-5.4-mini';

export interface AssetMetadataSuggestion {
  name: string;
  tags: string[];
  note: string;
}

export interface GenerateAssetMetadataInput {
  apiKey: string;
  protocol?: 'openai' | 'google';
  model?: string;
  baseUrl?: string;
  imageDataUrl: string;
  currentName: string;
  currentTags: string[];
  currentNote: string;
}

/**
 * 从 OpenAI Responses 或 Google Gemini 非流式响应体中提取纯文本输出。
 * @param data 上游代理返回的 JSON 响应对象。
 * @returns 合并后的文本内容。
 */
function extractOutputText(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const record = data as {
    output_text?: unknown;
    output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  };
  if (typeof record.output_text === 'string') return record.output_text;
  const openAiText = (record.output || [])
    .flatMap(item => item.content || [])
    .filter(part => part.type === 'output_text' && typeof part.text === 'string')
    .map(part => part.text)
    .join('');
  if (openAiText) return openAiText;
  return (record.candidates || [])
    .flatMap(candidate => candidate.content?.parts || [])
    .filter(part => !part.thought && typeof part.text === 'string')
    .map(part => part.text || '')
    .join('');
}

function parseSuggestion(text: string): AssetMetadataSuggestion {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const parsed = JSON.parse(cleaned) as Partial<AssetMetadataSuggestion>;
  const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
  const note = typeof parsed.note === 'string' ? parsed.note.trim() : '';
  const tags = Array.isArray(parsed.tags)
    ? parsed.tags.map(tag => String(tag).trim()).filter(Boolean).slice(0, 8)
    : [];

  if (!name || tags.length === 0 || !note) {
    throw new Error('模型返回的标题、标签或备注不完整');
  }

  return { name, tags: Array.from(new Set(tags)), note };
}

/**
 * 调用文本多模态模型为素材库图片生成中文标题、标签与备注建议（兼容 OpenAI 与 Google 协议）。
 * @param input 模型配置与待分析图片信息。
 * @returns 结构化的素材元数据建议。
 */
export async function generateAssetMetadata(input: GenerateAssetMetadataInput): Promise<AssetMetadataSuggestion> {
  const promptText = [
    '请观察这张图片，为个人素材库生成一组中文元数据。',
    '只输出 JSON，不要 Markdown，不要解释。',
    'JSON 结构必须是 {"name":"短标题","tags":["标签1","标签2"],"note":"图片内容和用途描述"}。',
    '标题 6 到 24 个中文字符；标签 3 到 8 个，短词；备注 1 到 3 句。',
    '',
    `当前标题：${input.currentName || '(空)'}`,
    `当前标签：${input.currentTags.join('、') || '(空)'}`,
    `当前备注：${input.currentNote || '(空)'}`,
  ].join('\n');

  const protocol = input.protocol === 'google' ? 'google' : 'openai';
  let requestBody: Record<string, unknown>;
  if (protocol === 'google') {
    const dataUrlMatch = input.imageDataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!dataUrlMatch) {
      throw new Error('图片数据格式不支持 Google 模型解析');
    }
    requestBody = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: promptText },
            { inlineData: { mimeType: dataUrlMatch[1], data: dataUrlMatch[2] } },
          ],
        },
      ],
    };
  } else {
    requestBody = {
      model: input.model || ASSET_METADATA_MODEL,
      reasoning: { effort: 'low' as const },
      input: [
        {
          role: 'user',
          content: [
            { type: 'input_text', text: promptText },
            { type: 'input_image', image_url: input.imageDataUrl },
          ],
        },
      ],
    };
  }

  const baseUrl = input.baseUrl || (protocol === 'google' ? 'https://generativelanguage.googleapis.com' : 'https://api.openai.com');
  const response = await fetch('/api/flyreq/proxy/text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      protocol,
      baseUrl,
      apiKey: input.apiKey,
      model: input.model || ASSET_METADATA_MODEL,
      stream: false,
      requestBody,
    }),
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const data = await response.json();
      message = data?.error?.message || data?.message || message;
    } catch {
      // ignore
    }
    throw new Error(message);
  }

  const text = extractOutputText(await response.json());
  if (!text.trim()) throw new Error('模型没有返回素材信息');
  return parseSuggestion(text);
}
