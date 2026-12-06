/**
 * Apps Settings → AI apps adds in one click: what gets copied for each, and where the person pastes it.
 * The places are the other apps' own menus, so they are not translated.
 */
export type AppPreset =
  | { name: string; copies: 'key'; where: string; macOnly?: true }
  | { name: string; copies: 'setup' | 'command'; macOnly?: true }

export const APP_PRESETS: readonly AppPreset[] = [
  { name: 'Raycast', copies: 'key', where: 'Raycast Settings → Extensions → Yogurt → Yogurt Key', macOnly: true },
  { name: 'Obsidian', copies: 'key', where: 'Obsidian Settings → Community plugins → Yogurt → Yogurt key' },
  { name: 'Claude Desktop', copies: 'setup' },
  { name: 'Claude Code', copies: 'command' },
  { name: 'Cursor', copies: 'setup' },
  { name: 'Hermes', copies: 'key', where: '~/.hermes/.env as YOGURT_MCP_TOKEN' },
]

/** the presets to offer: not those already added (their row has the copy buttons), and not a Mac-only app elsewhere */
export const presetsToOffer = (added: ReadonlyArray<{ name: string }>, mac: boolean): AppPreset[] =>
  APP_PRESETS.filter((p) => (mac || !p.macOnly) && !added.some((a) => a.name === p.name))

/** what one click puts on the clipboard for this app */
export function presetCopy(preset: AppPreset, given: { key: string; setup: string; command: string }): string {
  if (preset.copies === 'key') return given.key
  if (preset.copies === 'setup') return given.setup
  const command = /\s/.test(given.command) ? `"${given.command}"` : given.command
  return `claude mcp add --env YOGURT_MCP_TOKEN=${given.key} yogurt -- ${command}`
}
