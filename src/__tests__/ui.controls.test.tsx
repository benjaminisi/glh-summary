// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FeedbackSupportBlock } from '../components/FeedbackSupportBlock';
import { FocusControlPanel } from '../components/FocusControlPanel';
import { DEFAULT_SCORING_CONTROLS, ScoringControls } from '../domain/types';

describe('FocusControlPanel UI — hidden by default & 1-click reset', () => {
  it('renders collapsed by default, expands on toggle, and resets in 1 click when non-default', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <FocusControlPanel
        controls={DEFAULT_SCORING_CONTROLS}
        hiddenByMinSnpsCount={0}
        onChangeControls={onChange}
      />
    );

    // Sliders are hidden by default
    expect(screen.queryByLabelText(/Homozygous \(2 Risk Alleles\) Ranking Balance/i)).toBeNull();

    // Expand panel
    fireEvent.click(screen.getByRole('button', { name: /Adjust Sorting & Focus/i }));
    expect(screen.getByLabelText(/Homozygous \(2 Risk Alleles\) Ranking Balance/i)).toBeDefined();

    // Rerender with non-default controls and verify 1-Click Reset button appears and restores defaults
    const custom: ScoringControls = {
      ...DEFAULT_SCORING_CONTROLS,
      homoContinuum: 0.6,
      hetWeight: 0.5,
    };
    rerender(
      <FocusControlPanel
        controls={custom}
        hiddenByMinSnpsCount={2}
        onChangeControls={onChange}
      />
    );

    expect(screen.getByText(/Custom Focus Active/i)).toBeDefined();
    const resetBtn = screen.getByRole('button', { name: /Reset to Default/i });
    fireEvent.click(resetBtn);

    expect(onChange).toHaveBeenCalledWith(DEFAULT_SCORING_CONTROLS);
  });

  it('renders Feedback and Support block with mailto link, plain address, and developer LinkedIn link', () => {
    render(<FeedbackSupportBlock />);
    const mailLink = screen.getByRole('link', { name: /please click here to send email/i });
    expect(mailLink.getAttribute('href')).toBe(
      'mailto:snparrot-support@dbenjamin.com?subject=GLHSummary%20feedback%20v0.1'
    );
    expect(screen.getByText('snparrot-support@dbenjamin.com')).toBeDefined();

    const devLink = screen.getByRole('link', { name: /David Benjamin/i });
    expect(devLink.getAttribute('href')).toBe('https://www.linkedin.com/in/david-p-benjamin');
  });
});
