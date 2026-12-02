import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginView } from '@/features/auth/login-view';
import { ApiError } from '@/services/api-client';

const login = jest.fn();
const replace = jest.fn();
let nextParam: string | null = null;

jest.mock('@/features/auth/auth-provider', () => ({ useAuth: () => ({ login }) }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => ({ get: () => nextParam }),
}));

describe('LoginView', () => {
  beforeEach(() => {
    login.mockReset();
    replace.mockReset();
    nextParam = null;
  });

  it('validates required fields without calling the API', async () => {
    render(<LoginView />);
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Email is required')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('fills a demo account and signs in, returning to the requested page', async () => {
    nextParam = '/projects';
    login.mockResolvedValue({ role: 'OPERATIONS_MANAGER' });
    render(<LoginView />);
    await userEvent.click(screen.getByText('Operations Manager'));
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith('operations@coverpin.local', 'Operations@123'),
    );
    expect(replace).toHaveBeenCalledWith('/projects');
  });

  it('ignores external redirect targets (no open redirect)', async () => {
    nextParam = '//evil.example.com';
    login.mockResolvedValue({ role: 'VIEWER' });
    render(<LoginView />);
    await userEvent.type(screen.getByLabelText('Email'), 'viewer@coverpin.local');
    await userEvent.type(screen.getByLabelText('Password'), 'Viewer@123');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  });

  it('shows the API error on failed sign-in', async () => {
    login.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'Invalid email or password'));
    render(<LoginView />);
    await userEvent.type(screen.getByLabelText('Email'), 'admin@coverpin.local');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
  });
});
