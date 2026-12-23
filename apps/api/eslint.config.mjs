import { baseConfig } from '@hey/config/eslint/base';

export default [
  // Plain-JS Jest config and setup files sit outside the TypeScript project.
  { ignores: ['test/**/*.js'] },
  ...baseConfig({ tsconfigRootDir: import.meta.dirname }),
  {
    files: ['**/*.spec.ts', 'test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
    },
  },
];
