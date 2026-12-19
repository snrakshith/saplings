/** AVL tree-backed ordered map. Search, insert and delete are O(log n). */
export class AvlTreeMap<K, V> implements Iterable<[K, V]> {
  private root?: Node<K,V>;
  private count = 0;
  constructor(private readonly compare: Comparator<K>, entries: Iterable<readonly [K,V]> = []) { for (const [k,v] of entries) this.set(k,v); }
  get size(): number { return this.count; }
  get(key: K): V | undefined { let node=this.root; while(node){ const c=this.compare(key,node.key); if(c===0)return node.value; node=c<0?node.left:node.right; } return undefined; }
  has(key: K): boolean { let node=this.root; while(node){const c=this.compare(key,node.key);if(c===0)return true;node=c<0?node.left:node.right;}return false; }
  set(key: K,value: V): this { let inserted=false; this.root=this.insert(this.root,key,value,()=>{inserted=true;}); if(inserted)this.count++; return this; }
  delete(key: K): boolean { let removed=false; this.root=this.remove(this.root,key,()=>{removed=true;}); if(removed)this.count--; return removed; }
  clear(): void { this.root=undefined; this.count=0; }
  keys(): K[] { return [...this.entries()].map(([key])=>key); }
  entries(): [K,V][] { const out:[K,V][]=[]; const walk=(n?:Node<K,V>)=>{if(!n)return;walk(n.left);out.push([n.key,n.value]);walk(n.right);};walk(this.root);return out; }
  firstKey(): K | undefined { let n=this.root;if(!n)return undefined;while(n.left)n=n.left;return n.key; }
  lastKey(): K | undefined { let n=this.root;if(!n)return undefined;while(n.right)n=n.right;return n.key; }
  [Symbol.iterator](): Iterator<[K,V]> { return this.entries()[Symbol.iterator](); }
  private height(n?:Node<K,V>):number{return n?.height??0;}
  private refresh(n:Node<K,V>):void{n.height=1+Math.max(this.height(n.left),this.height(n.right));}
  private rotateRight(y:Node<K,V>):Node<K,V>{const x=y.left!;const t=x.right;x.right=y;y.left=t;this.refresh(y);this.refresh(x);return x;}
  private rotateLeft(x:Node<K,V>):Node<K,V>{const y=x.right!;const t=y.left;y.left=x;x.right=t;this.refresh(x);this.refresh(y);return y;}
  private balance(n:Node<K,V>):Node<K,V>{this.refresh(n);const b=this.height(n.left)-this.height(n.right);if(b>1){if(this.height(n.left!.left)<this.height(n.left!.right))n.left=this.rotateLeft(n.left!);return this.rotateRight(n);}if(b< -1){if(this.height(n.right!.right)<this.height(n.right!.left))n.right=this.rotateRight(n.right!);return this.rotateLeft(n);}return n;}
  private insert(n:Node<K,V>|undefined,key:K,value:V,onInsert:()=>void):Node<K,V>{if(!n){onInsert();return {key,value,height:1};}const c=this.compare(key,n.key);if(c===0)n.value=value;else if(c<0)n.left=this.insert(n.left,key,value,onInsert);else n.right=this.insert(n.right,key,value,onInsert);return this.balance(n);}
  private remove(n:Node<K,V>|undefined,key:K,onRemove:()=>void):Node<K,V>|undefined{if(!n)return undefined;const c=this.compare(key,n.key);if(c<0)n.left=this.remove(n.left,key,onRemove);else if(c>0)n.right=this.remove(n.right,key,onRemove);else{onRemove();if(!n.left)return n.right;if(!n.right)return n.left;let successor=n.right;while(successor.left)successor=successor.left;n.key=successor.key;n.value=successor.value;n.right=this.removeSuccessor(n.right,successor.key);}return this.balance(n);}
  private removeSuccessor(n:Node<K,V>,key:K):Node<K,V>|undefined{const c=this.compare(key,n.key);if(c<0)n.left=this.removeSuccessor(n.left!,key);else if(c>0)n.right=this.removeSuccessor(n.right!,key);else return n.right;return this.balance(n);}
}
interface Node<K,V>{key:K;value:V;height:number;left?:Node<K,V>;right?:Node<K,V>;}
