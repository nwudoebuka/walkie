import reactHooks from "eslint-plugin-react-hooks";
import base from "./index.js";

const nativeAndFrameworkImports = [
  "react",
  "react-native",
  "react-native-*",
  "expo",
  "expo-*",
  "@expo/*",
  "@tanstack/*",
  "zustand",
  "zustand/*",
];

export default [
  ...base,
  {
    ignores: ["**/ios/**", "**/android/**"],
  },
  {
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
  {
    files: ["src/features/*/domain/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: nativeAndFrameworkImports, message: "domain is pure TypeScript." },
            { group: ["**/data/**", "**/presentation/**"], message: "domain must not depend on data or presentation." },
            { group: ["@core/*", "@shared/*", "@providers/*"], message: "domain must not depend on infrastructure." },
          ],
        },
      ],
    },
  },
  {
    files: ["src/features/*/presentation/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["**/data/**"], message: "presentation reaches data only through the DI container." },
            { group: ["@features/*/*"], message: "import other features only through their index.ts." },
          ],
        },
      ],
    },
  },
  {
    files: ["src/features/*/data/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["**/presentation/**"], message: "data must not depend on presentation." },
            { group: ["@features/*/*"], message: "import other features only through their index.ts." },
          ],
        },
      ],
    },
  },
  {
    files: ["src/core/**/*.{ts,tsx}", "src/shared/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@features/*", "@features/*/*"], message: "core and shared know nothing about features." }] },
      ],
    },
  },
  {
    files: ["app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@features/*/*"], message: "routes render screens from a feature's index.ts." }] },
      ],
    },
  },
];
