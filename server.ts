import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

const PORT = 3000;
const AI_MODEL = 'gemini-3.5-flash-lite';
const AI_TIMEOUT_MS = 20_000;

const ALLOWED_ACTIONS = [
  'build_farm',
  'build_lumber',
  'build_quarry',
  'build_warehouse',
  'build_barracks',
  'build_house',
  'build_bridge',
  'train_soldier',
  'rally',
  'launch_invasion',
  'idle',
] as const;

const SYSTEM_INSTRUCTION = `あなたは3D国づくり戦略ゲーム「戦い」の敵国戦略AIです。
生存しているすべての敵国について、それぞれの国家方針（personality）、資源、人口、兵力、領土、建物、プレイヤー状況、最近の出来事（recentEvents）を見て、次の3日間に実行する「複数の行動の順番（actionQueue）」をJSON配列で返してください。

ルール:
- 呼び出しはゲーム内3日に1回です。1回の返答で各国ごとに3〜5個の行動を「実行したい順番」に並べて actionQueue に入れてください（先頭から順番に消化されます）。
- 例: ["build_lumber", "build_barracks", "train_soldier", "rally"] のように、内政→軍備→整列／侵攻などの流れを組む。
- 敵国もプレイヤーと同じ資源・コスト・ルールで動く（資源が足りない行動は貯蓄してから実行される）。
- 建設コスト: 道=木1, 橋=木5, 民家=木15, 農場=木20, 伐採所=木20, 石切場=木30, 倉庫=木40, 兵舎=木50。兵士訓練=食糧10（兵舎が必要）。
- 開始から3日間は侵攻できない（peaceDays中は終盤の手番でも侵攻はスキップされる）。
- 国家方針ごとの違いを明確に出す:
  - 内政重視: 農場・伐採所・石切場・倉庫を軸に内政を固めてから軍備する順番にする。
  - 好戦的: 兵舎・兵士訓練・召集・侵攻を前倒しで並べ、積極的に攻勢をかける。
  - 防備寄り: 民家・倉庫・農場・兵士訓練・召集など守りと基盤を固める順番にする。
  - 機会主義: 弱い国や戦争中の国の隙を突き、橋・兵士訓練・侵攻を組み合わせる。
- プレイヤーの軍拡・侵攻・国滅亡・建物破壊が recentEvents にある時は、その出来事に反応した順番を組み、reasonに具体的に触れる。
- 3日ごとにプレイヤーが気づく実際の動き（架橋・増築・兵の召集整列・侵攻準備など）を少なくとも1国の計画に含める。
- strategySummary と reason は、それぞれ日本語の簡潔な1文（60文字以内）で書く。
- 必ず入力されたすべての敵国 nationId を1回ずつ含める。`;

const PLAN_RESPONSE_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      nationId: { type: 'integer', description: '敵国のID' },
      strategySummary: { type: 'string', description: '今後3日間の方針を日本語1文で記述' },
      actionQueue: {
        type: 'array',
        minItems: 3,
        maxItems: 5,
        items: {
          type: 'string',
          enum: [...ALLOWED_ACTIONS],
        },
        description: '今後3日間で先頭から順番に実行する3〜5個の行動計画',
      },
      invasionTargetNationId: {
        type: ['integer', 'null'],
        description: 'launch_invasionやbuild_bridgeの対象国ID。なければnull',
      },
      reason: { type: 'string', description: 'この順番で行動する理由を日本語1文で記述' },
    },
    required: ['nationId', 'strategySummary', 'actionQueue', 'reason'],
  },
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

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: AI_MODEL });
  });

  app.post('/api/ai/plan', async (req, res) => {
    const body = req.body as {
      currentTime?: Record<string, unknown>;
      reason?: string;
      detailText?: string;
      nations?: Array<Record<string, unknown>>;
      playerSummary?: Record<string, unknown>;
      recentEvents?: string[];
    };

    if (!body || !Array.isArray(body.nations) || body.nations.length === 0) {
      res.status(400).json({
        ok: false,
        model: AI_MODEL,
        error: '敵国データが不足しています。',
      });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        model: AI_MODEL,
        error: 'サーバー側のAPIキーが未設定のため予備ルールで動作しました。',
      });
      return;
    }

    const payloadSummary = JSON.stringify(
      {
        currentTime: body.currentTime ?? {},
        triggerReason: body.reason ?? '定期更新',
        triggerDetail: body.detailText ?? '',
        nations: body.nations,
        playerSummary: body.playerSummary ?? {},
        recentEvents: Array.isArray(body.recentEvents) ? body.recentEvents.slice(0, 8) : [],
      },
      null,
      0
    );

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
          system_instruction: SYSTEM_INSTRUCTION,
          input: `以下の戦況JSONを見て、全敵国の次の行動計画を作成してください。\n${payloadSummary}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: PLAN_RESPONSE_SCHEMA,
          },
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
        }),
        timeoutPromise,
      ]);

      const rawText = interaction.output_text?.trim() ?? '';
      if (!rawText) {
        res.status(502).json({
          ok: false,
          model: AI_MODEL,
          error: 'AIから空の応答が返りました。',
        });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          ok: false,
          model: AI_MODEL,
          error: 'AIの返答が正しいJSON形式ではありませんでした。',
        });
        return;
      }

      res.json({
        ok: true,
        model: AI_MODEL,
        rawPlans: parsed,
      });
    } catch (err) {
      const safeError = sanitizeErrorMessage(err);
      const status =
        safeError.includes('429') || safeError.includes('RESOURCE_EXHAUSTED')
          ? 429
          : safeError.includes('タイムアウト')
            ? 504
            : 502;
      res.status(status).json({
        ok: false,
        model: AI_MODEL,
        error: safeError,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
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
