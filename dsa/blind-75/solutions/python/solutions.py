"""Blind 75 reference solutions in Python 3.

Functions use LeetCode-style signatures. Linked-list, tree, and graph node
objects are supplied by the caller. Trie, WordDictionary, and MedianFinder
are self-contained design-problem implementations.
"""
from collections import Counter, defaultdict, deque
from functools import lru_cache
import heapq
from typing import List, Optional


# 1. Arrays & hashing
def twoSum(nums, target):
    seen = {}
    for i, value in enumerate(nums):
        if target - value in seen:
            return [seen[target - value], i]
        seen[value] = i
    return []

def containsDuplicate(nums):
    return len(nums) != len(set(nums))

def isAnagram(s, t):
    return Counter(s) == Counter(t)

def groupAnagrams(strs):
    groups = defaultdict(list)
    for word in strs:
        groups[tuple(sorted(word))].append(word)
    return list(groups.values())

def topKFrequent(nums, k):
    return [value for value, _ in Counter(nums).most_common(k)]

def productExceptSelf(nums):
    result = [1] * len(nums)
    prefix = 1
    for i, value in enumerate(nums):
        result[i] = prefix
        prefix *= value
    suffix = 1
    for i in range(len(nums) - 1, -1, -1):
        result[i] *= suffix
        suffix *= nums[i]
    return result

