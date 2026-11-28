/**
 * 实时更新流（SSE）
 *
 * 挂载于 `/api/stream`：
 *   连接建立后先推送一条 `snapshot` 事件（最近的版本变化），
 *   之后每 10 秒轮询 KV 事件流，把新增变化作为 `update` 事件推送，
 *   期间每 15 秒发一次注释行保活。
 *
 * 推送节奏受控：单次连接最长 90 秒，随后发送 `bye` 主动断开，
 * 由 EventSource 自动重连。这样既接近实时，又不会长期占用 Worker 实例，
 * 也让每条连接产生的 KV 读请求可控。
 *
 * `?once=1` 只返回快照后立即结束，供脚本与测试使用。
 *
 * 前端已从 SSE 订阅迁移为 `?once=1` 轮询：快照内容只随 cron 目录同步变化
 * （约 15 分钟一轮），SSE 的 90 秒长连接只会让每个可见标签页每小时产生
 * 约 40 次 Worker 请求（免费版每日请求额度的主要消耗者之一）。
 * `?once=1` 带 60 秒边缘缓存后，绝大多数轮询由 Workers Cache 直接返回，
 * 不执行 Worker、不读 KV、不计入每日请求额度。
 */
import { Hono } from 'hono';
import type { Env } from '../types';
import { readUpdateStream, updateEventKey } from '../updateStream';

const stream = new Hono<{ Bindings: Env }>();

/** 轮询事件流的间隔：目录同步每 10 分钟一次，10 秒轮询已足够及时，也能把每条连接的 KV 读请求减半 */
const POLL_INTERVAL_MS = 10000;
/** 保活注释间隔 */
const HEARTBEAT_MS = 15000;
/** 单次连接最长时长，到时主动断开并由客户端重连 */
const MAX_DURATION_MS = 90000;
/** 客户端断线后的重连等待 */
const CLIENT_RETRY_MS = 15000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

stream.get('/', async (c) => {
  const once = c.req.query('once') === '1';
  const initial = await readUpdateStream(c.env);
  const encoder = new TextEncoder();
  const state = { cancelled: false };

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (chunk: string): boolean => {
        if (state.cancelled) return false;
        try {
          controller.enqueue(encoder.encode(chunk));
          return true;
        } catch {
          state.cancelled = true;
          return false;
        }
      };
      const send = (event: string, data: unknown): boolean =>
        write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

      write(`retry: ${CLIENT_RETRY_MS}\n\n`);
      send('snapshot', initial);
      if (once) {
        controller.close();
        return;
      }

      const seen = new Set(initial.events.map(updateEventKey));
      const startedAt = Date.now();
      let lastBeat = Date.now();
      while (!state.cancelled && Date.now() - startedAt < MAX_DURATION_MS) {
        await sleep(POLL_INTERVAL_MS);
        if (state.cancelled) break;
        const latest = await readUpdateStream(c.env);
        for (const event of latest.events) {
          const key = updateEventKey(event);
          if (seen.has(key)) continue;
          seen.add(key);
          if (!send('update', event)) break;
        }
        if (Date.now() - lastBeat >= HEARTBEAT_MS) {
          write(': ping\n\n');
          lastBeat = Date.now();
        }
      }
      send('bye', { reason: 'timeout' });
      try {
        controller.close();
      } catch {
        /* 客户端已断开时 close 会抛错，忽略即可 */
      }
    },
    cancel() {
      state.cancelled = true;
    },
  });

  c.header('Content-Type', 'text/event-stream; charset=utf-8');
  // SSE 模式不可缓存；?once=1 快照给 60 秒边缘缓存，供前端低频轮询，
  // 命中 Workers Cache 的请求不执行 Worker、不计入每日请求额度。
  c.header('Cache-Control', once
    ? 'public, max-age=60, stale-while-revalidate=300'
    : 'no-store');
  c.header('Connection', 'keep-alive');
  // 关闭反向代理缓冲，保证事件逐条送达（Nginx 系代理的通用做法）
  c.header('X-Accel-Buffering', 'no');
  return c.body(body);
});

export default stream;
