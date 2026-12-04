import { createToken } from "@core/di/container";
import type { CatchUpRepository } from "../domain/catch-up";

export const catchUpRepositoryToken = createToken<CatchUpRepository>("CatchUpRepository");