def isValidSudoku(board):
    rows, cols, boxes = [set() for _ in range(9)], [set() for _ in range(9)], [set() for _ in range(9)]
    for r in range(9):
        for c in range(9):
            value = board[r][c]
            if value == ".":
                continue
            box = (r // 3) * 3 + c // 3
            if value in rows[r] or value in cols[c] or value in boxes[box]:
                return False
            rows[r].add(value); cols[c].add(value); boxes[box].add(value)
    return True

def encode(strs):
    return "".join(f"{len(value)}#{value}" for value in strs)

def decode(s):
    result, i = [], 0
    while i < len(s):
        j = s.index("#", i)
        length = int(s[i:j])
        result.append(s[j + 1:j + 1 + length])
        i = j + 1 + length
    return result

def longestConsecutive(nums):
    values, best = set(nums), 0
    for value in values:
        if value - 1 not in values:
            end = value
            while end in values:
                end += 1
            best = max(best, end - value)
    return best


# 2. Two pointers
def isPalindrome(s):
    chars = [ch.lower() for ch in s if ch.isalnum()]
    return chars == chars[::-1]

def threeSum(nums):
    values, result = sorted(nums), []
    for i in range(len(values) - 2):
        if i and values[i] == values[i - 1]:
            continue
        left, right = i + 1, len(values) - 1
        while left < right:
            total = values[i] + values[left] + values[right]
            if total < 0:
                left += 1
            elif total > 0:
                right -= 1
            else:
                result.append([values[i], values[left], values[right]])
                left += 1; right -= 1
                while left < right and values[left] == values[left - 1]: left += 1
                while left < right and values[right] == values[right + 1]: right -= 1
    return result

def maxArea(height):
    left, right, best = 0, len(height) - 1, 0
    while left < right:
        best = max(best, min(height[left], height[right]) * (right - left))
        if height[left] < height[right]: left += 1
        else: right -= 1
    return best


# 3. Sliding window
def maxProfit(prices):
    low, best = float("inf"), 0
    for price in prices:
        low = min(low, price)
        best = max(best, price - low)
    return best

def lengthOfLongestSubstring(s):
    last, left, best = {}, 0, 0
    for right, ch in enumerate(s):
        if ch in last and last[ch] >= left:
            left = last[ch] + 1
        last[ch] = right
        best = max(best, right - left + 1)
    return best

def characterReplacement(s, k):
    counts, left, max_count, best = {}, 0, 0, 0
    for right, ch in enumerate(s):
        counts[ch] = counts.get(ch, 0) + 1
        max_count = max(max_count, counts[ch])
        while right - left + 1 - max_count > k:
            counts[s[left]] -= 1
            left += 1
        best = max(best, right - left + 1)
    return best

def minWindow(s, t):
    if not t or not s:
        return ""
    need, have = Counter(t), 0
    required = len(need)
    window, left = {}, 0
    best = (float("inf"), 0, 0)
    for right, ch in enumerate(s):
        window[ch] = window.get(ch, 0) + 1
        if ch in need and window[ch] == need[ch]:
            have += 1
        while have == required:
            if right - left + 1 < best[0]:
                best = (right - left + 1, left, right)
            drop = s[left]
            window[drop] -= 1
            if drop in need and window[drop] < need[drop]:
                have -= 1
            left += 1
    return "" if best[0] == float("inf") else s[best[1]:best[2] + 1]


# 4. Stack
def isValid(s):
    pairs = {")": "(", "]": "[", "}": "{"}
    stack = []
    for ch in s:
        if ch in "([{":
            stack.append(ch)
        elif ch not in pairs or not stack or stack.pop() != pairs[ch]:
            return False
    return not stack


# 5. Binary search
def findMin(nums):
    left, right = 0, len(nums) - 1
    while left < right:
        mid = (left + right) // 2
        if nums[mid] > nums[right]: left = mid + 1
        else: right = mid
    return nums[left]

def search(nums, target):
    left, right = 0, len(nums) - 1
    while left <= right:
        mid = (left + right) // 2
        if nums[mid] == target: return mid
        if nums[left] <= nums[mid]:
            if nums[left] <= target < nums[mid]: right = mid - 1
            else: left = mid + 1
        else:
            if nums[mid] < target <= nums[right]: left = mid + 1
            else: right = mid - 1
    return -1


# 6. Linked lists
def reverseList(head):
    previous = None
    while head:
        following = head.next
        head.next = previous
        previous, head = head, following
    return previous

def hasCycle(head):
    slow = fast = head
    while fast and fast.next:
        slow, fast = slow.next, fast.next.next
        if slow is fast: return True
    return False

def mergeTwoLists(list1, list2):
    dummy = tail = type("Node", (), {})()
    while list1 and list2:
        if list1.val <= list2.val:
            tail.next, list1 = list1, list1.next
        else:
            tail.next, list2 = list2, list2.next
        tail = tail.next
    tail.next = list1 or list2
    return dummy.next

def mergeKLists(lists):
    heap, serial = [], 0
    for node in lists:
        if node:
            heapq.heappush(heap, (node.val, serial, node)); serial += 1
    dummy = tail = type("Node", (), {})()
    while heap:
        _, _, node = heapq.heappop(heap)
        tail.next = node; tail = node
        if node.next:
            heapq.heappush(heap, (node.next.val, serial, node.next)); serial += 1
    tail.next = None
    return dummy.next

def removeNthFromEnd(head, n):
    dummy = type("Node", (), {})()
    dummy.next = head
    slow = fast = dummy
    for _ in range(n): fast = fast.next
    while fast.next:
        slow, fast = slow.next, fast.next
    slow.next = slow.next.next
    return dummy.next

def reorderList(head):
    if not head or not head.next: return
    slow, fast = head, head.next
    while fast and fast.next:
        slow, fast = slow.next, fast.next.next
    second = reverseList(slow.next); slow.next = None
    first = head
    while second:
        a, b = first.next, second.next
        first.next = second; second.next = a
        first, second = a, b


# 7. Trees
def maxDepth(root):
    return 0 if not root else 1 + max(maxDepth(root.left), maxDepth(root.right))

def isSameTree(p, q):
    if not p or not q: return p is q
    return p.val == q.val and isSameTree(p.left, q.left) and isSameTree(p.right, q.right)

def invertTree(root):
    if root:
        root.left, root.right = invertTree(root.right), invertTree(root.left)
    return root

def isSubtree(root, subRoot):
    if not subRoot: return True
    if not root: return False
    return isSameTree(root, subRoot) or isSubtree(root.left, subRoot) or isSubtree(root.right, subRoot)

def lowestCommonAncestor(root, p, q):
    node = root
    while node:
        if p.val < node.val and q.val < node.val: node = node.left
        elif p.val > node.val and q.val > node.val: node = node.right
        else: return node
    return None

def levelOrder(root):
    if not root: return []
    result, queue = [], deque([root])
    while queue:
        level = []
        for _ in range(len(queue)):
            node = queue.popleft(); level.append(node.val)
            if node.left: queue.append(node.left)
            if node.right: queue.append(node.right)
        result.append(level)
    return result

def rightSideView(root):
    if not root: return []
    result, queue = [], deque([root])
    while queue:
        for i in range(len(queue)):
            node = queue.popleft()
            if node.left: queue.append(node.left)
            if node.right: queue.append(node.right)
            if i == 0: visible = node.val
        result.append(visible)
    return result

def goodNodes(root):
    def visit(node, maximum):
        if not node: return 0
        good = int(node.val >= maximum)
        maximum = max(maximum, node.val)
        return good + visit(node.left, maximum) + visit(node.right, maximum)
    return visit(root, float("-inf"))

def isValidBST(root):
    def valid(node, low, high):
        if not node: return True
        if not low < node.val < high: return False
        return valid(node.left, low, node.val) and valid(node.right, node.val, high)
    return valid(root, float("-inf"), float("inf"))

def kthSmallest(root, k):
    stack, node = [], root
    while True:
        while node:
            stack.append(node); node = node.left
        node = stack.pop(); k -= 1
        if k == 0: return node.val
        node = node.right

def buildTree(preorder, inorder):
    positions = {value: i for i, value in enumerate(inorder)}
    index = 0
    def build(left, right):
        nonlocal index
        if left > right: return None
        value = preorder[index]; index += 1
        node = type("TreeNode", (), {})()
        node.val, node.left, node.right = value, None, None
        mid = positions[value]
        node.left = build(left, mid - 1)
        node.right = build(mid + 1, right)
        return node
    return build(0, len(inorder) - 1)

def maxPathSum(root):
    best = float("-inf")
    def gain(node):
        nonlocal best
        if not node: return 0
        left, right = max(0, gain(node.left)), max(0, gain(node.right))
        best = max(best, node.val + left + right)
        return node.val + max(left, right)
    if root: gain(root)
    return best


# 8. Tries
class TrieNode:
    def __init__(self):
        self.children = {}
        self.end = False

class Trie:
    def __init__(self):
        self.root = TrieNode()
    def insert(self, word):
        node = self.root
        for ch in word:
            node = node.children.setdefault(ch, TrieNode())
        node.end = True
    def search(self, word):
        node = self.root
        for ch in word:
            if ch not in node.children: return False
            node = node.children[ch]
        return node.end
    def startsWith(self, prefix):
        node = self.root
        for ch in prefix:
            if ch not in node.children: return False
            node = node.children[ch]
        return True

class WordDictionary:
    def __init__(self):
        self.root = TrieNode()
    def addWord(self, word):
        node = self.root
        for ch in word:
            node = node.children.setdefault(ch, TrieNode())
        node.end = True
    def search(self, word):
        def visit(node, i):
            if i == len(word): return node.end
            ch = word[i]
            if ch == ".": return any(visit(child, i + 1) for child in node.children.values())
            return ch in node.children and visit(node.children[ch], i + 1)
        return visit(self.root, 0)

def findWords(board, words):
    root = {}
    for word in words:
        node = root
        for ch in word: node = node.setdefault(ch, {})
        node["$"] = word
    rows, cols, found = len(board), len(board[0]) if board else 0, []
    def dfs(r, c, parent):
        ch = board[r][c]
        node = parent[ch]
        word = node.pop("$", None)
        if word is not None: found.append(word)
        board[r][c] = "#"
        for dr, dc in ((1,0),(-1,0),(0,1),(0,-1)):
            nr, nc = r + dr, c + dc
            if 0 <= nr < rows and 0 <= nc < cols and board[nr][nc] in node:
                dfs(nr, nc, node)
        board[r][c] = ch
        if not node: parent.pop(ch)
    for r in range(rows):
        for c in range(cols):
            if board[r][c] in root: dfs(r, c, root)
    return found


# 9. Heap / priority queue
class MedianFinder:
    def __init__(self):
        self.low, self.high = [], []
    def addNum(self, num):
        heapq.heappush(self.low, -num)
        heapq.heappush(self.high, -heapq.heappop(self.low))
        if len(self.high) > len(self.low):
            heapq.heappush(self.low, -heapq.heappop(self.high))
    def findMedian(self):
        if len(self.low) > len(self.high): return -self.low[0]
        return (-self.low[0] + self.high[0]) / 2

def leastInterval(tasks, n):
    counts = Counter(tasks)
    maximum = max(counts.values(), default=0)
    tied = sum(value == maximum for value in counts.values())
    return max(len(tasks), (maximum - 1) * (n + 1) + tied)


# 10. Backtracking
def combinationSum(candidates, target):
    result = []
    def backtrack(start, remaining, path):
        if remaining == 0:
            result.append(path[:]); return
        for i in range(start, len(candidates)):
            value = candidates[i]
            if value > remaining: continue
            path.append(value); backtrack(i, remaining - value, path); path.pop()
    backtrack(0, target, [])
    return result

def exist(board, word):
    rows, cols = len(board), len(board[0]) if board else 0
    def dfs(r, c, i):
        if i == len(word): return True
        if r < 0 or c < 0 or r >= rows or c >= cols or board[r][c] != word[i]: return False
        ch = board[r][c]; board[r][c] = "#"
        found = any(dfs(r + dr, c + dc, i + 1) for dr, dc in ((1,0),(-1,0),(0,1),(0,-1)))
        board[r][c] = ch
        return found
    return any(dfs(r, c, 0) for r in range(rows) for c in range(cols))

def partition(s):
    result, path = [], []
    def backtrack(start):
        if start == len(s): result.append(path[:]); return
        for end in range(start + 1, len(s) + 1):
            part = s[start:end]
            if part == part[::-1]:
                path.append(part); backtrack(end); path.pop()
    backtrack(0)
    return result

def letterCombinations(digits):
    if not digits: return []
    mapping = {"2":"abc","3":"def","4":"ghi","5":"jkl","6":"mno","7":"pqrs","8":"tuv","9":"wxyz"}
    result = []
    def backtrack(i, path):
        if i == len(digits): result.append("".join(path)); return
        for ch in mapping[digits[i]]:
            path.append(ch); backtrack(i + 1, path); path.pop()
    backtrack(0, [])
    return result


# 11. Graphs
def numIslands(grid):
    if not grid: return 0
    rows, cols, count = len(grid), len(grid[0]), 0
    for r in range(rows):
        for c in range(cols):
            if grid[r][c] == "1":
                count += 1; stack = [(r, c)]; grid[r][c] = "0"
                while stack:
                    x, y = stack.pop()
                    for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < rows and 0 <= ny < cols and grid[nx][ny] == "1":
                            grid[nx][ny] = "0"; stack.append((nx, ny))
    return count

def cloneGraph(node):
    if not node: return None
    clones = {node: type(node)(node.val)}
    queue = deque([node])
    while queue:
        current = queue.popleft()
        for neighbor in current.neighbors:
            if neighbor not in clones:
                clones[neighbor] = type(neighbor)(neighbor.val); queue.append(neighbor)
            clones[current].neighbors.append(clones[neighbor])
    return clones[node]

def pacificAtlantic(heights):
    if not heights or not heights[0]: return []
    rows, cols = len(heights), len(heights[0])
    def reachable(starts):
        seen, stack = set(starts), list(starts)
        while stack:
            r, c = stack.pop()
            for dr, dc in ((1,0),(-1,0),(0,1),(0,-1)):
                nr, nc = r + dr, c + dc
                if 0 <= nr < rows and 0 <= nc < cols and (nr,nc) not in seen and heights[nr][nc] >= heights[r][c]:
                    seen.add((nr,nc)); stack.append((nr,nc))
        return seen
    pac = [(r,0) for r in range(rows)] + [(0,c) for c in range(cols)]
    atl = [(r,cols-1) for r in range(rows)] + [(rows-1,c) for c in range(cols)]
    return [list(cell) for cell in reachable(pac) & reachable(atl)]

def canFinish(numCourses, prerequisites):
    graph = [[] for _ in range(numCourses)]
    indegree = [0] * numCourses
    for course, pre in prerequisites:
        graph[pre].append(course); indegree[course] += 1
    queue = deque(i for i, degree in enumerate(indegree) if degree == 0)
    visited = 0
    while queue:
        node = queue.popleft(); visited += 1
        for nxt in graph[node]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0: queue.append(nxt)
    return visited == numCourses

def findOrder(numCourses, prerequisites):
    graph = [[] for _ in range(numCourses)]
    indegree = [0] * numCourses
    for course, pre in prerequisites:
        graph[pre].append(course); indegree[course] += 1
    queue = deque(i for i, degree in enumerate(indegree) if degree == 0)
    order = []
    while queue:
        node = queue.popleft(); order.append(node)
        for nxt in graph[node]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0: queue.append(nxt)
    return order if len(order) == numCourses else []

def validTree(n, edges):
    if n == 0: return True
    if len(edges) != n - 1: return False
    graph = [[] for _ in range(n)]
    for a, b in edges: graph[a].append(b); graph[b].append(a)
    seen, stack = {0}, [0]
    while stack:
        node = stack.pop()
        for nxt in graph[node]:
            if nxt not in seen: seen.add(nxt); stack.append(nxt)
    return len(seen) == n

def countComponents(n, edges):
    parent, rank = list(range(n)), [0] * n
    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]; x = parent[x]
        return x
    count = n
    for a, b in edges:
        ra, rb = find(a), find(b)
        if ra != rb:
            if rank[ra] < rank[rb]: ra, rb = rb, ra
            parent[rb] = ra
            if rank[ra] == rank[rb]: rank[ra] += 1
            count -= 1
    return count

