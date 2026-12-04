import base from "@walkie/eslint-config";
import tseslint from "typescript-eslint";

const infrastructurePackages = ["fastify", "@fastify/*", "ioredis", "bullmq", "jose", "pino", "ws", "node:*"];

const crossModuleDeepImport = {
  regex: "^@modules/[^/]+/.+",
  message: "Use another module only through its index.ts.",
};

const restrict = (group, message) => ({
  "no-restricted-imports": ["error", { patterns: [crossModuleDeepImport, ...(group.length > 0 ? [{ group, message }] : [])] }],
});

export default tseslint.config(
  ...base,
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
    },
  },
  {
    files: ["src/modules/*/transport/**/*.ts", "src/modules/*/infrastructure/**/*.ts"],
    rules: restrict([], ""),
  },
  {
    files: ["src/modules/*/domain/**/*.ts"],
    rules: restrict(
      [
        ...infrastructurePackages,
        "zod",
        "@walkie/protocol",
        "@core/*",
        "@modules/*",
        "../application/*",
        "../ports/*",
        "../infrastructure/*",
        "../transport/*",
      ],
      "domain is pure: no frameworks, I/O, protocol or other layers.",
    ),
  },
  {
    files: ["src/modules/*/application/**/*.ts"],
    rules: restrict(
      [
        ...infrastructurePackages,
        "@walkie/protocol",
        "@modules/*",
        "@core/*",
        "!@core/errors",
        "../infrastructure/*",
        "../transport/*",
      ],
      "application depends only on domain, ports and core/errors.",
    ),
  },
  {
    files: ["src/modules/*/ports/**/*.ts"],
    rules: restrict(
      [
        ...infrastructurePackages,
        "@walkie/protocol",
        "@modules/*",
        "../application/*",
        "../infrastructure/*",
        "../transport/*",
      ],
      "ports are interfaces over domain types only.",
    ),
  },
);
