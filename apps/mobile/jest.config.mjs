/** @type {import('jest').Config} */
export default {
  preset: "jest-expo",
  testMatch: ["<rootDir>/src/**/*.test.ts?(x)"],
  moduleNameMapper: {
    "^@features/(.*)$": "<rootDir>/src/features/$1",
    "^@core/(.*)$": "<rootDir>/src/core/$1",
    "^@shared/(.*)$": "<rootDir>/src/shared/$1",
    "^@providers/(.*)$": "<rootDir>/src/providers/$1",
  },
  clearMocks: true,
};
