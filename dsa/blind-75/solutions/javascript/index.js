'use strict';

/**
 * Blind 75 — JavaScript reference solutions.
 *
 * Signatures follow the common LeetCode convention. TreeNode and ListNode
 * inputs are expected to be supplied by the caller/platform.
 * All functions are side-effect free unless the problem convention requires
 * in-place mutation (for example, rotate, merge intervals, and matrix tasks).
 */

class MinHeap {
  constructor(compare = (a, b) => a - b) { this.data = []; this.compare = compare; }
  get size() { return this.data.length; }
  peek() { return this.data[0]; }
  push(value) {
    const a = this.data; a.push(value);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.compare(a[p], a[i]) <= 0) break;
      [a[p], a[i]] = [a[i], a[p]]; i = p;
    }
  }
  pop() {
    const a = this.data;
    if (!a.length) return undefined;
    const top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      while (true) {
        const l = i * 2 + 1, r = l + 1;
        let best = i;
        if (l < a.length && this.compare(a[l], a[best]) < 0) best = l;
        if (r < a.length && this.compare(a[r], a[best]) < 0) best = r;
        if (best === i) break;
        [a[i], a[best]] = [a[best], a[i]]; i = best;
      }
    }
    return top;
  }
}
class MaxHeap extends MinHeap {
  constructor(compare = (a, b) => a - b) { super((a, b) => compare(b, a)); }
}
const key = (r, c) => r + ',' + c;

