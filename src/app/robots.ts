import type { MetadataRoute } from 'next';
import { buildRobotsConfig } from '@/domain/env';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return buildRobotsConfig();
}
