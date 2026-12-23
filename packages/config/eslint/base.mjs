// Shared flat ESLint config for TypeScript packages and the API.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export function baseConfig({ tsconfigRootDir }) {
  return tseslint.config(
    { ignores: ['dist/**', 'coverage/**', 'node_modules/**', '**/*.config.*'] },
    js.configs.recommended,
    ...tseslint.configs.recommendedTypeChecked,
    {
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir },
      },
      rules: {
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        // Type-only imports are not enforced: NestJS DI relies on emitted decorator
        // metadata, which type-only imports silently remove.
        'no-console': ['error', { allow: ['warn', 'error'] }],
      },
    },
  );
}