// 1. Arrays & hashing
function twoSum(nums, target) {
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const j = seen.get(target - nums[i]);
    if (j !== undefined) return [j, i];
    seen.set(nums[i], i);
  }
  return [];
}
function containsDuplicate(nums) { return new Set(nums).size !== nums.length; }
function isAnagram(s, t) {
  if (s.length !== t.length) return false;
  const counts = new Map();
  for (const ch of s) counts.set(ch, (counts.get(ch) || 0) + 1);
  for (const ch of t) {
    const n = counts.get(ch);
    if (!n) return false;
    if (n === 1) counts.delete(ch); else counts.set(ch, n - 1);
  }
  return counts.size === 0;
}
function groupAnagrams(strs) {
  const groups = new Map();
  for (const word of strs) {
    const counts = new Array(26).fill(0);
    for (const ch of word) counts[ch.charCodeAt(0) - 97]++;
    const signature = counts.join('#');
    if (!groups.has(signature)) groups.set(signature, []);
    groups.get(signature).push(word);
  }
  return [...groups.values()];
}
function topKFrequent(nums, k) {
  const counts = new Map();
  for (const n of nums) counts.set(n, (counts.get(n) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map(([n]) => n);
}
function productExceptSelf(nums) {
  const out = new Array(nums.length).fill(1);
  let prefix = 1;
  for (let i = 0; i < nums.length; i++) { out[i] = prefix; prefix *= nums[i]; }
  let suffix = 1;
  for (let i = nums.length - 1; i >= 0; i--) { out[i] *= suffix; suffix *= nums[i]; }
  return out;
}
function isValidSudoku(board) {
  const rows = Array.from({ length: 9 }, () => new Set());
  const cols = Array.from({ length: 9 }, () => new Set());
  const boxes = Array.from({ length: 9 }, () => new Set());
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const v = board[r][c]; if (v === '.') continue;
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    if (rows[r].has(v) || cols[c].has(v) || boxes[b].has(v)) return false;
    rows[r].add(v); cols[c].add(v); boxes[b].add(v);
  }
  return true;
}
function encode(strs) { return strs.map(s => s.length + ':' + s).join(''); }
function decode(s) {
  const result = []; let i = 0;
  while (i < s.length) {
    const colon = s.indexOf(':', i);
    if (colon < 0) throw new Error('Invalid encoded string');
    const length = Number(s.slice(i, colon));
    if (!Number.isInteger(length) || length < 0) throw new Error('Invalid length prefix');
    const start = colon + 1, end = start + length;
    if (end > s.length) throw new Error('Truncated encoded string');
    result.push(s.slice(start, end)); i = end;
  }
  return result;
}
function longestConsecutive(nums) {
  const values = new Set(nums); let best = 0;
  for (const n of values) if (!values.has(n - 1)) {
    let x = n; while (values.has(x)) x++;
    best = Math.max(best, x - n);
  }
  return best;
}

// 2. Two pointers
function isPalindrome(s) {
  let l = 0, r = s.length - 1;
  while (l < r) {
    while (l < r && !/[a-z0-9]/i.test(s[l])) l++;
    while (l < r && !/[a-z0-9]/i.test(s[r])) r--;
    if (s[l].toLowerCase() !== s[r].toLowerCase()) return false;
    l++; r--;
  }
  return true;
}
function threeSum(nums) {
  const a = [...nums].sort((x, y) => x - y), out = [];
  for (let i = 0; i < a.length - 2; i++) {
    if (i && a[i] === a[i - 1]) continue;
    let l = i + 1, r = a.length - 1;
    while (l < r) {
      const sum = a[i] + a[l] + a[r];
      if (sum < 0) l++;
      else if (sum > 0) r--;
      else {
        out.push([a[i], a[l], a[r]]);
        const left = a[l], right = a[r];
        while (l < r && a[l] === left) l++;
        while (l < r && a[r] === right) r--;
      }
    }
  }
  return out;
}
function maxArea(height) {
  let l = 0, r = height.length - 1, best = 0;
  while (l < r) {
    best = Math.max(best, (r - l) * Math.min(height[l], height[r]));
    if (height[l] < height[r]) l++; else r--;
  }
  return best;
}

// 3. Sliding window
function maxProfit(prices) {
  let min = Infinity, best = 0;
  for (const p of prices) { min = Math.min(min, p); best = Math.max(best, p - min); }
  return best;
}
function lengthOfLongestSubstring(s) {
  const last = new Map(); let left = 0, best = 0;
  for (let right = 0; right < s.length; right++) {
    const ch = s[right];
    if (last.has(ch)) left = Math.max(left, last.get(ch) + 1);
    last.set(ch, right); best = Math.max(best, right - left + 1);
  }
  return best;
}
function characterReplacement(s, k) {
  const counts = new Map(); let left = 0, maxFreq = 0, best = 0;
  for (let right = 0; right < s.length; right++) {
    const ch = s[right]; counts.set(ch, (counts.get(ch) || 0) + 1);
    maxFreq = Math.max(maxFreq, counts.get(ch));
    while (right - left + 1 - maxFreq > k) {
      counts.set(s[left], counts.get(s[left]) - 1); left++;
    }
    best = Math.max(best, right - left + 1);
  }
  return best;
}
function minWindow(s, t) {
  if (!t || !s || t.length > s.length) return '';
  const need = new Map(); for (const ch of t) need.set(ch, (need.get(ch) || 0) + 1);
  let missing = t.length, left = 0, bestStart = 0, bestLen = Infinity;
  for (let right = 0; right < s.length; right++) {
    const ch = s[right];
    if (need.has(ch)) { if (need.get(ch) > 0) missing--; need.set(ch, need.get(ch) - 1); }
    while (missing === 0) {
      if (right - left + 1 < bestLen) { bestLen = right - left + 1; bestStart = left; }
      const drop = s[left++];
      if (need.has(drop)) { need.set(drop, need.get(drop) + 1); if (need.get(drop) > 0) missing++; }
    }
  }
  return bestLen === Infinity ? '' : s.slice(bestStart, bestStart + bestLen);
}

// 4. Stack
function isValid(s) {
  const pairs = { ')': '(', ']': '[', '}': '{' }, stack = [];
  for (const ch of s) {
    if (ch === '(' || ch === '[' || ch === '{') stack.push(ch);
    else if (!(ch in pairs) || stack.pop() !== pairs[ch]) return false;
  }
  return stack.length === 0;
}

// 5. Binary search
function findMin(nums) {
  let l = 0, r = nums.length - 1;
  while (l < r) { const m = l + Math.floor((r - l) / 2); if (nums[m] > nums[r]) l = m + 1; else r = m; }
  return nums[l];
}
function search(nums, target) {
  let l = 0, r = nums.length - 1;
  while (l <= r) {
    const m = l + Math.floor((r - l) / 2);
    if (nums[m] === target) return m;
    if (nums[l] <= nums[m]) {
      if (nums[l] <= target && target < nums[m]) r = m - 1; else l = m + 1;
    } else {
      if (nums[m] < target && target <= nums[r]) l = m + 1; else r = m - 1;
    }
  }
  return -1;
}

// 6. Linked lists
function reverseList(head) {
  let prev = null, node = head;
  while (node) { const next = node.next; node.next = prev; prev = node; node = next; }
  return prev;
}
function hasCycle(head) {
  let slow = head, fast = head;
  while (fast && fast.next) { slow = slow.next; fast = fast.next.next; if (slow === fast) return true; }
  return false;
}
function mergeTwoLists(list1, list2) {
  const dummy = { next: null }; let tail = dummy;
  while (list1 && list2) {
    if (list1.val <= list2.val) { tail.next = list1; list1 = list1.next; }
    else { tail.next = list2; list2 = list2.next; }
    tail = tail.next;
  }
  tail.next = list1 || list2; return dummy.next;
}
function mergeKLists(lists) {
  const heap = new MinHeap((a, b) => a.val - b.val);
  for (const node of lists) if (node) heap.push(node);
  const dummy = { next: null }; let tail = dummy;
  while (heap.size) {
    const node = heap.pop(); tail.next = node; tail = node;
    if (node.next) heap.push(node.next);
  }
  tail.next = null; return dummy.next;
}
function removeNthFromEnd(head, n) {
  const dummy = { next: head }; let fast = dummy, slow = dummy;
  for (let i = 0; i < n; i++) { if (!fast.next) return head; fast = fast.next; }
  while (fast.next) { fast = fast.next; slow = slow.next; }
  slow.next = slow.next.next; return dummy.next;
}
function reorderList(head) {
  if (!head || !head.next) return;
  let slow = head, fast = head;
  while (fast.next && fast.next.next) { slow = slow.next; fast = fast.next.next; }
  let second = reverseList(slow.next); slow.next = null;
  let first = head;
  while (second) {
    const a = first.next, b = second.next;
    first.next = second; second.next = a;
    first = a; second = b;
  }
}

// 7. Trees
function maxDepth(root) { return root ? 1 + Math.max(maxDepth(root.left), maxDepth(root.right)) : 0; }
function isSameTree(p, q) {
  if (!p || !q) return p === q;
  return p.val === q.val && isSameTree(p.left, q.left) && isSameTree(p.right, q.right);
}
function invertTree(root) {
  if (!root) return null;
  [root.left, root.right] = [invertTree(root.right), invertTree(root.left)]; return root;
}
function isSubtree(root, subRoot) {
  if (!subRoot) return true; if (!root) return false;
  return isSameTree(root, subRoot) || isSubtree(root.left, subRoot) || isSubtree(root.right, subRoot);
}
function lowestCommonAncestor(root, p, q) {
  let node = root;
  while (node) {
    if (p.val < node.val && q.val < node.val) node = node.left;
    else if (p.val > node.val && q.val > node.val) node = node.right;
    else return node;
  }
  return null;
}
function levelOrder(root) {
  if (!root) return [];
  const out = [], queue = [root]; let head = 0;
  while (head < queue.length) {
    const size = queue.length - head, level = [];
    for (let i = 0; i < size; i++) {
      const node = queue[head++]; level.push(node.val);
      if (node.left) queue.push(node.left); if (node.right) queue.push(node.right);
    }
    out.push(level);
  }
  return out;
}
function rightSideView(root) {
  if (!root) return [];
  const out = [], q = [root]; let head = 0;
  while (head < q.length) {
    const size = q.length - head;
    for (let i = 0; i < size; i++) {
      const node = q[head++]; if (i === size - 1) out.push(node.val);
      if (node.left) q.push(node.left); if (node.right) q.push(node.right);
    }
  }
  return out;
}
function goodNodes(root) {
  let count = 0;
  function visit(node, maxSoFar) {
    if (!node) return;
    if (node.val >= maxSoFar) count++;
    const next = Math.max(maxSoFar, node.val);
    visit(node.left, next); visit(node.right, next);
  }
  visit(root, -Infinity); return count;
}
function isValidBST(root) {
  function valid(node, low, high) {
    if (!node) return true;
    if (node.val <= low || node.val >= high) return false;
    return valid(node.left, low, node.val) && valid(node.right, node.val, high);
  }
  return valid(root, -Infinity, Infinity);
}
function kthSmallest(root, k) {
  const stack = []; let node = root;
  while (node || stack.length) {
    while (node) { stack.push(node); node = node.left; }
    node = stack.pop(); if (--k === 0) return node.val; node = node.right;
  }
  return undefined;
}
function buildTree(preorder, inorder) {
  if (!preorder.length) return null;
  const positions = new Map(inorder.map((v, i) => [v, i])); let pre = 0;
  function build(left, right) {
    if (left > right) return null;
    const value = preorder[pre++], root = { val: value, left: null, right: null }, mid = positions.get(value);
    root.left = build(left, mid - 1); root.right = build(mid + 1, right); return root;
  }
  return build(0, inorder.length - 1);
}
function maxPathSum(root) {
  let best = -Infinity;
  function gain(node) {
    if (!node) return 0;
    const left = Math.max(0, gain(node.left)), right = Math.max(0, gain(node.right));
    best = Math.max(best, node.val + left + right); return node.val + Math.max(left, right);
  }
  if (root) gain(root); return best;
}

// 8. Tries
class TrieNode {
  constructor() { this.children = new Map(); this.word = null; }
}
class Trie {
  constructor() { this.root = new TrieNode(); }
  insert(word) {
    let node = this.root;
    for (const ch of word) { if (!node.children.has(ch)) node.children.set(ch, new TrieNode()); node = node.children.get(ch); }
    node.word = word;
  }
  search(word) { let n = this.root; for (const ch of word) { n = n.children.get(ch); if (!n) return false; } return n.word === word; }
  startsWith(prefix) { let n = this.root; for (const ch of prefix) { n = n.children.get(ch); if (!n) return false; } return true; }
}
function findWords(board, words) {
  const root = new TrieNode();
  for (const word of words) { let n = root; for (const ch of word) { if (!n.children.has(ch)) n.children.set(ch, new TrieNode()); n = n.children.get(ch); } n.word = word; }
  const rows = board.length, cols = rows ? board[0].length : 0, found = [];
  function dfs(r, c, parent) {
    const ch = board[r][c], node = parent.children.get(ch); if (!node) return;
    if (node.word !== null) { found.push(node.word); node.word = null; }
    board[r][c] = '#';
    if (r > 0 && board[r - 1][c] !== '#') dfs(r - 1, c, node);
    if (r + 1 < rows && board[r + 1][c] !== '#') dfs(r + 1, c, node);
    if (c > 0 && board[r][c - 1] !== '#') dfs(r, c - 1, node);
    if (c + 1 < cols && board[r][c + 1] !== '#') dfs(r, c + 1, node);
    board[r][c] = ch;
    if (node.children.size === 0 && node.word === null) parent.children.delete(ch);
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) dfs(r, c, root);
  return found;
}
class WordDictionary {
  constructor() { this.root = new TrieNode(); }
  addWord(word) { let n = this.root; for (const ch of word) { if (!n.children.has(ch)) n.children.set(ch, new TrieNode()); n = n.children.get(ch); } n.word = word; }
  search(word) {
    function visit(node, i) {
      if (i === word.length) return node.word !== null;
      if (word[i] !== '.') { const child = node.children.get(word[i]); return !!child && visit(child, i + 1); }
      for (const child of node.children.values()) if (visit(child, i + 1)) return true;
      return false;
    }
    return visit(this.root, 0);
  }
}

// 9. Heap / priority queue
class MedianFinder {
  constructor() { this.lower = new MaxHeap(); this.upper = new MinHeap(); }
  addNum(num) {
    if (!this.lower.size || num <= this.lower.peek()) this.lower.push(num); else this.upper.push(num);
    if (this.lower.size > this.upper.size + 1) this.upper.push(this.lower.pop());
    else if (this.upper.size > this.lower.size) this.lower.push(this.upper.pop());
  }
  findMedian() {
    if (!this.lower.size) return null;
    return this.lower.size > this.upper.size ? this.lower.peek() : (this.lower.peek() + this.upper.peek()) / 2;
  }
}
function leastInterval(tasks, n) {
  const counts = new Map(); for (const t of tasks) counts.set(t, (counts.get(t) || 0) + 1);
  const max = Math.max(0, ...counts.values()), tied = [...counts.values()].filter(v => v === max).length;
  return Math.max(tasks.length, (max - 1) * (n + 1) + tied);
}

// 10. Backtracking
function combinationSum(candidates, target) {
  const out = [], path = [], a = [...candidates].sort((x, y) => x - y);
  function dfs(start, remain) {
    if (remain === 0) { out.push([...path]); return; }
    for (let i = start; i < a.length && a[i] <= remain; i++) {
      path.push(a[i]); dfs(i, remain - a[i]); path.pop();
    }
  }
  dfs(0, target); return out;
}
function exist(board, word) {
  const m = board.length, n = m ? board[0].length : 0;
  function dfs(r, c, i) {
    if (i === word.length) return true;
    if (r < 0 || c < 0 || r >= m || c >= n || board[r][c] !== word[i]) return false;
    const ch = board[r][c]; board[r][c] = '\0';
    const ok = dfs(r + 1, c, i + 1) || dfs(r - 1, c, i + 1) || dfs(r, c + 1, i + 1) || dfs(r, c - 1, i + 1);
    board[r][c] = ch; return ok;
  }
  if (!word.length) return true;
  for (let r = 0; r < m; r++) for (let c = 0; c < n; c++) if (dfs(r, c, 0)) return true;
  return false;
}
function partition(s) {
  const out = [], path = [];
  function palindrome(l, r) { while (l < r) if (s[l++] !== s[r--]) return false; return true; }
  function dfs(start) {
    if (start === s.length) { out.push([...path]); return; }
    for (let end = start; end < s.length; end++) if (palindrome(start, end)) {
      path.push(s.slice(start, end + 1)); dfs(end + 1); path.pop();
    }
  }
  dfs(0); return out;
}
function letterCombinations(digits) {
  if (!digits) return [];
  const map = ['', '', 'abc', 'def', 'ghi', 'jkl', 'mno', 'pqrs', 'tuv', 'wxyz'], out = [];
  function dfs(i, path) {
    if (i === digits.length) { out.push(path); return; }
    for (const ch of map[Number(digits[i])]) dfs(i + 1, path + ch);
  }
  dfs(0, ''); return out;
}

// 11. Graphs
function numIslands(grid) {
  const m = grid.length, n = m ? grid[0].length : 0; let count = 0;
  function sink(r, c) {
    if (r < 0 || c < 0 || r >= m || c >= n || grid[r][c] !== '1') return;
    grid[r][c] = '0'; sink(r + 1, c); sink(r - 1, c); sink(r, c + 1); sink(r, c - 1);
  }
  for (let r = 0; r < m; r++) for (let c = 0; c < n; c++) if (grid[r][c] === '1') { count++; sink(r, c); }
  return count;
}
function cloneGraph(node) {
  if (!node) return null;
  const copies = new Map();
  function dfs(original) {
    if (copies.has(original)) return copies.get(original);
    const copy = { val: original.val, neighbors: [] }; copies.set(original, copy);
    copy.neighbors = original.neighbors.map(dfs); return copy;
  }
  return dfs(node);
}
function pacificAtlantic(heights) {
  const m = heights.length, n = m ? heights[0].length : 0; if (!m || !n) return [];
  const walk = (starts) => {
    const seen = new Set(), stack = [...starts];
    while (stack.length) {
      const [r, c] = stack.pop(), k = key(r, c); if (seen.has(k)) continue; seen.add(k);
      for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nc >= 0 && nr < m && nc < n && heights[nr][nc] >= heights[r][c] && !seen.has(key(nr,nc))) stack.push([nr,nc]);
      }
    }
    return seen;
  };
  const p = [], a = [];
  for (let r = 0; r < m; r++) { p.push([r,0]); a.push([r,n-1]); }
  for (let c = 0; c < n; c++) { p.push([0,c]); a.push([m-1,c]); }
  const ps = walk(p), as = walk(a), out = [];
  for (const cell of ps) if (as.has(cell)) out.push(cell.split(',').map(Number));
  return out;
}
function canFinish(numCourses, prerequisites) {
  const graph = Array.from({ length: numCourses }, () => []), indegree = new Array(numCourses).fill(0);
  for (const [course, pre] of prerequisites) { graph[pre].push(course); indegree[course]++; }
  const q = []; for (let i = 0; i < numCourses; i++) if (!indegree[i]) q.push(i);
  let head = 0, done = 0;
  while (head < q.length) { const u = q[head++]; done++; for (const v of graph[u]) if (--indegree[v] === 0) q.push(v); }
  return done === numCourses;
}
function findOrder(numCourses, prerequisites) {
  const graph = Array.from({ length: numCourses }, () => []), indegree = new Array(numCourses).fill(0);
  for (const [course, pre] of prerequisites) { graph[pre].push(course); indegree[course]++; }
  const q = []; for (let i = 0; i < numCourses; i++) if (!indegree[i]) q.push(i);
  const order = []; let head = 0;
  while (head < q.length) { const u = q[head++]; order.push(u); for (const v of graph[u]) if (--indegree[v] === 0) q.push(v); }
  return order.length === numCourses ? order : [];
}
function validTree(n, edges) {
  if (edges.length !== n - 1) return false;
  const parent = Array.from({ length: n }, (_, i) => i), rank = new Array(n).fill(0);
  function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
  for (const [a, b] of edges) {
    let x = find(a), y = find(b); if (x === y) return false;
    if (rank[x] < rank[y]) [x, y] = [y, x];
    parent[y] = x; if (rank[x] === rank[y]) rank[x]++;
  }
  return n === 0 || parent.map((_, i) => find(i)).every(x => x === find(0));
}

