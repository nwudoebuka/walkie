import { createToken } from "@core/di/container";
import type { AuthRepository } from "../domain/auth-repository";

export const authRepositoryToken = createToken<AuthRepository>("AuthRepository");
