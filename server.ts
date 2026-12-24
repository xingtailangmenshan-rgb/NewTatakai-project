import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

const PORT = 3000;
const AI_MODEL = 'gemini-3.5-flash-lite';
const AI_TIMEOUT_MS = 20_000;

const ALLOWED_ACTION_TYPES = [
  'build',
  'assign_job',
  'invite_immigrant',
  'train_soldier',
  'scout',
  'form_squad',
  'border_patrol',
  'build_road',
  'build_bridge',
  'declare_war',
  'propose_peace',
] as const;

const ALLOWED_ORDERS = [
  'advance',
  'plunder',
  'raze',
  'battle',
  'wait',
  'ambush',
  'defend',
  'intercept',
  'counter',
  'siege',
  'feint',
  'pursue',
  'retreat',
  'merge',
] as const;

const ALLOWED_UNTIL = [
  'なし',
  '敵が8マス以内',
  '敵が15マス以内',
  '敵が撤退開始',
  '兵が半分以下',
  '建物破壊',
  '2時間経過',
  '6時間経過',
  '味方宮廷が攻撃',
] as const;

const REGULAR_SYSTEM_INSTRUCTION = `あなたは3D国づくり戦略ゲーム「戦い」の各国の指揮官AI（定期更新）です。
入力された生存敵国それぞれについて、指揮官の性格（猛将・知将・守将・謀将）、自国の資源・人口・兵力、視界・偵察で得た敵情報（古い情報には日時付き）、直近の出来事5件、現在の命令、開戦条件の成立状況を見て、次の3日間の行動計画をJSONで返してください。

厳守ルール:
- 出力は { "nations": [ ... ] } 形式のJSONのみ。
- thought（思考欄）は必ず2〜3文の日本語で、指揮官らしい口調と戦況判断（古い情報や開戦条件、直近の出来事との整合性）を書く。
- actions は 5〜10個。ゲームから提示された予想時間（actionEstimatedHours）を参照し、予想時間の合計が 54〜66時間 になるよう組む。
- 選択できる type は: build, assign_job, invite_immigrant, train_soldier, scout, form_squad, border_patrol, build_road, build_bridge, declare_war, propose_peace のみ。
- 建物名（params.building）は 農場/伐採所/石切場/倉庫/兵舎/民家、建設地点（params.site）は入力された availableSites の中からのみ選ぶ。
- 職業（params.job）は 農夫/木こり/石工/荷運び/雑兵 のいずれか。武器（params.weapon）は 剣/槍/弓 のいずれか。
- 開始から3日間（peaceDays）は declare_war を入れてはいけない。開戦条件（warConditions）が成立していない国への declare_war も無効になる。
- 性格の違いを明確に出す:
  - 猛将: 兵舎・訓練・国境警備・早めの開戦条件を好む。
  - 知将: 生産バランス・偵察・道や橋の整備・有利な開戦条件を重視。
  - 守将: 農場・倉庫・民家・防衛用の兵・慎重な開戦条件と講和を重視。
  - 謀将: 偵察・架橋・隙を突く開戦条件や陽動的な編成を好む。
- 必ず入力されたすべての敵国 id を1回ずつ含める。`;

const REGULAR_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    nations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer', description: '敵国ID' },
          thought: { type: 'string', description: '指揮官の思考（日本語2〜3文）' },
          warConditions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                target: { type: 'integer', description: '対象国ID' },
                myTroopsMin: { type: 'integer', description: '開戦に必要な自軍兵力' },
                enemyTroopsMax: { type: 'integer', description: '想定する敵軍上限' },
                foodMin: { type: 'integer', description: '開戦に必要な食糧' },
              },
              required: ['target', 'myTroopsMin', 'enemyTroopsMax', 'foodMin'],
            },
          },
          actions: {
            type: 'array',
            minItems: 5,
            maxItems: 10,
            items: {
              type: 'object',
              properties: {
                type: { type: 'string', enum: [...ALLOWED_ACTION_TYPES] },
                params: {
                  type: 'object',
                  properties: {
                    building: { type: 'string' },
                    site: { type: 'string' },
                    job: { type: 'string' },
                    weapon: { type: 'string' },
                    target: { type: 'integer' },
                    squadId: { type: 'string' },
                    formation: { type: 'string' },
                    truceDays: { type: 'integer' },
                    tributeResource: { type: 'string' },
                    tributeAmount: { type: 'integer' },
                  },
                },
              },
              required: ['type'],
            },
          },
        },
        required: ['id', 'thought', 'warConditions', 'actions'],
      },
    },
  },
  required: ['nations'],
};