// 12. Advanced graphs
function countComponents(n, edges) {
  const parent = Array.from({ length: n }, (_, i) => i), size = new Array(n).fill(1);
  function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
  let count = n;
  for (const [a, b] of edges) {
    let x = find(a), y = find(b); if (x === y) continue;
    if (size[x] < size[y]) [x, y] = [y, x];
    parent[y] = x; size[x] += size[y]; count--;
  }
  return count;
}
function alienOrder(words) {
  const graph = new Map(), indegree = new Map();
  for (const w of words) for (const ch of w) { if (!graph.has(ch)) graph.set(ch, new Set()); if (!indegree.has(ch)) indegree.set(ch, 0); }
  for (let i = 0; i < words.length - 1; i++) {
    const a = words[i], b = words[i + 1], len = Math.min(a.length, b.length);
    if (a.length > b.length && a.startsWith(b)) return '';
    for (let j = 0; j < len; j++) if (a[j] !== b[j]) {
      if (!graph.get(a[j]).has(b[j])) { graph.get(a[j]).add(b[j]); indegree.set(b[j], indegree.get(b[j]) + 1); }
      break;
    }
  }
  const q = [...indegree].filter(([, d]) => d === 0).map(([ch]) => ch), out = []; let head = 0;
  while (head < q.length) { const ch = q[head++]; out.push(ch); for (const next of graph.get(ch)) { indegree.set(next, indegree.get(next) - 1); if (!indegree.get(next)) q.push(next); } }
  return out.length === indegree.size ? out.join('') : '';
}
function findItinerary(tickets) {
  const graph = new Map();
  for (const [from, to] of tickets) { if (!graph.has(from)) graph.set(from, []); graph.get(from).push(to); }
  for (const dests of graph.values()) dests.sort().reverse();
  const route = [];
  function visit(airport) { const dests = graph.get(airport) || []; while (dests.length) visit(dests.pop()); route.push(airport); }
  visit('JFK'); return route.reverse();
}
function minCostConnectPoints(points) {
  const n = points.length; if (n <= 1) return 0;
  const used = new Array(n).fill(false), best = new Array(n).fill(Infinity); best[0] = 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    let u = -1;
    for (let j = 0; j < n; j++) if (!used[j] && (u < 0 || best[j] < best[u])) u = j;
    used[u] = true; total += best[u];
    for (let v = 0; v < n; v++) if (!used[v]) best[v] = Math.min(best[v], Math.abs(points[u][0] - points[v][0]) + Math.abs(points[u][1] - points[v][1]));
  }
  return total;
}

