import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { darkTheme } from '../theme/muiTheme';
import { CodeBlock } from './CodeBlock';

describe('CodeBlock', () => {
  it('shows the code in a <pre> immediately and highlights it once the chunk has loaded', async () => {
    const { container } = render(
      <MuiThemeProvider theme={darkTheme}>
        <CodeBlock code={'def f():\n    return 1'} language="python" />
      </MuiThemeProvider>,
    );
    expect(container.querySelector('pre')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('def')).toHaveAttribute('style', expect.stringContaining('color')));
    expect(screen.getByText('Копировать')).toBeInTheDocument();
    expect(container.textContent).toContain('return');
  });
});
