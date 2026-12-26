// The models the try-it picker offers. public/js/app.js lists the same ids and
// names (test/course.test.ts checks that they match).
export interface Model {
  id: string;
  name: string;
  workersAi: string;
  params: Record<string, unknown>;
}

export const MODELS: readonly Model[] = [
  {
    // First, so it is the default: about 4 seconds an answer, against up to 27 for GLM.
    id: "gpt-oss-20b",
    name: "GPT-OSS-20B",
    workersAi: "@cf/openai/gpt-oss-20b",
    params: { reasoning_effort: "low" },
  },
  {
    id: "glm-4.7-flash",
    name: "GLM-4.7-Flash",
    workersAi: "@cf/zai-org/glm-4.7-flash",
    // Answer directly: hidden reasoning would spend the completion cap.
    params: { chat_template_kwargs: { enable_thinking: false } },
  },
];

/** The model for a requested id: the first one when omitted, null when unknown. */
export function resolveModel(id: unknown): Model | null {
  if (id === undefined || id === null || id === "") return MODELS[0]!;
  return MODELS.find((model) => model.id === id) ?? null;
}