// 13. 1-D dynamic programming
function climbStairs(n) {
  let a = 1, b = 1;
  for (let i = 2; i <= n; i++) [a, b] = [b, a + b];
  return n <= 1 ? 1 : b;
}
function coinChange(coins, amount) {
  const dp = new Array(amount + 1).fill(Infinity); dp[0] = 0;
  for (let value = 1; value <= amount; value++) for (const coin of coins) if (coin <= value) dp[value] = Math.min(dp[value], dp[value - coin] + 1);
  return dp[amount] === Infinity ? -1 : dp[amount];
}
function lengthOfLIS(nums) {
  const tails = [];
  for (const x of nums) {
    let l = 0, r = tails.length;
    while (l < r) { const m = (l + r) >> 1; if (tails[m] < x) l = m + 1; else r = m; }
    tails[l] = x;
  }
  return tails.length;
}
function longestCommonSubsequence(text1, text2) {
  const dp = new Array(text2.length + 1).fill(0);
  for (let i = 1; i <= text1.length; i++) {
    let diagonal = 0;
    for (let j = 1; j <= text2.length; j++) {
      const above = dp[j];
      dp[j] = text1[i - 1] === text2[j - 1] ? diagonal + 1 : Math.max(dp[j], dp[j - 1]);
      diagonal = above;
    }
  }
  return dp[text2.length];
}
function wordBreak(s, wordDict) {
  const words = new Set(wordDict), dp = new Array(s.length + 1).fill(false); dp[0] = true;
  for (let end = 1; end <= s.length; end++) for (let start = 0; start < end; start++) {
    if (dp[start] && words.has(s.slice(start, end))) { dp[end] = true; break; }
  }
  return dp[s.length];
}

