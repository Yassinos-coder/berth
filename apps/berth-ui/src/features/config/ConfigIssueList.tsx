import type { ConfigIssue } from '@berth/config';
import { cn } from '@/lib/utils';

/** Problems found in a berth.json, each with the setting it is about. */
export function ConfigIssueList({ issues, tone }: { issues: ConfigIssue[]; tone: 'error' | 'warning' }) {
  if (issues.length === 0) return null;
  return (
    <ul
      className={cn(
        'space-y-1 rounded-lg border px-3 py-2 text-xs',
        tone === 'error' ? 'border-destructive/40 bg-destructive/10 text-destructive' : 'border-warning/40 bg-warning/10 text-warning',
      )}
    >
      {issues.map((issue) => (
        <li key={`${issue.path}:${issue.message}`}>
          {issue.path ? <code className="font-mono font-medium">{issue.path}</code> : null}
          {issue.path ? ': ' : null}
          {issue.message}
        </li>
      ))}
    </ul>
  );
}
