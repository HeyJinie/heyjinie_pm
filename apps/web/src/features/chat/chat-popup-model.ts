const CHANNEL_HREF = /^\/chat\?channel=([0-9a-f-]{36})$/i;

/** Channel id from a chat notification link, or null when the link is not a chat. */
export function chatChannelIdFromHref(href: string | null): string | null {
  if (!href) return null;
  return CHANNEL_HREF.exec(href)?.[1] ?? null;
}

/** Show a chat-room popup unless that same conversation is already open. */
export function shouldOpenChatPopup(input: {
  eventType: string;
  href: string | null;
  pathname: string;
  search: string;
}): boolean {
  if (input.eventType !== 'chat.message') return false;
  const channelId = chatChannelIdFromHref(input.href);
  if (!channelId) return false;
  if (input.pathname !== '/chat') return true;
  const openChannel = new URLSearchParams(
    input.search.startsWith('?') ? input.search.slice(1) : input.search,
  ).get('channel');
  return openChannel !== channelId;
}