// 14. 2-D / state dynamic programming
function combinationSum4(nums, target) {
  const dp = new Array(target + 1).fill(0); dp[0] = 1;
  for (let total = 1; total <= target; total++) for (const n of nums) if (n <= total) dp[total] += dp[total - n];
  return dp[target];
}
function rob(nums) {
  let prev2 = 0, prev1 = 0;
  for (const n of nums) { const current = Math.max(prev1, prev2 + n); prev2 = prev1; prev1 = current; }
  return prev1;
}
function rob2(nums) {
  if (nums.length === 0) return 0; if (nums.length === 1) return nums[0];
  const linear = (a) => { let x = 0, y = 0; for (const n of a) [x, y] = [y, Math.max(y, x + n)]; return y; };
  return Math.max(linear(nums.slice(0, -1)), linear(nums.slice(1)));
}
function numDecodings(s) {
  if (!s || s[0] === '0') return 0;
  let prev2 = 1, prev1 = 1;
  for (let i = 1; i < s.length; i++) {
    let current = s[i] === '0' ? 0 : prev1;
    const pair = Number(s.slice(i - 1, i + 1));
    if (pair >= 10 && pair <= 26) current += prev2;
    prev2 = prev1; prev1 = current;
  }
  return prev1;
}

// 15. Greedy
function canJump(nums) {
  let farthest = 0;
  for (let i = 0; i < nums.length; i++) { if (i > farthest) return false; farthest = Math.max(farthest, i + nums[i]); }
  return true;
}
function canCompleteCircuit(gas, cost) {
  let total = 0, tank = 0, start = 0;
  for (let i = 0; i < gas.length; i++) {
    const diff = gas[i] - cost[i]; total += diff; tank += diff;
    if (tank < 0) { start = i + 1; tank = 0; }
  }
  return total >= 0 ? start : -1;
}

