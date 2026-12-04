import { posix } from 'node:path';

/** Convert explicit package-relative document links, never example code or site routes. */
export function packageGuideLinks(markdown, name, kindOf) {
  const root = 'packages/' + name;
  let fence;
  return markdown
    .split('\n')
    .map((line) => {
      const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
      if (marker) {
        if (!fence) fence = marker;
        else if (marker[0] === fence[0] && marker.length >= fence.length) fence = undefined;
        return line;
      }
      if (fence) return line;
      return line.replace(/\]\((\.\.?\/[^)\s#]+)(#[^)\s]+)?\)/g, (match, path, anchor = '') => {
        const target = posix.normalize(root + '/' + path);
        if (target.startsWith('../') || target === '..')
          throw Error('Package documentation link escapes repository: ' + path);
        const kind = kindOf(target);
        if (!kind) throw Error('Missing package documentation link: ' + target);
        const route = target.split('/').map(encodeURIComponent).join('/');
        return '](https://github.com/snrakshith/saplings/' + kind + '/main/' + route + anchor + ')';
      });
    })
    .join('\n');
}
