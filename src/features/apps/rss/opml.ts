import { parseStoredSubscriptions } from './subscriptions';

// 只恢复可用的订阅地址，忽略分组和第三方扩展字段
export function readOpml(text: string): string[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.documentElement.tagName !== 'opml' || doc.querySelector('parsererror')) return [];
  return (
    parseStoredSubscriptions(
      Array.from(doc.querySelectorAll('outline[xmlUrl]'), (item) => item.getAttribute('xmlUrl')),
    ) ?? []
  );
}

// 通过 XML 序列化器处理标题和查询参数中的特殊字符
export function downloadOpml(urls: string[]): void {
  const doc = new DOMParser().parseFromString(
    '<opml version="2.0"><head><title>Vibe RSS</title></head><body/></opml>',
    'application/xml',
  );
  for (const url of urls) {
    const item = doc.createElement('outline');
    item.setAttribute('text', new URL(url).hostname);
    item.setAttribute('type', 'rss');
    item.setAttribute('xmlUrl', url);
    doc.querySelector('body')?.append(item);
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: 'text/x-opml' }));
  link.download = 'vibe.opml';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
