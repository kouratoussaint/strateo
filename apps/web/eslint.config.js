import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'coverage'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.strict],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Recette de sécurité (ADR-0052) : aucun code construit à partir de texte, aucun HTML brut. Les données externes
      // (exports, PDF, YouTube) sont toujours affichées comme du texte.
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-restricted-syntax': [
        'error',
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'HTML brut interdit : afficher du texte (ADR-0052).' },
        { selector: "AssignmentExpression > MemberExpression.left[property.name=/^(innerHTML|outerHTML)$/]", message: 'HTML brut interdit (ADR-0052).' },
        { selector: "CallExpression[callee.property.name='insertAdjacentHTML']", message: 'HTML brut interdit (ADR-0052).' },
        { selector: "CallExpression[callee.object.name='document'][callee.property.name='write']", message: 'document.write interdit (ADR-0052).' },
      ],
    },
  },
);
