// The models the try-it picker offers. public/js/app.js lists the same ids and
// names (test/course.test.ts checks that they match).
export interface Model {
  id: string;
  name: string;
  openRouter: string;
}

export const MODELS: readonly Model[] = [
  { id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", openRouter: "deepseek/deepseek-v4.1-flash" },
  { id: "gpt-oss-20b", name: "GPT-OSS-20B", openRouter: "openai/gpt-oss-20b" },
];

/** The model for a requested id: the first one when omitted, null when unknown. */
export function resolveModel(id: unknown): Model | null {
  if (id === undefined || id === null || id === "") return MODELS[0]!;
  return MODELS.find((model) => model.id === id) ?? null;
}