def alienOrder(words):
    graph = {ch: set() for word in words for ch in word}
    indegree = {ch: 0 for ch in graph}
    for first, second in zip(words, words[1:]):
        limit = min(len(first), len(second))
        if len(first) > len(second) and first[:limit] == second[:limit]: return ""
        for a, b in zip(first, second):
            if a != b:
                if b not in graph[a]: graph[a].add(b); indegree[b] += 1
                break
    queue = deque(ch for ch in indegree if indegree[ch] == 0)
    order = []
    while queue:
        ch = queue.popleft(); order.append(ch)
        for nxt in graph[ch]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0: queue.append(nxt)
    return "".join(order) if len(order) == len(graph) else ""

def findItinerary(tickets):
    graph = defaultdict(list)
    for src, dst in tickets: graph[src].append(dst)
    for src in graph: graph[src].sort(reverse=True)
    route = []
    def visit(airport):
        while graph[airport]: visit(graph[airport].pop())
        route.append(airport)
    visit("JFK")
    return route[::-1]

def minCostConnectPoints(points):
    n = len(points)
    if n <= 1: return 0
    visited, best, total = [False] * n, [float("inf")] * n, 0
    best[0] = 0
    for _ in range(n):
        node = min((best[i], i) for i in range(n) if not visited[i])[1]
        visited[node] = True; total += best[node]
        for nxt in range(n):
            if not visited[nxt]:
                distance = abs(points[node][0] - points[nxt][0]) + abs(points[node][1] - points[nxt][1])
                best[nxt] = min(best[nxt], distance)
    return total


