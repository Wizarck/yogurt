import { describe, expect, it } from 'vitest'
import { APP_PRESETS, presetCopy, presetsToOffer } from '../src/renderer/src/aiAppPresets'

const given = { key: 'yog_k', setup: '{"mcpServers":{}}', command: '/Applications/Yogurt.app/Contents/Resources/bin/yogurt-mcp' }
const preset = (name: string) => APP_PRESETS.find((p) => p.name === name)!

describe('apps added in one click', () => {
  it('offers every app that is not added yet, and Raycast only on a Mac', () => {
    expect(presetsToOffer([], true).map((p) => p.name)).toEqual(['Raycast', 'Obsidian', 'Claude Desktop', 'Claude Code', 'Cursor', 'Hermes'])
    expect(presetsToOffer([], false).map((p) => p.name)).toEqual(['Obsidian', 'Claude Desktop', 'Claude Code', 'Cursor', 'Hermes'])
    expect(presetsToOffer([{ name: 'Hermes' }, { name: 'Raycast' }, { name: 'My own app' }], true).map((p) => p.name)).toEqual(['Obsidian', 'Claude Desktop', 'Claude Code', 'Cursor'])
  })

  it('copies the key for an app with a field for it, the setup for one that takes JSON, and a command for Claude Code', () => {
    expect(presetCopy(preset('Raycast'), given)).toBe('yog_k')
    expect(presetCopy(preset('Obsidian'), given)).toBe('yog_k')
    expect(presetCopy(preset('Cursor'), given)).toBe(given.setup)
    expect(presetCopy(preset('Claude Desktop'), given)).toBe(given.setup)
    expect(presetCopy(preset('Claude Code'), given)).toBe(`claude mcp add --env YOGURT_MCP_TOKEN=yog_k yogurt -- ${given.command}`)
  })

  it('quotes a helper path with spaces in the command', () => {
    expect(presetCopy(preset('Claude Code'), { ...given, command: 'C:\\Program Files\\Yogurt\\yogurt-mcp.exe' })).toBe('claude mcp add --env YOGURT_MCP_TOKEN=yog_k yogurt -- "C:\\Program Files\\Yogurt\\yogurt-mcp.exe"')
  })

  it('says where the key goes for each app that takes one', () => {
    for (const p of APP_PRESETS) if (p.copies === 'key') expect(p.where.length).toBeGreaterThan(10)
  })
})