// 16. Intervals
function insert(intervals, newInterval) {
  const out = []; let i = 0, [start, end] = newInterval;
  while (i < intervals.length && intervals[i][1] < start) out.push(intervals[i++]);
  while (i < intervals.length && intervals[i][0] <= end) { start = Math.min(start, intervals[i][0]); end = Math.max(end, intervals[i][1]); i++; }
  out.push([start, end]); while (i < intervals.length) out.push(intervals[i++]); return out;
}
function merge(intervals) {
  const sorted = intervals.map(x => [...x]).sort((a, b) => a[0] - b[0]), out = [];
  for (const current of sorted) {
    const last = out[out.length - 1];
    if (!last || current[0] > last[1]) out.push(current);
    else last[1] = Math.max(last[1], current[1]);
  }
  return out;
}
function eraseOverlapIntervals(intervals) {
  const sorted = [...intervals].sort((a, b) => a[1] - b[1]); let end = -Infinity, removed = 0;
  for (const [start, finish] of sorted) { if (start < end) removed++; else end = finish; }
  return removed;
}
function canAttendMeetings(intervals) {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < sorted.length; i++) if (sorted[i][0] < sorted[i - 1][1]) return false;
  return true;
}
function minMeetingRooms(intervals) {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]), heap = new MinHeap();
  for (const [start, end] of sorted) {
    while (heap.size && heap.peek() <= start) heap.pop();
    heap.push(end);
  }
  return heap.size;
}