# 12. Dynamic programming
def climbStairs(n):
    a, b = 1, 1
    for _ in range(n - 1): a, b = b, a + b
    return b

def coinChange(coins, amount):
    dp = [amount + 1] * (amount + 1); dp[0] = 0
    for value in range(1, amount + 1):
        for coin in coins:
            if coin <= value: dp[value] = min(dp[value], dp[value - coin] + 1)
    return -1 if dp[amount] > amount else dp[amount]

def lengthOfLIS(nums):
    tails = []
    for value in nums:
        left, right = 0, len(tails)
        while left < right:
            mid = (left + right) // 2
            if tails[mid] < value: left = mid + 1
            else: right = mid
        if left == len(tails): tails.append(value)
        else: tails[left] = value
    return len(tails)

def longestCommonSubsequence(text1, text2):
    if len(text1) < len(text2): text1, text2 = text2, text1
    dp = [0] * (len(text2) + 1)
    for a in text1:
        previous = 0
        for j, b in enumerate(text2, 1):
            old = dp[j]
            dp[j] = previous + 1 if a == b else max(dp[j], dp[j - 1])
            previous = old
    return dp[-1]

def wordBreak(s, wordDict):
    words = set(wordDict)
    dp = [False] * (len(s) + 1); dp[0] = True
    for end in range(1, len(s) + 1):
        dp[end] = any(dp[start] and s[start:end] in words for start in range(end))
    return dp[-1]

