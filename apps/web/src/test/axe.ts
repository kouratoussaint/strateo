import axe from 'axe-core';

/**
 * Audit d'accessibilité automatisé (axe-core). Le contraste des couleurs n'est pas
 * calculable dans jsdom : il est vérifié séparément à partir des tokens (tokens.test.ts).
 */
export async function axeViolations(node: Element): Promise<string[]> {
  const results = await axe.run(node, { rules: { 'color-contrast': { enabled: false } } });
  return results.violations.map((v) => `${v.id} : ${v.help} — ${v.nodes.map((n) => n.html.slice(0, 120)).join(' | ')}`);
}
