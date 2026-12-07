import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  // Keep the starter on the flat config export that actually runs under the pinned ESLint/Next toolchain.
  ...nextCoreWebVitals,
  {
    // react-hooks/set-state-in-effect: قانون React Compiler قدیمی‌هاست؛ در این
    // کدبیس الگوی رایج «سینک اولیه از localStorage/DOM در mount» عمدی است
    // (از ThemeToggle تا AdminRealtimeProvider و CacheGuard). تا زمان بازنویسی
    // کامل این اجزا با useSyncExternalStore، قانون غیرفعال می‌ماند تا خروجی
    // lint فقط خطای واقعی نشان دهد.
    files: ["**/*.tsx", "**/*.ts"],
    rules: {
      "react-hooks/set-state-in-effect": "off",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);