def combinationSum4(nums, target):
    dp = [0] * (target + 1); dp[0] = 1
    for total in range(1, target + 1):
        dp[total] = sum(dp[total - value] for value in nums if value <= total)
    return dp[target]

def rob(nums):
    previous, current = 0, 0
    for value in nums: previous, current = current, max(current, previous + value)
    return current

def rob2(nums):
    if len(nums) == 1: return nums[0]
    def linear(values):
        prev, curr = 0, 0
        for value in values: prev, curr = curr, max(curr, prev + value)
        return curr
    return max(linear(nums[:-1]), linear(nums[1:]))

def numDecodings(s):
    if not s or s[0] == "0": return 0
    two_back, one_back = 1, 1
    for i in range(1, len(s)):
        current = 0
        if s[i] != "0": current += one_back
        if 10 <= int(s[i-1:i+1]) <= 26: current += two_back
        two_back, one_back = one_back, current
    return one_back


# 13. Greedy
def canJump(nums):
    goal = len(nums) - 1
    for i in range(len(nums) - 1, -1, -1):
        if i + nums[i] >= goal: goal = i
    return goal == 0

def canCompleteCircuit(gas, cost):
    if sum(gas) < sum(cost): return -1
    start = tank = 0
    for i, (fuel, expense) in enumerate(zip(gas, cost)):
        tank += fuel - expense
        if tank < 0: start, tank = i + 1, 0
    return start