// 17. Math & geometry
function rotate(matrix) {
  const n = matrix.length;
  for (let r = 0; r < n; r++) for (let c = r + 1; c < n; c++) [matrix[r][c], matrix[c][r]] = [matrix[c][r], matrix[r][c]];
  for (const row of matrix) row.reverse();
  return matrix;
}
function spiralOrder(matrix) {
  if (!matrix.length || !matrix[0].length) return [];
  let top = 0, bottom = matrix.length - 1, left = 0, right = matrix[0].length - 1; const out = [];
  while (top <= bottom && left <= right) {
    for (let c = left; c <= right; c++) out.push(matrix[top][c]); top++;
    for (let r = top; r <= bottom; r++) out.push(matrix[r][right]); right--;
    if (top <= bottom) { for (let c = right; c >= left; c--) out.push(matrix[bottom][c]); bottom--; }
    if (left <= right) { for (let r = bottom; r >= top; r--) out.push(matrix[r][left]); left++; }
  }
  return out;
}

// 18. Bit manipulation
function hammingWeight(n) {
  let x = n >>> 0, count = 0;
  while (x) { x &= x - 1; count++; }
  return count;
}
function countBits(n) {
  const dp = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) dp[i] = dp[i >> 1] + (i & 1);
  return dp;
}

