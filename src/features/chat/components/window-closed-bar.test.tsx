import { fireEvent, render, screen } from '@testing-library/react-native';

import { WindowClosedBar } from './window-closed-bar';

describe('WindowClosedBar', () => {
  it('explains the closed window and offers a flow', async () => {
    const onSendFlow = jest.fn();
    await render(<WindowClosedBar channel={null} onSendFlow={onSendFlow} />);

    expect(
      screen.getByText(
        "More than 24h since the contact's last message. The channel may only accept a template or flow.",
      ),
    ).toBeTruthy();
    fireEvent.press(screen.getByText('Send flow'));
    expect(onSendFlow).toHaveBeenCalledTimes(1);
  });
});