# 14. Intervals
def insert(intervals, newInterval):
    result, i = [], 0
    start, end = newInterval
    while i < len(intervals) and intervals[i][1] < start:
        result.append(intervals[i]); i += 1
    while i < len(intervals) and intervals[i][0] <= end:
        start = min(start, intervals[i][0]); end = max(end, intervals[i][1]); i += 1
    result.append([start, end]); result.extend(intervals[i:])
    return result

def merge(intervals):
    result = []
    for start, end in sorted(intervals):
        if not result or start > result[-1][1]: result.append([start, end])
        else: result[-1][1] = max(result[-1][1], end)
    return result

def eraseOverlapIntervals(intervals):
    if not intervals: return 0
    intervals = sorted(intervals, key=lambda item: item[1])
    removed, end = 0, intervals[0][1]
    for start, finish in intervals[1:]:
        if start < end: removed += 1
        else: end = finish
    return removed

def canAttendMeetings(intervals):
    ordered = sorted(intervals)
    return all(ordered[i][1] <= ordered[i + 1][0] for i in range(len(ordered) - 1))

def minMeetingRooms(intervals):
    heap = []
    for start, end in sorted(intervals):
        while heap and heap[0] <= start: heapq.heappop(heap)
        heapq.heappush(heap, end)
    return len(heap)


# 15. Math, geometry, and bit manipulation
def rotate(matrix):
    n = len(matrix)
    for r in range(n):
        for c in range(r + 1, n):
            matrix[r][c], matrix[c][r] = matrix[c][r], matrix[r][c]
    for row in matrix: row.reverse()
    return matrix

def spiralOrder(matrix):
    if not matrix or not matrix[0]: return []
    top, bottom, left, right, result = 0, len(matrix) - 1, 0, len(matrix[0]) - 1, []
    while top <= bottom and left <= right:
        result.extend(matrix[top][left:right + 1]); top += 1
        for r in range(top, bottom + 1): result.append(matrix[r][right])
        right -= 1
        if top <= bottom: result.extend(matrix[bottom][left:right + 1][::-1]); bottom -= 1
        if left <= right:
            for r in range(bottom, top - 1, -1): result.append(matrix[r][left])
            left += 1
    return result

def hammingWeight(n):
    n &= 0xFFFFFFFF
    count = 0
    while n:
        n &= n - 1; count += 1
    return count

def countBits(n):
    result = [0] * (n + 1)
    for value in range(1, n + 1): result[value] = result[value >> 1] + (value & 1)
    return result
