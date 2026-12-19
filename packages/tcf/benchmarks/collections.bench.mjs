import { performance } from 'node:perf_hooks';
import { ArrayList, Deque, LinkedList, TreeMap } from '../dist/index.js';

const count = Number(process.env.TCF_BENCH_SIZE ?? 100_000);
const cases = [
  [
    'ArrayList append/read',
    () => {
      const list = new ArrayList();
      for (let i = 0; i < count; i++) list.add(i);
      for (let i = 0; i < count; i++) list.get(i);
    },
  ],
  [
    'LinkedList end operations',
    () => {
      const list = new LinkedList();
      for (let i = 0; i < count; i++) list.addLast(i);
      for (let i = 0; i < count; i++) list.removeFirst();
    },
  ],
  [
    'Deque end operations',
    () => {
      const deque = new Deque();
      for (let i = 0; i < count; i++) deque.addLast(i);
      for (let i = 0; i < count; i++) deque.removeFirst();
    },
  ],
  [
    'AVL TreeMap insert/lookup',
    () => {
      const map = new TreeMap((a, b) => a - b);
      for (let i = 0; i < count; i++) map.set(i, i);
      for (let i = 0; i < count; i++) map.get(i);
    },
  ],
];
for (const [name, run] of cases) {
  const start = performance.now();
  run();
  const elapsed = performance.now() - start;
  console.log(`${name}: ${elapsed.toFixed(2)} ms (${count} items)`);
}
