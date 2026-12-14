// Preserved original contract regression; legacy architecture assertions are reference evidence only.
import test from 'node:test';
import assert from 'node:assert/strict';
import rules from '../server/modules/siza/_source/shared/support-attachment.cjs';
const encode=s=>Buffer.from(s).toString('base64');
test('plain text attachment has exact bytes and digest',()=>{const a=rules.attachment({filename:'note.txt',mime:'text/plain',contentBase64:encode('hello')});assert.equal(a.bytes,5);assert.equal(a.digest,'2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');});
test('attachment rejects traversal, spoofing, invalid base64, controls and excessive size',()=>{const a={filename:'note.txt',mime:'text/plain',contentBase64:encode('hello')};for(const patch of [{filename:'../note.txt'},{mime:'image/png'},{contentBase64:'abc'},{contentBase64:encode('a\0b')},{contentBase64:Buffer.alloc(rules.MAX_BYTES+1).toString('base64')}])assert.throws(()=>rules.attachment({...a,...patch}));});
