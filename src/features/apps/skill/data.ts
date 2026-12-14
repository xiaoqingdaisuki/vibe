/** 技能参考：静态数据 */

import type { Skill } from './types';

// 技能参考数据列表
export const skillCatalog: Skill[] = [
  {
    id: 'openai-skills-catalog',
    name: 'OpenAI Skills Catalog',
    category: 'Reference',
    description: 'Official OpenAI skills collection with system, curated, and experimental tiers.',
    level: 'intermediate',
    agents: ['Claude Code'],
    link: 'https://github.com/openai/skills',
  },
  {
    id: 'anthropic-skills',
    name: 'Anthropic Skills',
    category: 'Reference',
    description:
      'Official Anthropic skills specification and examples for Claude — document, creative, development, and enterprise skills.',
    level: 'intermediate',
    agents: ['Claude'],
    link: 'https://github.com/anthropics/skills',
  },
  {
    id: 'mattpocock-skills',
    name: 'Matt Pocock Skills',
    category: 'Reference',
    description:
      'Collection of AI agent skills for real engineering — TDD, debugging, code review, architecture, and productivity workflows.',
    level: 'advanced',
    agents: ['Claude Code'],
    link: 'https://github.com/mattpocock/skills',
  },
  {
    id: 'composio-codex-skills',
    name: 'Composio Awesome Codex Skills',
    category: 'Reference',
    description:
      'Practical automation-focused skills covering GitHub, Notion, deployment, meetings, and productivity integrations.',
    level: 'intermediate',
    agents: ['Claude Code', 'Cursor'],
    link: 'https://github.com/ComposioHQ/awesome-codex-skills',
  },
];
