import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyButton } from '@/components/shared/CopyButton';

function Snippet({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div className="bg-muted flex items-start gap-2 rounded-lg border p-3">
        <pre className="flex-1 overflow-x-auto font-mono text-xs whitespace-pre-wrap break-all">{value}</pre>
        <CopyButton value={value} />
      </div>
    </div>
  );
}

const STDIO_CONFIG = JSON.stringify({ mcpServers: { berth: { command: 'berth', args: ['mcp'] } } }, null, 2);

export function McpConnectCard({ domain }: { domain: string }) {
  const url = domain ? `https://${domain}/api/mcp` : '';

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Connect an AI assistant</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {url ? (
          <>
            <p className="text-muted-foreground text-sm">
              Add this URL to Claude, Cursor, VS Code or any MCP client. You will be sent back here to approve
              access and pick what the assistant may do.
            </p>
            <Snippet label="MCP server URL" value={url} />
            <Snippet label="Claude Code" value={`claude mcp add --transport http berth ${url}`} />
            <Snippet
              label="Cursor, VS Code and other JSON configs"
              value={JSON.stringify({ mcpServers: { berth: { url } } }, null, 2)}
            />
          </>
        ) : (
          <p className="text-muted-foreground text-sm">
            Connecting by URL needs a verified HTTPS domain for this panel. Set one under Settings &rarr;
            Networking, then come back. Until then you can run the local server below.
          </p>
        )}
        <Snippet label="Local (runs on your machine, after `berth login --url <panel>`)" value={STDIO_CONFIG} />
      </CardContent>
    </Card>
  );
}
