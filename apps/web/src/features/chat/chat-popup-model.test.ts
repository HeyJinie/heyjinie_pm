import { describe, expect, it } from 'vitest';
import { chatChannelIdFromHref, shouldOpenChatPopup } from './chat-popup-model';

describe('chat popup', () => {
  it('reads the channel id from a chat notification link', () => {
    expect(chatChannelIdFromHref('/chat?channel=fb8fe5d5-ab8c-4cdf-80c3-dcadac58f4bd')).toBe(
      'fb8fe5d5-ab8c-4cdf-80c3-dcadac58f4bd',
    );
    expect(chatChannelIdFromHref('/tickets/HEY-101')).toBeNull();
    expect(chatChannelIdFromHref(null)).toBeNull();
  });

  it('opens a chat-room popup unless that conversation is already on screen', () => {
    expect(
      shouldOpenChatPopup({
        eventType: 'chat.message',
        href: '/chat?channel=fb8fe5d5-ab8c-4cdf-80c3-dcadac58f4bd',
        pathname: '/dashboard',
        search: '',
      }),
    ).toBe(true);
    expect(
      shouldOpenChatPopup({
        eventType: 'chat.message',
        href: '/chat?channel=fb8fe5d5-ab8c-4cdf-80c3-dcadac58f4bd',
        pathname: '/chat',
        search: '?channel=fb8fe5d5-ab8c-4cdf-80c3-dcadac58f4bd',
      }),
    ).toBe(false);
    expect(
      shouldOpenChatPopup({
        eventType: 'ticket.assigned',
        href: '/tickets/HEY-101',
        pathname: '/dashboard',
        search: '',
      }),
    ).toBe(false);
  });
});
