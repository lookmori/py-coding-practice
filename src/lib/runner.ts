import { z } from "zod";

const runnerResultSchema = z.object({
  stdout: z.string().max(8_000),
  stderr: z.string().max(8_000),
  timedOut: z.boolean(),
  passed: z.number().int().min(0),
  total: z.number().int().min(0),
  results: z.array(z.object({ passed: z.boolean(), message: z.string().max(500) })).max(50),
});

export type RunnerResult = z.infer<typeof runnerResultSchema>;

export async function runIsolatedPython(code: string, tests: Array<{ input: string; expected: string; visible: boolean }>) {
  const url = process.env.CODE_RUNNER_URL;
  const token = process.env.CODE_RUNNER_TOKEN;
  if (!url || !token) return { configured: false as const };
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ language: "python", source: code, tests, limits: { timeoutMs: 3_000, memoryMb: 128, network: false, filesystem: "ephemeral" } }),
  });
  if (!response.ok) throw new Error(`Runner returned HTTP ${response.status}.`);
  const payload = await response.json();
  return { configured: true as const, result: runnerResultSchema.parse(payload) };
}
