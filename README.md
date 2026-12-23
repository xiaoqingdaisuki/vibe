# Vibe

Vibe is a personal Web Lab for small apps, tools, games, AI experiments, and technical writing. It favors lightweight, explicit feature boundaries and browser-native capabilities, with responsive layouts, dark mode, and PWA installation support.

Live site: [vibe-xiaoqingdaisuki.vercel.app](https://vibe-xiaoqingdaisuki.vercel.app)

## Lab Apps

| App            | Route              | Description                                                                  |
| -------------- | ------------------ | ---------------------------------------------------------------------------- |
| AI助手         | `/lab/agent`       | 通过 API 调用模型，支持流式对话、Markdown 回复、历史会话与文本生成图片。     |
| 地图           | `/lab/map`         | 基于高德 JS API 的地图应用，支持定位、附近搜索、多种出行路线和地图工具。     |
| 日本麻将       | `/lab/mahjong`     | 日本麻将游戏基于canvas绘制，支持本地人机对局、牌型图鉴与牌局复盘。           |
| 笔记           | `/lab/note`        | 记录临时备忘与常用指令，支持编辑、删除和代码块复制，内容只保存在本地浏览器。 |
| 代码编辑器     | `/lab/editor`      | 在线编辑 React 与 HTML、CSS、JavaScript，支持代码格式化和实时预览。          |
| 时区工具       | `/lab/timezone`    | 根据设备时区实时显示本地与世界时间，一键复制常用代码时间格式。               |
| 数独           | `/lab/sudoku`      | 数独游戏，支持五级难度与键盘操作。                                           |
| RSS Reader     | `/lab/rss`         | 管理并持久化 RSS/Atom 订阅，通过服务端代理获取和解析订阅内容。               |
| 扫雷           | `/lab/minesweeper` | 经典扫雷游戏，支持预设与自定义难度。                                         |
| Adventure      | `/lab/rpg`         | 文字挂机冒险 RPG，支持职业选择、自动战斗、技能、装备、离线收益与本地存档。   |
| Skill          | `/lab/skill`       | AI 编程助手技能、工具与知识资源合集。                                        |

Lab apps are registered in `src/features/lab/registry.ts` and loaded on demand through the explicit import map in `src/features/apps/loaders.ts`. Technical writing is available at `/blog` and sourced from local Markdown and MDX files under `src/content/blog/`.

## Tech Stack

- Next.js 16.5 App Router, React 19.3, and TypeScript 6.0 in strict mode
- Tailwind CSS 4.3 and PostCSS 8.5 for base styles and layout, with CSS Modules for feature-specific styles
- `next-mdx-remote` 6 and `gray-matter` 4 for local Markdown and MDX content
- Node.js 26 LTS test runner, Playwright 1.66, ESLint 9.39, Prettier 3.10, Husky 9, and Commitlint 21
- pnpm 12.30 workspaces, Electron 45 and electron-builder 26 for desktop, and Vercel for web deployment

The project is organized by responsibility: `src/app/` contains routes, metadata, and server endpoints; `src/features/` contains product features and Lab apps; `src/components/` contains shared UI; `src/lib/` contains pure utilities and site configuration; `src/content/blog/` contains blog content; and `public/` contains fonts, icons, the service worker, and other static assets. Tests are colocated with their modules as `*.test.ts` files.

## License

[MIT](LICENSE)
