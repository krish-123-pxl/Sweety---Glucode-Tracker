import { z } from 'zod';

const schema = z.object({
  VITE_API_BASE_URL: z
    .string()
    .refine((value) => {
      if (/^\/(?!\/)/.test(value) && !/[?#]/.test(value)) return true;
      try {
        const url = new URL(value);
        return (
          ['http:', 'https:'].includes(url.protocol) && !url.search && !url.hash
        );
      } catch {
        return false;
      }
    }, 'VITE_API_BASE_URL must be an HTTP(S) URL or a root-relative API path')
    .default('/api'),
});

export const config = schema.parse(import.meta.env);
