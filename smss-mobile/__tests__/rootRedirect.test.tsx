import { act, create } from 'react-test-renderer';
import Index from '../app/index';

// After sign-in the root redirect is rendered while the router is still swapping the guarded screens, and a redirect sent then is dropped.
// The app stayed blank until it was restarted. The anchor route must therefore send it again when the router's state changes.

const mockReplace = jest.fn();
const mockRouter = { replace: mockReplace };
let mockNavigationState: object = {};
let mockSession: { status: string; role: string | null; needsPasswordChange: boolean };

jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useRootNavigationState: () => mockNavigationState }));
jest.mock('../src/auth/session', () => ({ useSession: () => mockSession }));

async function render() {
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(<Index />);
  });
  return tree;
}

beforeEach(() => {
  mockReplace.mockClear();
  mockNavigationState = {};
});

it('sends the redirect again when the router state changes and this screen is still shown', async () => {
  mockSession = { status: 'signedIn', role: 'STUDENT', needsPasswordChange: false };
  const tree = await render();
  expect(mockReplace).toHaveBeenLastCalledWith('/(student)/(tabs)');

  mockNavigationState = {};
  await act(async () => tree.update(<Index />));
  expect(mockReplace).toHaveBeenCalledTimes(2);
});

it.each([
  [{ status: 'signedOut', role: null, needsPasswordChange: false }, '/sign-in'],
  [{ status: 'signedIn', role: 'TEACHER', needsPasswordChange: true }, '/change-password'],
  [{ status: 'signedIn', role: 'DRIVER', needsPasswordChange: false }, '/(driver)'],
])('sends %o to %s', async (session, href) => {
  mockSession = session;
  await render();
  expect(mockReplace).toHaveBeenLastCalledWith(href);
});

it('goes nowhere while the stored session is still being checked', async () => {
  mockSession = { status: 'loading', role: null, needsPasswordChange: false };
  await render();
  expect(mockReplace).not.toHaveBeenCalled();
});
