import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ProjectPermitDto } from '@coverpin/shared';
import { StatusUpdateDialog } from '@/features/checklist/status-update-dialog';
import { coverpinApi } from '@/services/coverpin.service';

jest.mock('@/services/coverpin.service', () => ({
  coverpinApi: {
    permitHistory: jest.fn().mockResolvedValue([]),
    updatePermitStatus: jest.fn(),
  },
}));

const permit = (over: Partial<ProjectPermitDto> = {}): ProjectPermitDto => ({
  id: 'pp-1',
  permitId: 'p-1',
  permitRuleId: 'r-1',
  code: 'TRADE_LICENSE',
  name: 'Municipal Trade License',
  category: 'MUNICIPAL',
  issuingAuthority: 'Sample authority',
  leadTimeDays: 30,
  ruleVersion: 1,
  prerequisites: ['BUILDING_OCCUPANCY'],
  status: 'NOT_STARTED',
  filedAt: null,
  approvedAt: null,
  estimatedCompletionDate: '2025-08-01',
  notes: null,
  updatedAt: '2025-06-01T00:00:00Z',
  ...over,
});

function renderDialog(p: ProjectPermitDto, pending: string[] = []) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <StatusUpdateDialog
        projectId="proj-1"
        permit={p}
        pendingPrerequisites={pending}
        onOpenChange={() => undefined}
      />
    </QueryClientProvider>,
  );
}

describe('StatusUpdateDialog', () => {
  it('offers only the transitions allowed by the shared state machine', () => {
    renderDialog(permit({ status: 'FILED', filedAt: '2025-05-01' }));
    expect(screen.getByLabelText('Mark as approved')).toBeInTheDocument();
    expect(screen.getByLabelText('Mark as rejected')).toBeInTheDocument();
    expect(screen.getByLabelText('Reset to not started')).toBeInTheDocument();
    expect(screen.queryByLabelText('Mark as filed')).not.toBeInTheDocument();
  });

  it('disables filing while prerequisites are not approved', () => {
    renderDialog(permit(), ['BUILDING_OCCUPANCY']);
    expect(screen.getByRole('radio')).toBeDisabled();
    expect(screen.getByText(/Waiting on BUILDING_OCCUPANCY/)).toBeInTheDocument();
  });

  it('requires remarks before rejecting and does not call the API', async () => {
    const user = userEvent.setup();
    renderDialog(permit({ status: 'FILED', filedAt: '2025-05-01' }));
    await user.click(screen.getByLabelText('Mark as rejected'));
    await user.click(screen.getByRole('button', { name: /save status/i }));
    expect(await screen.findByText('Remarks are required for this change')).toBeInTheDocument();
    expect(coverpinApi.updatePermitStatus).not.toHaveBeenCalled();
  });
});
