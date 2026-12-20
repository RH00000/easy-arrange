import tseslint from "typescript-eslint";

export default [
  {
    ignores: [
      "**/dist/**",
      "apps/web/public/font/**",
      "apps/web/public/soundfont/**",
    ],
  },
  ...tseslint.configs.recommended,
];
