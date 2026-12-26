'use client';

import { createAuthClient } from 'better-auth/react';

// Omit hardcoded baseURL so auth calls always hit the active origin (/api/auth/*).
export const authClient = createAuthClient();
