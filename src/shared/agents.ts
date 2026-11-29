// The agent CLI catalog: every coding-agent CLI Specwing can detect, install, sign in to and run headless.
// Built-ins have dedicated adapters (streamed JSON, usage, permissions). Others run through a generic adapter
// with the vendor's documented non-interactive command. No Node imports: bundled into the renderer too.

export interface AgentCli {
  id: string; // becomes the connection kind and the connection id suffix (conn_<id>)
  name: string;
  maker: string;
  command: string; // executable name looked up on PATH and in common install folders
  tint: string;
  site: string; // docs / install page (opened from the catalog)
  builtin: boolean; // has a dedicated adapter
  /** Headless invocation for the generic adapter. "{prompt}" is replaced by the task text (or a pointer to a prompt file when it is long). */
  headless?: { args: string[]; prompt: 'stdin' | 'arg'; env?: Record<string, string> };
  /** Interactive sign-in. Empty array = start the CLI and use its own login prompt. */
  login?: string[];
  install?: { npm?: string; win?: string[]; unix?: string[] };
  /** Shown in the catalog as the command line, like a shell would see it. */
  display: string;
  note?: string;
}

export const AGENT_CLIS: AgentCli[] = [
  { id: 'claude', name: 'Claude Code', maker: 'Anthropic', command: 'claude', tint: '#d97757', site: 'https://code.claude.com/docs', builtin: true,
    display: 'claude -p --output-format stream-json', install: { win: ['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'irm https://claude.ai/install.ps1 | iex'], unix: ['bash', '-c', 'curl -fsSL https://claude.ai/install.sh | bash'] } },
  { id: 'codex', name: 'Codex', maker: 'OpenAI', command: 'codex', tint: '#10a37f', site: 'https://developers.openai.com/codex', builtin: true,
    display: 'codex exec --json --sandbox workspace-write', install: { npm: '@openai/codex' } },
  { id: 'gemini', name: 'Gemini CLI', maker: 'Google', command: 'gemini', tint: '#4285f4', site: 'https://geminicli.com/docs', builtin: true,
    display: 'gemini -p --output-format stream-json', install: { npm: '@google/gemini-cli' } },
  { id: 'antigravity', name: 'Antigravity', maker: 'Google', command: 'antigravity', tint: '#8e75ff', site: 'https://antigravity.google', builtin: true,
    display: 'antigravity --headless --output-format json' },
  // ---------------------------------------------------------------- generic adapter
  { id: 'copilot', name: 'GitHub Copilot CLI', maker: 'GitHub', command: 'copilot', tint: '#6e7681', site: 'https://docs.github.com/copilot/how-tos/copilot-cli', builtin: false,
    headless: { args: ['-p', '{prompt}', '-s', '--allow-all-tools', '--no-ask-user'], prompt: 'arg' }, login: ['login'], install: { npm: '@github/copilot' },
    display: 'copilot -p … -s --allow-all-tools', note: 'Needs a Copilot plan; organizations must allow Copilot CLI.' },
  { id: 'cursor', name: 'Cursor Agent', maker: 'Cursor', command: 'cursor-agent', tint: '#a1a1aa', site: 'https://cursor.com/docs/cli/headless', builtin: false,
    headless: { args: ['-p', '--force', '--trust', '--output-format', 'text', '{prompt}'], prompt: 'arg' }, login: ['login'],
    install: { unix: ['bash', '-c', 'curl https://cursor.com/install -fsS | bash'] }, display: 'cursor-agent -p --force …', note: 'Uses your Cursor subscription.' },
  { id: 'opencode', name: 'OpenCode', maker: 'SST', command: 'opencode', tint: '#f59e0b', site: 'https://opencode.ai/docs', builtin: false,
    headless: { args: ['run', '{prompt}'], prompt: 'arg' }, login: ['auth', 'login'], install: { npm: 'opencode-ai' }, display: 'opencode run …', note: 'Bring any provider: sign in once with "opencode auth login".' },
  { id: 'qwen', name: 'Qwen Code', maker: 'Alibaba', command: 'qwen', tint: '#7c3aed', site: 'https://github.com/QwenLM/qwen-code', builtin: false,
    headless: { args: ['-p', 'Follow the task given on standard input.', '--yolo'], prompt: 'stdin' }, login: [], install: { npm: '@qwen-code/qwen-code' }, display: 'qwen -p … --yolo' },
  { id: 'aider', name: 'Aider', maker: 'Aider', command: 'aider', tint: '#14b8a6', site: 'https://aider.chat/docs/scripting.html', builtin: false,
    headless: { args: ['--message', '{prompt}', '--yes-always', '--no-auto-commits', '--no-pretty'], prompt: 'arg' },
    install: { win: ['powershell.exe', '-NoProfile', '-Command', 'python -m pip install aider-install; aider-install'], unix: ['bash', '-c', 'python3 -m pip install aider-install && aider-install'] },
    display: 'aider --message … --yes-always', note: 'Uses API keys from your environment (OPENAI_API_KEY, ANTHROPIC_API_KEY…).' },
  { id: 'goose', name: 'Goose', maker: 'Block', command: 'goose', tint: '#e5e7eb', site: 'https://block.github.io/goose/docs', builtin: false,
    headless: { args: ['run', '-t', '{prompt}'], prompt: 'arg', env: { GOOSE_MODE: 'auto' } }, login: ['configure'], display: 'goose run -t … (GOOSE_MODE=auto)' },
  { id: 'amp', name: 'Amp', maker: 'Sourcegraph', command: 'amp', tint: '#ef4444', site: 'https://ampcode.com/manual', builtin: false,
    headless: { args: ['-x', '{prompt}', '--dangerously-allow-all'], prompt: 'arg' }, login: ['login'], install: { npm: '@sourcegraph/amp' }, display: 'amp -x … --dangerously-allow-all' },
];

export const AGENT_CLI_BY_ID: Record<string, AgentCli> = Object.fromEntries(AGENT_CLIS.map((a) => [a.id, a]));