module.exports = {
  twoSum, containsDuplicate, isAnagram, groupAnagrams, topKFrequent, productExceptSelf,
  isValidSudoku, encode, decode, longestConsecutive,
  isPalindrome, threeSum, maxArea,
  maxProfit, lengthOfLongestSubstring, characterReplacement, minWindow,
  isValid, findMin, search,
  reverseList, hasCycle, mergeTwoLists, mergeKLists, removeNthFromEnd, reorderList,
  maxDepth, isSameTree, invertTree, isSubtree, lowestCommonAncestor, levelOrder,
  rightSideView, goodNodes, isValidBST, kthSmallest, buildTree, maxPathSum,
  Trie, findWords, WordDictionary, MedianFinder, leastInterval,
  combinationSum, exist, partition, letterCombinations,
  numIslands, cloneGraph, pacificAtlantic, canFinish, findOrder, validTree,
  countComponents, alienOrder, findItinerary, minCostConnectPoints,
  climbStairs, coinChange, lengthOfLIS, longestCommonSubsequence, wordBreak,
  combinationSum4, rob, rob2, numDecodings, canJump, canCompleteCircuit,
  insert, merge, eraseOverlapIntervals, canAttendMeetings, minMeetingRooms,
  rotate, spiralOrder, hammingWeight, countBits
};
