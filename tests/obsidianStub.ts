let mockLocale = 'zh-cn';

export const moment = {
  locale: () => mockLocale,
};

export function __setMockLocale(loc: string): void {
  mockLocale = loc;
}

export async function requestUrl() {
  return { status: 200, text: '' };
}
