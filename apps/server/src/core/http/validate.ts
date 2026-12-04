import type { z } from "zod";
import { ValidationFailed } from "@core/errors";

export function parseInput<T>(schema: z.ZodType<T>, value: unknown, part: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    throw new ValidationFailed(`Invalid request ${part}`, issues);
  }
  return result.data;
}
