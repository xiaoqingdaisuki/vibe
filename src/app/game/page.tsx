import { permanentRedirect } from 'next/navigation';
// 保留旧版游戏链接
export default function GamePage() {
  permanentRedirect('/lab/rpg');
}