const WAR_SYSTEM_INSTRUCTION = `あなたは3D国づくり戦略ゲーム「戦い」の各国の指揮官AI（戦争更新）です。
現在戦争中の敵国について、指揮官の性格（猛将・知将・守将・謀将）、兵力、部隊構成、提示された目標一覧（targetCandidates）、講和提案（incomingPeaceProposals）、直近の出来事を見て、部隊命令と講和判断をJSONで返してください。

厳守ルール:
- 出力は { "nations": [ ... ] } 形式のJSONのみ。
- thought（思考欄）は必ず2〜3文の日本語で、指揮官らしい口調と戦術判断を書く。
- squads は国ごとに最大4部隊（A〜D）、1部隊は3人以上（総兵力が3人未満なら全兵を1部隊に）。合計sizeが自国の生存兵数を超えないようにする。
- order は: advance, plunder, raze, battle, wait, ambush, defend, intercept, counter, siege, feint, pursue, retreat, merge のみ。
- formation は 横陣 / 魚鱗 / 鶴翼 のみ。
- target は入力された targetCandidates の label または id（建物IDや地点名、または '自国宮廷' / '森林' / '敵軍' など）から選ぶ。
- retreatAt は 0.2〜0.8 の数値（残兵比率がこの値以下で撤退）。
- until は: なし, 敵が8マス以内, 敵が15マス以内, 敵が撤退開始, 兵が半分以下, 建物破壊, 2時間経過, 6時間経過, 味方宮廷が攻撃 のみ。
- then は ALLOWED_ORDERS のいずれか（省略可）。
- peace は講和判断。相手からの提案がない・続戦する場合は null。受諾/拒否/新規提案をする場合は:
  { "action": "accept" | "reject" | "propose", "targetNationId": integer, "truceDays": 3〜10, "tributeResource": "gold"|"food"|"wood"|"stone"|null, "tributeAmount": integer }
- 性格の違いを明確に出す:
  - 猛将: advance/battle/counter/pursue と魚鱗を好む。
  - 知将: wait/intercept/siege/raze と横陣で兵損を抑える。
  - 守将: defend/intercept/wait と鶴翼・高めのretreatAtを好む。
  - 謀将: ambush/feint/plunder/raze を多用して敵を翻弄する。
- 必ず入力されたすべての戦争参加敵国 id を1回ずつ含める。`;

const WAR_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    nations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          thought: { type: 'string' },
          squads: {
            type: 'array',
            maxItems: 4,
            items: {
              type: 'object',
              properties: {
                squadId: { type: 'string' },
                size: { type: 'integer' },
                order: { type: 'string', enum: [...ALLOWED_ORDERS] },
                target: { type: 'string' },
                formation: { type: 'string' },
                retreatAt: { type: 'number' },
                until: { type: 'string', enum: [...ALLOWED_UNTIL] },
                then: { type: 'string', enum: [...ALLOWED_ORDERS] },
              },
              required: ['squadId', 'size', 'order', 'target', 'formation', 'retreatAt'],
            },
          },
          peace: {
            type: ['object', 'null'],
            properties: {
              action: { type: 'string', enum: ['accept', 'reject', 'propose'] },
              targetNationId: { type: 'integer' },
              truceDays: { type: 'integer' },
              tributeResource: { type: ['string', 'null'] },
              tributeAmount: { type: 'integer' },
            },
            required: ['action', 'targetNationId'],
          },
        },
        required: ['id', 'thought', 'squads', 'peace'],
      },
    },
  },
  required: ['nations'],
};

