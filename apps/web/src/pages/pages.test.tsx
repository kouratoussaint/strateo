import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axeViolations } from '../test/axe';
import { BootPage } from './BootPage';
import { DesignSystemPage } from './DesignSystemPage';

describe('accessibilité (axe-core)', () => {
  it('écran d’amorçage sans violation', async () => {
    const { container } = render(<BootPage theme="light" onThemeChange={() => undefined} />);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('galerie du Design System sans violation', async () => {
    const { container } = render(<DesignSystemPage theme="dark" onThemeChange={() => undefined} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
