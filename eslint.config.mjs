import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default [
  {
    // Build output, generated code (Prisma client, API types) and coverage reports.
    ignores: [
      'dist',
      'coverage',
      'generated',
      'src/generated',
      'vitest.config.mts',
      'prisma.config.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project: ['./tsconfig.main.json', './src/__test__/tsconfig.json'],
      },
    },
    rules: {
      'no-console': 'off',
    },
  },
  {
    // The Passenger entry point loads the compiled CommonJS server.
    files: ['app.js'],
    languageOptions: { sourceType: 'commonjs' },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  prettier,
];