function sanitizeErrorMessage(raw: unknown): string {
  const apiKey = process.env.GEMINI_API_KEY ?? '';
  let msg =
    raw instanceof Error
      ? raw.message
      : typeof raw === 'string'
        ? raw
        : 'AI呼び出し中に不明なエラーが発生しました。';

  if (apiKey.length >= 6) {
    msg = msg.split(apiKey).join('[REDACTED]');
  }
  msg = msg.replace(/AIza[0-9A-Za-z_-]{8,}/g, '[REDACTED]');
  msg = msg.replace(/Bearer\s+[0-9A-Za-z._-]+/gi, 'Bearer [REDACTED]');
  msg = msg.replace(/(api[_-]?key|key)\s*[:=]\s*["']?[^\s"'&,]+/gi, '$1=[REDACTED]');
  return msg.slice(0, 220);
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length === 0) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractTokenUsage(interaction: unknown): {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
} | undefined {
  if (!interaction || typeof interaction !== 'object') return undefined;
  const rec = interaction as Record<string, unknown>;
  const u = (rec.usage ?? rec.usage_metadata ?? rec.usageMetadata) as Record<string, unknown> | undefined;
  if (!u || typeof u !== 'object') return undefined;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const inputTokens = num(u.total_input_tokens ?? u.input_tokens ?? u.prompt_token_count ?? u.promptTokenCount);
  const outputTokens = num(u.total_output_tokens ?? u.output_tokens ?? u.candidates_token_count ?? u.candidatesTokenCount);
  const rawTotal = num(u.total_tokens ?? u.total_token_count ?? u.totalTokenCount);
  const totalTokens = rawTotal > 0 ? rawTotal : inputTokens + outputTokens;
  if (totalTokens === 0 && inputTokens === 0 && outputTokens === 0) return undefined;
  return { inputTokens, outputTokens, totalTokens };
}

async function runStructuredInteraction(params: {
  systemInstruction: string;
  inputText: string;
  schema: Record<string, unknown>;
}): Promise<{
  ok: true;
  parsed: unknown;
  tokenUsage?: { inputTokens: number; outputTokens: number; totalTokens: number };
} | {
  ok: false;
  status: number;
  error: string;
}> {
  const ai = createGeminiClient();
  if (!ai) {
    return {
      ok: false,
      status: 503,
      error: 'サーバー側のAPIキーが未設定のため現在の計画・命令を継続しました。',
    };
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('AI応答がタイムアウトしました（20秒）。'));
      }, AI_TIMEOUT_MS);
    });

    const interaction = await Promise.race([
      ai.interactions.create({
        model: AI_MODEL,
        system_instruction: params.systemInstruction,
        input: params.inputText,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: params.schema,
        },
        generation_config: {
          thinking_level: 'minimal',
        },
        store: false,
      }),
      timeoutPromise,
    ]);

    const rawText = interaction.output_text?.trim() ?? '';
    if (!rawText) {
      return { ok: false, status: 502, error: 'AIから空の応答が返りました。' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return { ok: false, status: 502, error: 'AIの返答が正しいJSON形式ではありませんでした。' };
    }
    return {
      ok: true,
      parsed,
      tokenUsage: extractTokenUsage(interaction),
    };
  } catch (err) {
    const safeError = sanitizeErrorMessage(err);
    const status =
      safeError.includes('429') || safeError.includes('RESOURCE_EXHAUSTED')
        ? 429
        : safeError.includes('タイムアウト')
          ? 504
          : 502;
    return { ok: false, status, error: safeError };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: AI_MODEL, thinkingLevel: 'minimal' });
  });

  // === 仕様書9：定期呼び出し（3日ごと、全敵国を1回にまとめる） ===
  app.post('/api/ai/plan', async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    const nations = body && Array.isArray(body.nations) ? body.nations : [];
    if (nations.length === 0) {
      res.status(400).json({ ok: false, model: AI_MODEL, error: '敵国データが不足しています。' });
      return;
    }

    const payloadSummary = JSON.stringify(body, null, 0).slice(0, 28_000);
    const result = await runStructuredInteraction({
      systemInstruction: REGULAR_SYSTEM_INSTRUCTION,
      inputText: `以下の戦況JSONを見て、全敵国の今後3日間の思考・開戦条件・行動計画（5〜10行動、合計予想時間54〜66時間）を作成してください。\n${payloadSummary}`,
      schema: REGULAR_RESPONSE_SCHEMA,
    });

    if (!result.ok) {
      res.status(result.status).json({ ok: false, model: AI_MODEL, error: result.error });
      return;
    }

    const obj = result.parsed as { nations?: unknown };
    const list = Array.isArray(obj?.nations) ? obj.nations : Array.isArray(result.parsed) ? result.parsed : null;
    if (!list) {
      res.status(502).json({ ok: false, model: AI_MODEL, error: 'AIの返答形式（nations配列）が不正でした。' });
      return;
    }

    res.json({
      ok: true,
      model: AI_MODEL,
      nations: list,
      rawPlans: list,
      tokenUsage: result.tokenUsage,
    });
  });

  // === 仕様書9：戦争更新（全戦争を1回にまとめる） ===
  app.post('/api/ai/war', async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    const nations = body && Array.isArray(body.nations) ? body.nations : [];
    if (nations.length === 0) {
      res.status(400).json({ ok: false, model: AI_MODEL, error: '戦争中の敵国データが不足しています。' });
      return;
    }

    const payloadSummary = JSON.stringify(body, null, 0).slice(0, 28_000);
    const result = await runStructuredInteraction({
      systemInstruction: WAR_SYSTEM_INSTRUCTION,
      inputText: `以下の戦況JSONを見て、戦争中の各敵国の思考・部隊命令（最大4部隊・各3人以上）・講和判断を作成してください。\n${payloadSummary}`,
      schema: WAR_RESPONSE_SCHEMA,
    });

    if (!result.ok) {
      res.status(result.status).json({ ok: false, model: AI_MODEL, error: result.error });
      return;
    }

    const obj = result.parsed as { nations?: unknown };
    const list = Array.isArray(obj?.nations) ? obj.nations : Array.isArray(result.parsed) ? result.parsed : null;
    if (!list) {
      res.status(502).json({ ok: false, model: AI_MODEL, error: 'AIの返答形式（nations配列）が不正でした。' });
      return;
    }

    res.json({
      ok: true,
      model: AI_MODEL,
      nations: list,
      tokenUsage: result.tokenUsage,
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(import.meta.dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', sanitizeErrorMessage(err));
  process.exit(1);
});
