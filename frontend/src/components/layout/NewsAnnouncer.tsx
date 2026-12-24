import { useEffect } from 'react';
import { markNewsNone } from '../../lib/newsGate';

/**
 * Upstream Velxio SaaS news modal disabled in YYStudio Playground so there are
 * no failed `/api/news/feed` calls on static or self-hosted deployments.
 */
export function NewsAnnouncer() {
  useEffect(() => {
    markNewsNone();
  }, []);
  return null;
}
