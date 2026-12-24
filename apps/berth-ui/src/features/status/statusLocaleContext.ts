import { createContext } from 'react';
import { EN } from '@/features/status/locales/en';
import type { StatusStrings } from '@/interfaces/status';

/** English with the browser's date style unless a public page says otherwise; the panel stays that way. */
export const StatusLocaleContext = createContext<{ code: string | undefined; strings: StatusStrings }>({
  code: undefined,
  strings: EN,
});
